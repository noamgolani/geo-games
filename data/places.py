import csv
import itertools
import json
import math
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
    coverage_simplify,
    distance,
    get_coordinates,
    get_parts,
    make_valid,
    orient_polygons,
    points,
    polygonize,
    set_precision,
    total_bounds,
    transform,
    union_all,
)
from shapely.geometry import mapping, shape

from clean import DECIMALS, unpack
from packing import UNITS, pack_lines, pack_numbers, unpack_lines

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
BEACH_STRIP_METRES = 60
SHORE_STRIP_METRES = 40
STRETCH_SQUARE_METRES = 1000
TO_SHORE_METRES = (-38.5, 10.8)
PROMENADE_METRES = 6
SPIT_METRES = 16
AREA_SIMPLIFY_METRES = 8
PARK_CUT = 0.05
JETTY_METRES = 10
PIER_METRES = 32
LAWN_METRES = 20
COLLINEAR_METRES = 0.5
BEACH_SIMPLIFY_METRES = 3
TREE_ZOOMS = [16, 15, 14, 13]
TREE_STEP = 4
TREE_MARGIN = 0.5
TREE_NEAR_UNITS = 60
SHRINK = math.cos(math.radians(32.08))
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


def opened(shape: Polygon, metres: float) -> Polygon:
    inner = shape.buffer(-metres / 2, join_style="mitre")
    return inner.buffer(metres / 2 + SEAM_METRES, join_style="mitre").intersection(shape)


def before_promenade(zone: Polygon, roads: MultiLineString, sea: Polygon) -> Polygon:
    crossing = roads.intersection(zone.buffer(PROMENADE_METRES))
    blocks = get_parts(polygonize([union_all([zone.boundary, crossing])]))
    blocks = [block for block in blocks if zone.contains(block.representative_point())]
    block = max(blocks, key=lambda part: part.intersection(sea.buffer(BEACH_DEPTH_METRES)).area)
    promenade = block.boundary.difference(zone.boundary.buffer(SEAM_METRES))
    sand = opened(block.difference(promenade.buffer(PROMENADE_METRES)), SPIT_METRES)
    return max(get_parts(sand), key=lambda part: part.area)


def to_shore(zone: Polygon) -> Polygon:
    xy = get_coordinates(zone.exterior)
    sides = [
        MultiPoint([*side, *(side + TO_SHORE_METRES)]).convex_hull
        for side in np.stack([xy[:-1], xy[1:]], axis=1)
    ]
    return Polygon(union_all([zone, *sides]).exterior)


def cut_line(row: dict) -> LineString:
    return LineString(
        [[float(value) for value in point.split()] for point in row["line"].split("|")]
    )


def stretches(strip: Polygon, cuts: list[LineString]) -> list[Polygon]:
    middles = [cut.interpolate(0.5, normalized=True) for cut in cuts]
    first, last = middles[0], middles[-1]
    axis = LineString(
        [(first.x, first.y - MARGIN_METRES), *middles, (last.x, last.y + MARGIN_METRES)]
    )
    marks = [axis.project(middle) for middle in middles]
    found = [[] for _ in range(len(cuts) + 1)]
    for part in get_parts(polygonize([union_all([strip.boundary, *cuts])])):
        inside = part.representative_point()
        if part.area >= STRETCH_SQUARE_METRES and strip.contains(inside):
            found[np.searchsorted(marks, axis.project(inside))].append(part)
    return [union_all(parts).normalize().simplify(COLLINEAR_METRES) for parts in found]


def shore(
    raw: dict,
    names: dict[int, dict],
    cuts: list[dict],
    streets: list[dict],
    shapes: dict[str, Polygon],
) -> tuple[list[dict], list]:
    sea = shapes["sea"]
    roads = union_all([street_lines(street) for street in streets])
    land = shapes["city"].difference(sea)
    lawns = shapes["park"].simplify(SIMPLIFY_METRES)
    lawns = lawns.difference(sea.buffer(LAWN_METRES, join_style="mitre"))
    lawns = union_all([part for part in get_parts(lawns) if part.area >= ISLAND_SQUARE_METRES])
    taken = union_all([shapes["water"], lawns])
    zones = [area(record["geometry"]["rings"]) for record in raw["features"]]
    sands = [
        to_shore(before_promenade(zone, roads, sea).simplify(BEACH_SIMPLIFY_METRES))
        for zone in zones
    ]
    deep = sea.buffer(BEACH_DEPTH_METRES, quad_segs=2)
    sand = union_all(
        [sea.buffer(BEACH_STRIP_METRES, quad_segs=2), *[part.intersection(deep) for part in sands]]
    )
    lines = [cut_line(cut) for cut in cuts]
    strips = {
        kind: opened(
            wanted.normalize()
            .simplify(BEACH_SIMPLIFY_METRES)
            .intersection(opened(land, pier))
            .difference(taken),
            narrowest,
        )
        for kind, wanted, pier, narrowest in (
            ("beach", sand, PIER_METRES, SPIT_METRES),
            ("shore", sea.buffer(SHORE_STRIP_METRES, quad_segs=2), JETTY_METRES, JETTY_METRES),
        )
    }
    pieces = {kind: stretches(strip, lines) for kind, strip in strips.items()}
    order = [int(cuts[0]["south"]), *[int(cut["north"]) for cut in cuts]]
    places = [
        feature(row["kind"], snapped(pieces[row["kind"]][order.index(code)]), code=code)
        for code, row in names.items()
    ]
    for place in places:
        row = names[place["properties"]["code"]]
        other = {"other": row["other"].split("|")} if row["other"] else {}
        place["properties"] |= {"he": row["he"], "en": row["en"], **other}
    kinds = [names[code]["kind"] for code in order]
    joints = [
        line.intersection(strips["beach" if "beach" in pair else "shore"])
        for line, pair in zip(lines, itertools.pairwise(kinds), strict=True)
    ]
    joint = MultiLineString([max(get_parts(j), key=lambda part: part.length) for j in joints])
    return places, mapping(transform(joint, to_wgs84))["coordinates"]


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


def landmarks(spots: list[dict], streets: list[dict], city: Polygon, sea: Polygon) -> list[dict]:
    lines = {street["code"]: street_lines(street) for street in streets}
    codes_by_name = {}
    for street in streets:
        codes_by_name.setdefault(street["he"], []).append(street["code"])
    result = []
    for row in spots:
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
        same_name = {"area": int(row["neighbourhood"])} if row["neighbourhood"] else {}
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
                **same_name,
            }
        )
    return result


def steps(shape: Polygon) -> Polygon:
    return transform(shape, lambda xy: (xy * 10**DECIMALS).round())


def area_shapes(raw: dict, city: Polygon) -> dict[int, MultiPolygon]:
    surveyed = [area(feature["geometry"]["rings"]) for feature in raw["features"]]
    simple = [
        make_valid(steps(transform(shape, to_wgs84)), method="structure", keep_collapsed=False)
        for shape in coverage_simplify(surveyed, AREA_SIMPLIFY_METRES)
    ]
    shapes = [shape.intersection(city, grid_size=1) for shape in simple]
    for gap in get_parts(city.difference(union_all(simple, grid_size=1), grid_size=1)):
        shared = [shape.intersection(gap.boundary).length for shape in shapes]
        nearest = shared.index(max(shared))
        shapes[nearest] = union_all([shapes[nearest], gap], grid_size=1)
    return {
        feature["attributes"]["ms_shchuna"]: MultiPolygon(
            [part for part in get_parts(shape.normalize()) if part.geom_type == "Polygon"]
        )
        for feature, shape in zip(raw["features"], shapes, strict=True)
    }


def cut_parks(green: MultiPolygon, shapes: dict[int, MultiPolygon]) -> tuple[list, list[int]]:
    pieces, owners = [], []
    for park in get_parts(green):
        inside = {code: park.intersection(shape, grid_size=1) for code, shape in shapes.items()}
        inside = {code: part for code, part in inside.items() if part.area >= PARK_CUT * park.area}
        for code, part in inside.items():
            for piece in [park] if len(inside) == 1 else get_parts(part.normalize()):
                if piece.geom_type == "Polygon":
                    pieces.append(piece)
                    owners.append(code)
    return pieces, owners


def pack_areas(shapes: dict[int, MultiPolygon]) -> tuple[list[tuple], list[list[list[int]]]]:
    rings = {
        code: [
            [(int(x), int(y)) for x, y in part.exterior.coords[:-1]] for part in get_parts(shape)
        ]
        for code, shape in shapes.items()
    }
    owners = {}
    for code, parts in rings.items():
        for ring in parts:
            for a, b in zip(ring, [*ring[1:], ring[0]], strict=True):
                owners.setdefault(a, {}).setdefault(b, set()).add(code)
                owners.setdefault(b, {}).setdefault(a, set()).add(code)
    forks = {
        point
        for point, sides in owners.items()
        if [*sides][2:] or len({frozenset(codes) for codes in sides.values()}) > 1
    }
    edges, packed = {}, []
    for parts in rings.values():
        packed.append([])
        for ring in parts:
            first = next((i for i, point in enumerate(ring) if point in forks), 0)
            loop = [*ring[first:], *ring[: first + 1]]
            cuts = [i for i, point in enumerate(loop) if point in forks or i in (0, len(ring))]
            runs = [tuple(loop[a : b + 1]) for a, b in itertools.pairwise(cuts)]
            packed[-1].append(
                [
                    ~edges[run[::-1]] if run[::-1] in edges else edges.setdefault(run, len(edges))
                    for run in runs
                ]
            )
    return [*edges], packed


def areas(raw: dict, place_file: dict) -> dict:
    [city], [park] = (
        [found for found in place_file["features"] if found["properties"]["kind"] == kind]
        for kind in ("city", "park")
    )
    shapes = area_shapes(raw, steps(shape(city["geometry"])))
    pieces, owners = cut_parks(steps(shape(park["geometry"])), shapes)
    whole = transform(MultiPolygon(pieces), lambda xy: (xy / 10**DECIMALS).round(DECIMALS))
    park["geometry"] = mapping(orient_polygons(whole))
    sands = {
        found["properties"]["code"]: steps(shape(found["geometry"]))
        for found in place_file["features"]
        if "code" in found["properties"]
    }
    edges, packed = pack_areas(shapes)
    points, packed_steps, _ = pack_lines(
        [[(x / 10**DECIMALS, y / 10**DECIMALS) for x, y in edge] for edge in edges]
    )
    return {
        "codes": list(shapes),
        "points": points,
        "steps": packed_steps,
        "areas": packed,
        "parks": owners,
        "beaches": [
            [code, max(shapes, key=lambda area: shapes[area].intersection(sand).area)]
            for code, sand in sands.items()
        ],
    }


def pack_places(place_file: dict) -> dict:
    lines, features = [], []
    for found in place_file["features"]:
        kind, polygons = found["geometry"]["type"], found["geometry"]["coordinates"]
        if kind == "Polygon":
            polygons = [polygons]
        lines += [ring for rings in polygons for ring in rings]
        points = [[len(ring) for ring in rings] for rings in polygons]
        features.append({"properties": found["properties"], "type": kind, "points": points})
    lines += place_file["joints"]
    _, packed_steps, _ = pack_lines(lines)
    joints = [len(joint) for joint in place_file["joints"]]
    return {"features": features, "joints": joints, "steps": packed_steps}


def unpack_places(packed: dict) -> dict:
    shapes = [found["points"] for found in packed["features"]]
    points = [count for shape in shapes for rings in shape for count in rings]
    lines = iter(unpack_lines([*points, *packed["joints"]], packed["steps"]))
    features = []
    for found in packed["features"]:
        polygons = [[next(lines) for _ in rings] for rings in found["points"]]
        coordinates = polygons[0] if found["type"] == "Polygon" else polygons
        geometry = {"type": found["type"], "coordinates": coordinates}
        features.append(
            {"type": "Feature", "properties": found["properties"], "geometry": geometry}
        )
    return {"type": "FeatureCollection", "features": features, "joints": [*lines]}


def read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def rows(path: Path) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def flat(street: dict) -> MultiLineString:
    return MultiLineString(
        [np.array(line) * [SHRINK * UNITS, UNITS] for line in street["lines"]],
    )


def tree_gaps(boulevard: MultiLineString, others: MultiLineString, side: int) -> list[int]:
    gaps = []
    for zoom in TREE_ZOOMS:
        pixel = 360 * SHRINK * UNITS / (512 * 2**zoom)
        clear = (0.8 * zoom - 7.2) * pixel
        start = 0
        for line in boulevard.geoms:
            along = np.arange(line.length)
            back, ahead = (
                get_coordinates(line.interpolate(np.clip(along + step, 0, line.length)))
                for step in (-0.5, 0.5)
            )
            east, north = (ahead - back).T / np.hypot(*(ahead - back).T)
            away = np.column_stack([-north, east]) * side * (clear + 0.8 * pixel)
            trees = points((back + ahead) / 2 + away)
            spots = start + along[distance(trees, others) < clear]
            for gap in gaps:
                spots = spots[abs(spots - gap * TREE_STEP) >= clear - TREE_MARGIN]
            while spots.size:
                gaps.append(math.floor((spots[0] + clear - TREE_MARGIN) / TREE_STEP))
                spots = spots[abs(spots - gaps[-1] * TREE_STEP) >= clear - TREE_MARGIN]
            start += line.length
    return sorted(gaps)


def trees(boulevards: list[dict], streets: list[dict]) -> dict[str, str]:
    lines = {street["code"]: flat(street) for street in streets}
    names = {street["code"]: street["he"] for street in streets}
    packed = {}
    for row in boulevards:
        code = int(row["code"])
        if names.get(code) != row["he"]:
            message = f"boulevards.csv: street {code} is not called {row['he']}"
            raise ValueError(message)
        near = [
            line
            for other, line in lines.items()
            if other != code and line.distance(lines[code]) < TREE_NEAR_UNITS
        ]
        for side in (1, -1):
            gaps = tree_gaps(lines[code], union_all(near), side)
            steps = [gap - last for last, gap in itertools.pairwise([0, *gaps])]
            packed[str(side * code)] = pack_numbers(steps)
    return packed


def build() -> dict[str, dict | list]:
    streets = unpack(read(STATIC / "streets.json"))["streets"]
    city = area(read(DATA / "raw" / "city_boundary.json")["features"][0]["geometry"]["rings"])
    keep, remove = circles(DATA / "slivers_kept.csv"), circles(DATA / "slivers_removed.csv")
    place_file, shapes = places(read(DATA / "raw" / "water.json"), city, streets, keep, remove)
    shapes["park"] = parks(read(DATA / "raw" / "parks.json"), **shapes)
    place_file["features"].append(feature("park", shapes["park"]))
    names = {int(row["code"]): row for row in rows(DATA / "shore.csv")}
    found, place_file["joints"] = shore(
        read(DATA / "raw" / "beaches.json"),
        names,
        rows(DATA / "shore_cuts.csv"),
        streets,
        shapes,
    )
    place_file["features"] += found
    area_file = areas(read(DATA / "raw" / "neighbourhoods.json"), place_file)
    return {
        "places.json": pack_places(place_file),
        "areas.json": area_file,
        "landmarks.json": landmarks(rows(DATA / "landmarks.csv"), streets, city, shapes["sea"]),
        "trees.json": trees(rows(DATA / "boulevards.csv"), streets),
    }


def encode(value: dict | list) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    for name, value in build().items():
        (STATIC / name).write_text(encode(value), encoding="utf-8")
