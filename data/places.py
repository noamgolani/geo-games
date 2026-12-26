import csv
import json
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import (
    LinearRing,
    LineString,
    MultiLineString,
    MultiPoint,
    MultiPolygon,
    Point,
    Polygon,
    box,
    contains_xy,
    get_coordinates,
    get_parts,
    orient_polygons,
    polygonize,
    set_precision,
    total_bounds,
    transform,
    union_all,
)
from shapely.geometry import mapping

from clean import DECIMALS, read_overrides, unpack

DATA = Path(__file__).parent
STATIC = DATA.parent / "static"
SEA = "הים התיכון"
WATERS = ["הירקון", "הירקון ואילון", "האגם"]
MARGIN_METRES = 2000
SIMPLIFY_METRES = 8
ISLAND_SQUARE_METRES = 3000
NEAR_METRES = 300
COAST_METRES = 12
BORDER_METRES = 15
RIVER_METRES = 5
SEAM_METRES = 0.01
DRAIN_METRES = 8
PARKS = ["גן", "גינה", "חורשה"]
PARK_SQUARE_METRES = 5000
PARK_SIMPLIFY_METRES = 4
PATH_METRES = 12
STRIP_METRES = 8
SLIVER_METRES = 4
BEACH_DEPTH_METRES = 100
TO_SHORE_METRES = (-38.5, 10.8)
PROMENADE_METRES = 6
SPIT_METRES = 16
BEACH_SIMPLIFY_METRES = 2
TO_GRID = Transformer.from_crs(4326, 2039, always_xy=True)
TO_WGS84 = Transformer.from_crs(2039, 4326, always_xy=True)


def area(rings: list) -> Polygon:
    shells = [Polygon(ring) for ring in rings if not LinearRing(ring).is_ccw]
    islands = [Polygon(ring) for ring in rings if LinearRing(ring).is_ccw]
    kept = [island for island in islands if island.area >= ISLAND_SQUARE_METRES]
    return union_all(shells).difference(union_all(kept))


def circles(path: Path) -> Polygon:
    with path.open(encoding="utf-8", newline="") as file:
        return union_all(
            [
                Point(TO_GRID.transform(float(row["lon"]), float(row["lat"]))).buffer(
                    float(row["metres"])
                )
                for row in csv.DictReader(file)
            ]
        )


def without_points(shape: Polygon, remove: Polygon) -> Polygon:
    def kept(ring: LinearRing) -> np.ndarray:
        xy = get_coordinates(ring)
        return xy[~contains_xy(remove, xy[:, 0], xy[:, 1])]

    return union_all(
        [
            Polygon(kept(part.exterior), [kept(hole) for hole in part.interiors])
            for part in get_parts(shape)
        ]
    )


def rounded_corner(part: Polygon, seam: Polygon, metres: float) -> bool:
    return part.hausdorff_distance(part.intersection(seam)) < metres


def thin(shape: Polygon, metres: float, keep: Polygon) -> list[Polygon]:
    opened = shape.buffer(-metres / 2).buffer(metres / 2)
    seam = opened.buffer(SEAM_METRES)
    return [
        part
        for part in get_parts(shape.difference(opened))
        if not rounded_corner(part, seam, metres) and not part.intersects(keep)
    ]


def without_slivers(shape: Polygon, metres: float, keep: Polygon, remove: Polygon) -> Polygon:
    shape = without_points(shape, remove)
    frame = shape.envelope.buffer(2 * metres, join_style="mitre")
    filled, cut = thin(frame.difference(shape), metres, keep), thin(shape, metres, keep)
    grown = union_all([shape, union_all(filled).buffer(SEAM_METRES)])
    return grown.difference(union_all(cut).buffer(SEAM_METRES)).simplify(SIMPLIFY_METRES)


def without_drains(shape: Polygon, metres: float) -> Polygon:
    opened = shape.buffer(-metres / 2).buffer(metres / 2)
    seam = opened.buffer(SEAM_METRES)
    drains = [
        part
        for part in get_parts(shape.difference(opened))
        if not rounded_corner(part, seam, 1.5 * metres)
        and len(get_parts(part.intersection(seam))) == 1
    ]
    return shape.difference(union_all(drains).buffer(SEAM_METRES))


def snapped(shape: Polygon) -> Polygon:
    degrees = transform(shape, TO_WGS84.transform, interleaved=False)
    return transform(set_precision(degrees, 10**-DECIMALS), TO_GRID.transform, interleaved=False)


def parks(raw: dict, sea: Polygon, water: Polygon, city: Polygon) -> MultiPolygon:
    pieces = [
        area(feature["geometry"]["rings"])
        for feature in raw["features"]
        if feature["attributes"]["shem_gan_tazuga"].strip() in PARKS
        and "rings" in feature.get("geometry", {})
    ]
    merged = union_all([*pieces, water]).buffer(PATH_METRES / 2).buffer(-PATH_METRES / 2)
    wide = merged.buffer(-STRIP_METRES / 2).buffer(STRIP_METRES / 2)
    outlines = [
        Polygon(
            part.exterior,
            [hole for hole in part.interiors if Polygon(hole).area >= ISLAND_SQUARE_METRES],
        )
        for part in get_parts(wide.simplify(PARK_SIMPLIFY_METRES))
    ]
    green = union_all(outlines).intersection(city).difference(union_all([sea, water]))
    green = green.buffer(-SLIVER_METRES / 2, join_style="mitre")
    green = green.buffer(SLIVER_METRES / 2, join_style="mitre")
    return MultiPolygon(
        [part for part in get_parts(snapped(green)) if part.area >= PARK_SQUARE_METRES]
    )


def largest_sand(shape: Polygon) -> Polygon:
    opened = shape.buffer(-SPIT_METRES / 2, join_style="mitre")
    opened = opened.buffer(SPIT_METRES / 2 + SEAM_METRES, join_style="mitre").intersection(shape)
    return max(get_parts(opened), key=lambda part: part.area)


def before_promenade(zone: Polygon, roads: MultiLineString, sea: Polygon) -> Polygon:
    crossing = roads.intersection(zone.buffer(PROMENADE_METRES))
    blocks = get_parts(polygonize([union_all([zone.boundary, crossing])]))
    blocks = [block for block in blocks if zone.contains(block.representative_point())]
    block = max(blocks, key=lambda part: part.intersection(sea.buffer(BEACH_DEPTH_METRES)).area)
    promenade = block.boundary.difference(zone.boundary.buffer(SEAM_METRES))
    return largest_sand(block.difference(promenade.buffer(PROMENADE_METRES)))


def to_shore(zone: Polygon) -> Polygon:
    xy = get_coordinates(zone.exterior)
    sides = [
        MultiPoint([*side, *(side + TO_SHORE_METRES)]).convex_hull
        for side in np.stack([xy[:-1], xy[1:]], axis=1)
    ]
    return Polygon(union_all([zone, *sides]).exterior)


def beaches(
    raw: dict,
    english: dict[int, list[str]],
    streets: list[dict],
    shapes: dict[str, Polygon],
    green: MultiPolygon,
) -> list[dict]:
    roads = union_all([street_lines(street) for street in streets])
    ground = shapes["sea"].buffer(BEACH_DEPTH_METRES).intersection(shapes["city"])
    ground = ground.difference(union_all([shapes["sea"], shapes["water"], green]))
    result = []
    for record in raw["features"]:
        names = record["attributes"]
        zone = before_promenade(area(record["geometry"]["rings"]), roads, shapes["sea"])
        sand = to_shore(zone).simplify(BEACH_SIMPLIFY_METRES).intersection(ground)
        code = int(names["beach_code"])
        he = names["beach_name"].removeprefix("חוף ").removesuffix(" נפרד")
        [en] = english[code]
        result.append(feature("beach", snapped(largest_sand(sand)), code=code, he=he, en=en))
    return result


def to_wgs84(xy: np.ndarray) -> np.ndarray:
    return np.column_stack(TO_WGS84.transform(xy[:, 0], xy[:, 1])).round(DECIMALS)


def street_lines(street: dict) -> MultiLineString:
    return MultiLineString(
        [
            LineString(np.column_stack(TO_GRID.transform(*np.array(line).T)))
            for line in street["lines"]
        ]
    )


def feature(kind: str, shape: Polygon, **names: int | str) -> dict:
    return {
        "type": "Feature",
        "properties": {"kind": kind, **names},
        "geometry": mapping(orient_polygons(transform(shape, to_wgs84))),
    }


def places(
    water_raw: dict, boundary: Polygon, streets: list[dict], keep: Polygon, remove: Polygon
) -> tuple[dict, dict[str, Polygon]]:
    rings = {
        feature["attributes"]["teur"]: feature["geometry"]["rings"]
        for feature in water_raw["features"]
    }
    xmin, ymin, xmax, ymax = total_bounds([street_lines(street) for street in streets])
    clip = box(xmin, ymin, xmax, ymax).buffer(MARGIN_METRES, join_style="mitre")
    sea = area(rings[SEA]).intersection(clip).simplify(SIMPLIFY_METRES)
    sea = without_slivers(sea, COAST_METRES, keep, remove)
    water = union_all([area(rings[name]) for name in WATERS]).intersection(clip)
    water = without_slivers(without_drains(water, DRAIN_METRES), RIVER_METRES, keep, remove)
    border = without_slivers(boundary.simplify(SIMPLIFY_METRES), BORDER_METRES, keep, remove)
    city = border.difference(sea)
    city = union_all([part for part in get_parts(city) if part.area >= ISLAND_SQUARE_METRES])
    shapes = {"sea": sea, "water": water, "city": city}
    features = [feature(kind, shape) for kind, shape in shapes.items()]
    return {"type": "FeatureCollection", "features": features}, shapes


def landmarks(rows: list[dict], streets: list[dict], city: Polygon, sea: Polygon) -> list[dict]:
    lines = {street["code"]: street_lines(street) for street in streets}
    codes_by_name = {}
    for street in streets:
        codes_by_name.setdefault(street["he"], []).append(street["code"])
    result = []
    for row in rows:
        lon, lat = round(float(row["lon"]), DECIMALS), round(float(row["lat"]), DECIMALS)
        point = Point(TO_GRID.transform(lon, lat))
        if not city.contains(point) or sea.contains(point):
            msg = f"{row['id']} is outside the city or in the sea"
            raise ValueError(msg)
        gate_names = row["gate"].split("|") if row["gate"] else []
        missing = [name for name in gate_names if name not in codes_by_name]
        if missing:
            msg = f"{row['id']} gate names no street: {missing}"
            raise ValueError(msg)
        result.append(
            {
                "id": row["id"],
                "he": row["he"],
                "en": row["en"],
                "lon": lon,
                "lat": lat,
                "respectful": row["respectful"] == "true",
                "labelGate": sorted(code for name in gate_names for code in codes_by_name[name]),
                "near": sorted(
                    code for code, line in lines.items() if line.distance(point) <= NEAR_METRES
                ),
            }
        )
    return result


def read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def build() -> dict[str, dict | list]:
    streets = unpack(read(STATIC / "streets.json"))["streets"]
    city = area(read(DATA / "raw" / "city_boundary.json")["features"][0]["geometry"]["rings"])
    keep, remove = circles(DATA / "slivers_kept.csv"), circles(DATA / "slivers_removed.csv")
    place_file, shapes = places(read(DATA / "raw" / "water.json"), city, streets, keep, remove)
    green = parks(read(DATA / "raw" / "parks.json"), **shapes)
    place_file["features"].append(feature("park", green))
    english = read_overrides(DATA / "beach_english.csv")
    place_file["features"] += beaches(
        read(DATA / "raw" / "beaches.json"), english, streets, shapes, green
    )
    with (DATA / "landmarks.csv").open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file))
    return {
        "places.json": place_file,
        "landmarks.json": landmarks(rows, streets, city, shapes["sea"]),
    }


def encode(value: dict | list) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    for name, value in build().items():
        (STATIC / name).write_text(encode(value), encoding="utf-8")
