import csv
import json
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import (
    LinearRing,
    LineString,
    MultiLineString,
    Point,
    Polygon,
    box,
    contains_xy,
    get_coordinates,
    get_parts,
    orient_polygons,
    total_bounds,
    transform,
    union_all,
)
from shapely.geometry import mapping

from clean import DECIMALS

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


def to_wgs84(xy: np.ndarray) -> np.ndarray:
    return np.column_stack(TO_WGS84.transform(xy[:, 0], xy[:, 1])).round(DECIMALS)


def street_lines(street: dict) -> MultiLineString:
    return MultiLineString(
        [
            LineString(np.column_stack(TO_GRID.transform(*np.array(line).T)))
            for line in street["lines"]
        ]
    )


def places(
    water_raw: dict, boundary: Polygon, streets: list[dict], keep: Polygon, remove: Polygon
) -> tuple[dict, Polygon]:
    rings = {
        feature["attributes"]["teur"]: feature["geometry"]["rings"]
        for feature in water_raw["features"]
    }
    xmin, ymin, xmax, ymax = total_bounds([street_lines(street) for street in streets])
    clip = box(xmin, ymin, xmax, ymax).buffer(MARGIN_METRES, join_style="mitre")
    sea = area(rings[SEA]).intersection(clip).simplify(SIMPLIFY_METRES)
    sea = without_slivers(sea, COAST_METRES, keep, remove)
    water = union_all([area(rings[name]) for name in WATERS]).intersection(clip)
    water = without_slivers(water.simplify(SIMPLIFY_METRES), RIVER_METRES, keep, remove)
    border = without_slivers(boundary.simplify(SIMPLIFY_METRES), BORDER_METRES, keep, remove)
    city = border.difference(sea)
    city = union_all([part for part in get_parts(city) if part.area >= ISLAND_SQUARE_METRES])
    features = [
        {
            "type": "Feature",
            "properties": {"kind": kind},
            "geometry": mapping(orient_polygons(transform(shape, to_wgs84))),
        }
        for kind, shape in [
            ("sea", sea),
            ("water", water),
            ("city", city),
        ]
    ]
    return {"type": "FeatureCollection", "features": features}, sea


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
    streets = read(STATIC / "streets.json")["streets"]
    city = area(read(DATA / "raw" / "city_boundary.json")["features"][0]["geometry"]["rings"])
    keep, remove = circles(DATA / "slivers_kept.csv"), circles(DATA / "slivers_removed.csv")
    place_file, sea = places(read(DATA / "raw" / "water.json"), city, streets, keep, remove)
    with (DATA / "landmarks.csv").open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file))
    return {"places.json": place_file, "landmarks.json": landmarks(rows, streets, city, sea)}


def encode(value: dict | list) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    for name, value in build().items():
        (STATIC / name).write_text(encode(value), encoding="utf-8")
