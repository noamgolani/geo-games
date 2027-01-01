import csv
import itertools
import json
import math
import re
import unicodedata
from collections import Counter
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import (
    LineString,
    MultiLineString,
    Point,
    Polygon,
    STRtree,
    buffer,
    get_parts,
    line_merge,
    maximum_inscribed_circle,
    minimum_bounding_circle,
    minimum_bounding_radius,
    polygonize,
    prepare,
    shortest_line,
    transform,
    union_all,
)

from packing import pack_lines, pack_numbers, unpack_lines, unpack_numbers

RAW = Path(__file__).parent / "raw" / "street_axes.json"
OUT = Path(__file__).parent.parent / "static" / "streets.json"
OVERRIDES = Path(__file__).parent / "english_overrides.csv"
ALTERNATIVES = Path(__file__).parent / "hebrew_alternatives.csv"
LABEL_NUDGES = Path(__file__).parent / "label_nudges.csv"
CITY = Path(__file__).parent / "raw" / "city_boundary.json"
NEIGHBOURHOODS_OUT = Path(__file__).parent.parent / "static" / "neighbourhoods.json"
NEIGHBOURHOODS = Path(__file__).parent / "raw" / "neighbourhoods.json"
NEIGHBOURHOOD_NAMES = Path(__file__).parent / "neighbourhood_names.csv"
LANDMARKS = Path(__file__).parent / "landmarks.csv"
SHORE_CUTS = Path(__file__).parent / "shore_cuts.csv"
LANDMARK_LAYERS = [
    (597, "oid_makom", "place_names.json"),
    (606, "ms_pesel", "landmark_sculptures.json"),
    (843, "id_binyan", "landmark_buildings.json"),
    (511, "ms_shchuna", "neighbourhoods.json"),
]
MARK_MOVED_METRES = {"luna-park": (-13, 15)}
NAME_MOVED_METRES = {11: (-150, 100), 34: (0, 185), 51: (0, -50)}
MEMBER_METRES = 100
MEMBER_SHARE = 0.25
BOUNDARY_METRES = 15
LABEL_DECIMALS = 4
TOLERANCE_METRES = 2
PAIR_METRES = 20
PAIR_DEGREES = 10
STEP_METRES = 5
DECIMALS = 5
CIRCLE_SHARE = 0.03
CIRCLE_METRES = 2
CHORD_METRES = 0.1
GENERATED_DECIMALS = 6
SHARP_DEGREES = 75
DOG_LEG_DEGREES = 30
DOG_LEG_METRES = 30
CHAIKIN_PASSES = 4
CHAIKIN_METRES = 6
THIN_METRES = 0.2
ARC_THIN_METRES = 0.15
SQUARE = "כיכר"
TOUCH_METRES = 0.5
FREE_END_METRES = 1
GAP_METRES = 15
RING_ENDS_METRES = 2
RING_METRES = 25
RING_SHARE = 0.25
RING_ROUND_SHARE = 0.1
RING_SPREAD_DEGREES = 75
RING_SEGMENTS = 64
RING_POINTS = 5
ROUND_CODES = [435]
NOT_ROUND_CODES = [2411]
EDGE_METRES = 10
ALONG_METRES = 30
RETURN_METRES = 35
BESIDE_METRES = 6
BESIDE_DEGREES = 20
BESIDE_SHARE = 0.6
SNAP_METRES = 5
SNAP_DEGREES = 30
KEPT_METRES = 1
UNUSABLE_NAMES = {"", "*", "0"}
LATIN = re.compile("[A-Za-z]")
SCORING = {
    "one_road": {"נתיבי איילון": [2226, 2227]},
    "unnameable_types": ["גשר", "כביש ש"],
    "unnameable_names": "[א-ת]'?|[א-ט]'|[יכלמנסעפצ]('|\"[א-ט])|ט\"[וז]",
    "not_drawn_codes": [1314],
    "kept_gaps": [[34.8408, 32.11446], [34.77841, 32.05438]],
}
MARKS = str.maketrans(
    {
        "\u05f3": "'",
        "\u2018": "'",
        "\u2019": "'",
        "`": "'",
        "\u00b4": "'",
        "\u05f4": '"',
        "\u201c": '"',
        "\u201d": '"',
        "\u05be": "-",
        "\u2010": "-",
        "\u2013": "-",
        "\u2014": "-",
    }
)
TO_WGS84 = Transformer.from_crs(2039, 4326, always_xy=True)
TO_GRID = Transformer.from_crs(4326, 2039, always_xy=True)


def clean_name(name: str | None) -> str:
    return " ".join(unicodedata.normalize("NFKC", name or "").translate(MARKS).split())


def read_overrides(path: Path, column: str = "en") -> dict[int, list[str]]:
    overrides = {}
    with path.open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            overrides.setdefault(int(row["code"]), []).append(row[column])
    return overrides


Coords = tuple[float, float]


def to_wgs84(line: list[Coords], exact: set[Coords]) -> list[list[float]]:
    xs, ys = TO_WGS84.transform(*zip(*line, strict=True))
    out = []
    for x, y, point in zip(xs, ys, line, strict=True):
        decimals = GENERATED_DECIMALS if point in exact else DECIMALS
        out.append([round(x, decimals), round(y, decimals)])
    return [point for point, _ in itertools.groupby(out)]


def fit_circle(ring: LineString) -> tuple[float, float, float, float]:
    xs, ys = np.asarray(ring.segmentize(1).coords).T
    xs, ys = xs - xs.mean(), ys - ys.mean()
    a, b, c = np.linalg.lstsq(np.c_[xs, ys, np.ones_like(xs)], xs**2 + ys**2, rcond=None)[0]
    radius = math.sqrt(c + a**2 / 4 + b**2 / 4)
    rms = math.sqrt(np.mean((np.hypot(xs - a / 2, ys - b / 2) - radius) ** 2))
    x, y = np.asarray(ring.segmentize(1).coords).mean(axis=0)
    return x + a / 2, y + b / 2, radius, rms


def is_circle(ring: LineString, radius: float, rms: float) -> bool:
    round_enough = rms <= min(CIRCLE_SHARE * radius, CIRCLE_METRES)
    return round_enough and abs(ring.length / (math.tau * radius) - 1) <= CIRCLE_SHARE


def on_circle(
    line: LineString, circle: tuple[float, float, float, float], junctions: list[Coords]
) -> list[Coords]:
    x, y, radius, _ = circle
    xs, ys = np.asarray(line.coords).T
    angles = np.unwrap(np.arctan2(ys - y, xs - x))
    sweep = angles[-1] - angles[0]
    step = 2 * math.acos(1 - CHORD_METRES / radius)
    steps = max(1, math.ceil(abs(sweep) / step))
    along = [
        (share, (x + radius * math.cos(angle), y + radius * math.sin(angle)))
        for share, angle in zip(
            np.arange(steps + 1) / steps,
            angles[0] + sweep * np.arange(steps + 1) / steps,
            strict=True,
        )
    ]
    turn = math.copysign(math.tau, sweep) if sweep else math.tau
    for point in junctions:
        share = (math.atan2(point[1] - y, point[0] - x) - angles[0]) % turn / (sweep or math.tau)
        if 0 < share < 1:
            along.append((share, point))
    return [point for _, point in sorted(along)]


def onto_circle(point: Coords, circle: tuple[float, float, float, float]) -> Coords:
    x, y, radius, _ = circle
    angle = math.atan2(point[1] - y, point[0] - x)
    return x + radius * math.cos(angle), y + radius * math.sin(angle)


def circles(lines: list[LineString]) -> dict[int, tuple[float, float, float, float]]:
    found = {}
    for face in get_parts(polygonize(lines)):
        circle = fit_circle(face.exterior)
        if is_circle(face.exterior, circle[2], circle[3]):
            for index, line in enumerate(lines):
                if face.exterior.buffer(0.01).covers(line):
                    found[index] = circle
    return found


def turn(before: Coords, corner: Coords, after: Coords) -> float:
    heading_in = math.atan2(corner[1] - before[1], corner[0] - before[0])
    heading_out = math.atan2(after[1] - corner[1], after[0] - corner[0])
    return math.remainder(heading_out - heading_in, math.tau)


def sharp(line: list[Coords], fixed: set[Coords]) -> tuple[list[bool], list[float]]:
    closed = line[0] == line[-1]
    points = line[:-1] if closed else line
    count = len(points)
    inside = [closed or 0 < at < count - 1 for at in range(count)]
    turns = [
        turn(points[at - 1], points[at], points[(at + 1) % count]) if inside[at] else 0.0
        for at in range(count)
    ]
    leg = math.radians(DOG_LEG_DEGREES)

    def dog_leg(at: int) -> bool:
        return any(
            abs(turns[at]) >= leg
            and abs(turns[near]) >= leg
            and turns[at] * turns[near] < 0
            and math.dist(points[at], points[near]) <= DOG_LEG_METRES
            for near in ((at - 1) % count, (at + 1) % count)
        )

    keep = [
        not inside[at]
        or points[at] in fixed
        or abs(turns[at]) >= math.radians(SHARP_DEGREES)
        or dog_leg(at)
        for at in range(count)
    ]
    return keep, turns


def towards(start: Coords, end: Coords, share: float) -> Coords:
    return start[0] + share * (end[0] - start[0]), start[1] + share * (end[1] - start[1])


def chaikin(line: list[Coords], keep: list[bool], turns: list[float]) -> list[Coords]:
    closed = line[0] == line[-1]
    points = line[:-1] if closed else line
    marked = []
    arcs = set()
    for at, corner in enumerate(points):
        before, after = points[at - 1], points[(at + 1) % len(points)]
        bulge = math.hypot(*(2 * corner[i] - before[i] - after[i] for i in (0, 1))) / 8
        if keep[at] or not turns[at] or bulge < CHORD_METRES:
            marked.append((corner, False))
        elif bulge <= CHAIKIN_METRES:
            marked.append((corner, True))
        else:
            share = min(CHAIKIN_METRES / bulge, 0.5)
            start, end = towards(corner, before, share), towards(corner, after, share)
            arcs |= {start, end}
            marked.extend([(start, False), (corner, True), (end, False)])
    for _ in range(CHAIKIN_PASSES):
        cut = []
        for at, (point, free) in enumerate(marked):
            if not free:
                cut.append((point, False))
                continue
            before, after = marked[at - 1][0], marked[(at + 1) % len(marked)][0]
            cut.extend([(towards(point, before, 0.25), True), (towards(point, after, 0.25), True)])
        marked = cut
    cut = [point for point, _ in marked]
    cut = [*cut, cut[0]] if closed else cut
    return simplified(cut, set(points) | arcs, THIN_METRES, arcs)


def pins(lines: list[LineString]) -> list[set[Coords]]:
    tree = STRtree(lines)
    owners = Counter(point for line in lines for point in set(line.coords))
    found = [{point for point in line.coords if owners[point] > 1} for line in lines]
    for index, line in enumerate(lines):
        for end in (line.coords[0], line.coords[-1]):
            near = FREE_END_METRES if owners[end] == 1 else TOUCH_METRES
            for other in tree.query(Point(end), predicate="dwithin", distance=near):
                if other != index and 0 < lines[other].project(Point(end)) < lines[other].length:
                    found[other].add(end)
    return found


def pinned(line: LineString, points: set[Coords]) -> list[Coords]:
    coords = list(line.coords)
    along = np.cumsum([0, *(math.dist(*pair) for pair in itertools.pairwise(coords))]).tolist()
    added = ((line.project(Point(point)), point) for point in points - set(coords))
    return [point for _, point in sorted([*zip(along, coords, strict=True), *added])]


def simplified(
    line: list[Coords],
    kept: set[Coords],
    tolerance: float = TOLERANCE_METRES,
    arcs: frozenset[Coords] = frozenset(),
) -> list[Coords]:
    cuts = [0, *(at for at in range(1, len(line) - 1) if line[at] in kept), len(line) - 1]
    out = [line[0]]
    for start, end in itertools.pairwise(cuts):
        fine = line[start] in arcs and line[end] in arcs
        piece = LineString(line[start : end + 1])
        out.extend(piece.simplify(ARC_THIN_METRES if fine else tolerance).coords[1:])
    return out


def draw(
    streets: list[list[LineString]], squares: list[bool], hidden: list[LineString]
) -> tuple[list[list[list[Coords]]], set[Coords]]:
    flat = [line for lines in streets for line in lines]
    square = [is_square for lines, is_square in zip(streets, squares, strict=True) for _ in lines]
    rings = {}
    offset = 0
    for lines in streets:
        rings.update({offset + index: circle for index, circle in circles(lines).items()})
        offset += len(lines)
    touching = pins(flat + hidden)[: len(flat)]
    moved = {
        point: onto_circle(point, circle)
        for index, circle in rings.items()
        for point in {flat[index].coords[0], flat[index].coords[-1], *touching[index]}
    }
    owners = Counter(point for line in flat for point in set(line.coords))
    result = []
    for index, line in enumerate(flat):
        if index in rings:
            result.append(
                on_circle(line, rings[index], [moved[point] for point in touching[index]])
            )
            continue
        points = simplified(pinned(line, touching[index]), touching[index])
        fixed = touching[index] | {point for point in points if owners[point] > 1}
        if square[index] and points[0] == points[-1]:
            fixed |= set(points)
        keep, turns = sharp(points, fixed)
        result.append([moved.get(point, point) for point in chaikin(points, keep, turns)])
    exact = ({point for line in result for point in line} - set(owners)) | set(moved.values())
    shaped = iter(result)
    return [[next(shaped) for _ in lines] for lines in streets], exact


def heading(line: LineString, at: float) -> float:
    start = line.interpolate(max(at - 1, 0))
    end = line.interpolate(min(at + 1, line.length))
    return math.degrees(math.atan2(end.y - start.y, end.x - start.x)) % 180


def has_partner(line: LineString, at: float, others: list[LineString]) -> bool:
    point = line.interpolate(at)
    for other in others:
        along = other.project(point)
        if other.distance(point) <= PAIR_METRES and 0 < along < other.length:
            turn = abs(heading(line, at) - heading(other, along))
            if min(turn, 180 - turn) <= PAIR_DEGREES:
                return True
    return False


def counted_metres(line: LineString, street_lines: list[LineString]) -> float:
    others = [
        other for other in street_lines if other is not line and other.distance(line) <= PAIR_METRES
    ]
    steps = max(1, round(line.length / STEP_METRES))
    paired = sum(has_partner(line, (i + 0.5) * line.length / steps, others) for i in range(steps))
    return line.length * (1 - paired / steps / 2)


def network(lines: list[LineString]) -> tuple[Polygon, list[Polygon]]:
    blobs = list(get_parts(union_all(buffer(lines, TOUCH_METRES / 2))))
    main = max(blobs, key=lambda blob: blob.area)
    return main, [blob for blob in blobs if blob is not main]


def dropped_path(island: Polygon, main: Polygon, dropped: list[LineString]) -> list[LineString]:
    tree = STRtree(dropped)
    came = {int(at): -1 for at in tree.query(island, predicate="dwithin", distance=TOUCH_METRES)}
    queue = list(came)
    for at in queue:
        if dropped[at].dwithin(main, TOUCH_METRES / 2):
            path = [at]
            while came[path[-1]] >= 0:
                path.append(came[path[-1]])
            return [dropped[step] for step in path]
        for near in map(int, tree.query(dropped[at], predicate="dwithin", distance=TOUCH_METRES)):
            if near not in came:
                came[near] = at
                queue.append(near)
    return []


def links(streets: list[list[LineString]], dropped: list[LineString]) -> list[list[LineString]]:
    owner = [index for index, lines in enumerate(streets) for _ in lines]
    lines = [line for street in streets for line in street]
    main, islands = network(lines)
    on_main = [index for index, line in enumerate(lines) if line.intersects(main)]
    main_tree = STRtree([lines[index] for index in on_main])
    added = [[] for _ in streets]
    for island in islands:
        inside = [index for index, line in enumerate(lines) if line.within(island)]
        path = dropped_path(island, main, dropped) if dropped else []
        if path:
            start = min(inside, key=lambda index: lines[index].distance(path[-1]))
            added[owner[start]] += path
            continue
        index, near = min(
            ((index, on_main[int(main_tree.query_nearest(lines[index])[0])]) for index in inside),
            key=lambda pair: lines[pair[0]].distance(lines[pair[1]]),
        )
        if lines[index].distance(lines[near]) < GAP_METRES:
            added[owner[index]].append(shortest_line(lines[index], lines[near]))
    return [
        list(get_parts(line_merge(MultiLineString(lines + extra))))
        for lines, extra in zip(streets, added, strict=True)
    ]


Circle = tuple[float, float, float, float]


def ring_circle(line: LineString) -> Circle | None:
    points = np.unique(np.asarray(line.coords), axis=0)
    on = np.ones(len(points), dtype=bool)
    for _ in points:
        middle = points[on].mean(axis=0)
        xs, ys = (points[on] - middle).T
        a, b, c = np.linalg.lstsq(np.c_[xs, ys, np.ones_like(xs)], xs**2 + ys**2, rcond=None)[0]
        x, y, radius = middle[0] + a / 2, middle[1] + b / 2, math.sqrt(c + a**2 / 4 + b**2 / 4)
        off = np.abs(np.hypot(points[:, 0] - x, points[:, 1] - y) - radius)
        near = off <= RING_SHARE * radius
        if near.sum() < RING_POINTS or (near == on).all():
            break
        on = near
    angles = np.sort(np.arctan2(points[on, 1] - y, points[on, 0] - x))
    spread = np.diff(angles, append=angles[0] + math.tau).max()
    rms = math.sqrt(np.mean(off[on] ** 2))
    if (
        radius <= RING_METRES
        and rms <= RING_ROUND_SHARE * radius
        and spread <= math.radians(RING_SPREAD_DEGREES)
    ):
        return x, y, radius, rms
    return None


def cut_at_ring(line: LineString, circle: Circle) -> list[LineString]:
    x, y, radius, _ = circle
    band = RING_SHARE * radius
    out = []
    for part in get_parts(line.difference(Point(x, y).buffer(radius, quad_segs=RING_SEGMENTS))):
        coords = list(part.coords)
        off = [abs(math.dist(point, (x, y)) - radius) for point in coords]
        if max(off, default=0) > band:
            for end in (0, -1):
                if off[end] <= band:
                    coords[end] = onto_circle(coords[end], circle)
            out.append(LineString(coords))
    return out


def small_ring(code: int, line: LineString) -> Circle | None:
    if code in NOT_ROUND_CODES or math.dist(line.coords[0], line.coords[-1]) > RING_ENDS_METRES:
        return None
    if code in ROUND_CODES:
        x, y = minimum_bounding_circle(line).centroid.coords[0]
        return x, y, minimum_bounding_radius(line), 0.0
    return ring_circle(line)


def roundabouts(streets: list[list[LineString]], codes: list[int]) -> list[list[LineString]]:
    found = {
        line: circle
        for code, lines in zip(codes, streets, strict=True)
        for line in lines
        if (circle := small_ring(code, line))
    }
    rings = list(found.values())
    tree = STRtree([Point(x, y).buffer(radius * (1 + RING_SHARE)) for x, y, radius, _ in rings])
    out = []
    for code, lines in zip(codes, streets, strict=True):
        kept = []
        for line in lines:
            pieces = [] if code in ROUND_CODES and line in found else [line]
            for at in tree.query(line, predicate="intersects"):
                pieces = [cut for piece in pieces for cut in cut_at_ring(piece, rings[at])]
            kept += pieces
            if line in found:
                x, y, radius, _ = found[line]
                disk = Point(x, y).buffer(radius, quad_segs=RING_SEGMENTS)
                kept.append(LineString(disk.exterior.coords))
        out.append(kept)
    return out


def along_edge(line: LineString, city: Polygon, zone: Polygon, wide: Polygon) -> list[LineString]:
    kept = []
    for part in get_parts(line.difference(city)):
        if zone.contains(part):
            kept.append(part)
            continue
        ends = {part.coords[0], part.coords[-1]}
        back = [
            out
            for out in get_parts(part.difference(zone))
            if wide.contains(out) and ends.isdisjoint({out.coords[0], out.coords[-1]})
        ]
        near = [piece for piece in [*get_parts(part.intersection(zone)), *back] if piece.length]
        runs = get_parts(line_merge(MultiLineString(near)))
        kept += [run for run in runs if run.length > ALONG_METRES]
    return kept


def inside_city(raw: dict, city: Polygon) -> dict:
    zone = city.buffer(EDGE_METRES)
    wide = city.buffer(RETURN_METRES)
    prepare(city)
    prepare(zone)
    prepare(wide)
    features = []
    for feature in raw["features"]:
        paths = []
        for path in feature["geometry"]["paths"]:
            line = LineString(path)
            if zone.contains(line):
                paths.append(path)
            else:
                parts = [*get_parts(line.intersection(city)), *along_edge(line, city, zone, wide)]
                paths += [[list(point) for point in part.coords] for part in parts if part.length]
        if paths:
            features.append({**feature, "geometry": {**feature["geometry"], "paths": paths}})
    return {**raw, "features": features}


def beside(line: LineString, roads: list[LineString], tree: STRtree) -> float:
    steps = max(1, round(line.length / STEP_METRES))
    along = 0
    for step in range(steps):
        at = (step + 0.5) * line.length / steps
        point = line.interpolate(at)
        for road in (roads[index] for index in tree.query(point, "dwithin", BESIDE_METRES)):
            turn = abs(heading(line, at) - heading(road, road.project(point)))
            if min(turn, 180 - turn) <= BESIDE_DEGREES:
                along += 1
                break
    return along / steps


def words(name: str) -> list[str]:
    return re.findall(r"\w+", name.replace("'", "").replace('"', ""))


def unnameable(street: dict, scoring: dict) -> bool:
    return street["type"] in scoring["unnameable_types"] or bool(
        re.fullmatch(scoring["unnameable_names"], street["he"])
    )


def attach(streets: list[dict], unnamed: list[dict]) -> list[LineString]:
    roads = [line for street in streets for line in street["lines"]]
    tree = STRtree(roads)
    hidden = []
    for other in unnamed:
        same = [
            street
            for street in streets
            if set(words(other["he"])) - {street["type"]} == set(words(street["he"]))
        ]
        for line in get_parts(line_merge(MultiLineString(other["lines"]))):
            kept = same and beside(line, roads, tree) < BESIDE_SHARE
            (same[0]["lines"] if kept else hidden).append(line)
    return hidden


def reach(
    index: int, side: int, lines: list[LineString], tree: STRtree, kept: list[Point]
) -> Coords | None:
    line = lines[index]
    end = Point(line.coords[side])
    if any(other != index for other in tree.query(end, "dwithin", TOUCH_METRES)):
        return None
    if any(end.dwithin(point, KEPT_METRES) for point in kept):
        return None
    back = line.interpolate(min(SNAP_METRES, line.length) if side == 0 else -SNAP_METRES)
    dx, dy = end.x - back.x, end.y - back.y
    size = math.hypot(dx, dy)
    if not size:
        return None
    ray = LineString([end, (end.x + dx / size * GAP_METRES, end.y + dy / size * GAP_METRES)])
    hits = sorted(
        (end.distance(ray.intersection(lines[other])), int(other))
        for other in tree.query(ray, "intersects")
        if other != index
    )
    if not hits:
        return None
    gap, target = hits[0]
    if gap <= SNAP_METRES:
        return ray.interpolate(gap).coords[0]
    near = lines[target].interpolate(lines[target].project(end))
    turn = math.remainder(math.atan2(near.y - end.y, near.x - end.x) - math.atan2(dy, dx), math.tau)
    path = LineString([end, near])
    blocked = any(
        other not in (index, target) and lines[other].distance(near) > TOUCH_METRES
        for other in tree.query(path, "intersects")
    )
    return None if blocked or abs(turn) > math.radians(SNAP_DEGREES) else near.coords[0]


def meeting(lines: list[LineString]) -> dict[Coords, Coords]:
    ends = list({line.coords[side] for line in lines for side in (0, -1)})
    tree = STRtree([Point(end) for end in ends])
    near = {end: tree.query(Point(end), "dwithin", TOUCH_METRES) for end in ends}
    return {
        end: tuple(np.mean([ends[other] for other in others], axis=0).tolist())
        for end, others in near.items()
        if len(others) > 1
    }


def snapped(
    streets: list[list[LineString]], kept_gaps: list[list[float]]
) -> list[list[LineString]]:
    kept = [Point(TO_GRID.transform(*point)) for point in kept_gaps]
    lines = [line for street in streets for line in street]
    tree = STRtree(lines)
    moved = meeting([line for line in lines if line.coords[0] != line.coords[-1]])
    out = []
    for index, line in enumerate(lines):
        coords = [moved.get(point, point) for point in line.coords]
        if coords[0] != coords[-1]:
            start, end = (reach(index, side, lines, tree, kept) for side in (0, -1))
            coords = [start] * bool(start) + coords + [end] * bool(end)
        out.append(LineString(coords))
    shaped = iter(out)
    return [[next(shaped) for _ in street] for street in streets]


def add_english(streets: dict, overrides: dict[int, list[str]]) -> None:
    for code, names in overrides.items():
        for en in map(clean_name, names):
            if code not in streets:
                print(f"Override for a street code that does not exist: {code} {en}")
            elif en.startswith("-"):
                streets[code]["en"].remove(en[1:])
            else:
                streets[code]["en"].append(en)
    for code in sorted(streets):
        street = streets[code]
        if not street["he"].isdigit() and not any(LATIN.search(en) for en in street["en"]):
            print(f"No English name: {code} {street['he']}")


def add_hebrew(streets: list[dict], alternatives: dict[int, list[str]]) -> None:
    by_code = {street["code"]: street for street in streets}
    for code, names in alternatives.items():
        if code in by_code:
            by_code[code]["heAlt"] = [clean_name(name) for name in names]
        else:
            print(f"Hebrew alternative for a street code that does not exist: {code}")


def nudge(streets: list[dict], rows: list[dict]) -> None:
    by_code = {street["code"]: street for street in streets}
    for row in rows:
        start = [float(row["from_lng"]), float(row["from_lat"])]
        end = [float(row["to_lng"]), float(row["to_lat"])]
        inner = [point for line in by_code[int(row["code"])]["lines"] for point in line[1:-1]]
        if inner.count(start) != 1:
            message = f"label_nudges.csv does not match the drawn street {row['code']} {row['he']}"
            raise ValueError(message)
        for street in streets:
            street["lines"] = [
                [end if point == start else point for point in line] for line in street["lines"]
            ]


def metres_in(lines: MultiLineString, area: Polygon) -> float:
    inside = lines.intersection(area).length
    if lines.distance(area) >= BOUNDARY_METRES:
        return inside
    band = lines.intersection(area.buffer(BOUNDARY_METRES)).difference(area)
    parts = [part for part in get_parts(band) if part.length]
    beside = [part.length for part in get_parts(line_merge(union_all(parts)))]
    return inside + sum(length for length in beside if length >= 2 * BOUNDARY_METRES)


def members(lines: MultiLineString, metres: float, areas: dict[int, Polygon]) -> list[int]:
    shares = {code: metres_in(lines, area) / lines.length for code, area in areas.items()}
    found = [
        code
        for code, share in shares.items()
        if share >= MEMBER_SHARE or share * metres >= MEMBER_METRES
    ]
    return found or [min(areas, key=lambda code: (-shares[code], areas[code].distance(lines)))]


def landmark_records() -> dict[str, dict]:
    with SHORE_CUTS.open(encoding="utf-8", newline="") as file:
        cuts = list(csv.DictReader(file))
    joints = {}
    for cut in cuts:
        ends = [[float(value) for value in point.split()] for point in cut["line"].split("|")]
        middle = LineString(ends).interpolate(0.5, normalized=True)
        joints[f"shore_cuts:{cut['south']}-{cut['north']}"] = {
            "geometry": {"x": middle.x, "y": middle.y}
        }
    return joints | {
        f"{layer}:{record['attributes'][key]}": record
        for layer, key, name in LANDMARK_LAYERS
        for record in json.loads((RAW.parent / name).read_text(encoding="utf-8"))["features"]
    }


def centre(*geometries: dict) -> tuple[float, float]:
    first = geometries[0]
    if "rings" not in first:
        return first["x"], first["y"]
    shape = union_all([Polygon(ring) for geometry in geometries for ring in geometry["rings"]])
    if len(geometries) > 1:
        gaps = get_parts(shape.convex_hull.difference(shape))
        shape = max(gaps, key=lambda gap: gap.area)
    return maximum_inscribed_circle(shape).coords[0]


def read_landmarks() -> list[dict]:
    records = landmark_records()
    with LANDMARKS.open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file))
    spots = []
    for row in rows:
        x, y = centre(*[records[key]["geometry"] for key in row["source"].split("+")])
        east, north = MARK_MOVED_METRES.get(row["id"], (0, 0))
        lon, lat = TO_WGS84.transform(x + east, y + north)
        spots.append({**row, "lon": lon, "lat": lat})
    return spots


def neighbourhoods(
    streets: list[dict], raw: dict, names: list[dict], landmarks: list[dict]
) -> dict:
    source = {feature["attributes"]["ms_shchuna"]: feature for feature in raw["features"]}
    municipal = {code: feature["attributes"]["shem_shchuna"] for code, feature in source.items()}
    if municipal != {int(row["code"]): row["source"] for row in names}:
        message = "neighbourhood_names.csv does not match the downloaded neighbourhoods"
        raise ValueError(message)
    if [int(row["code"]) for row in names] != [*range(1, len(names) + 1)]:
        message = "the codes in neighbourhood_names.csv do not run from 1 without a gap"
        raise ValueError(message)
    areas = {
        code: union_all([Polygon(ring) for ring in feature["geometry"]["rings"]])
        for code, feature in source.items()
    }
    same_name = {row["neighbourhood"]: row for row in landmarks if row["neighbourhood"]}
    labels = []
    for row in names:
        x, y = maximum_inscribed_circle(areas[int(row["code"])]).coords[0]
        if landmark := same_name.get(row["code"]):
            x, y = TO_GRID.transform(landmark["lon"], landmark["lat"])
        east, north = NAME_MOVED_METRES.get(int(row["code"]), (0, 0))
        lon, lat = TO_WGS84.transform(x + east, y + north)
        labels.append([round(lon, LABEL_DECIMALS), round(lat, LABEL_DECIMALS)])
    belongs = []
    for street in streets:
        if street["he"].isdigit():
            belongs.append([])
            continue
        lines = transform(MultiLineString(street["lines"]), TO_GRID.transform, interleaved=False)
        belongs.append(members(lines, street["km"] * 1000, areas))
    return {
        "he": [row["he"] for row in names],
        "en": [row["en"] for row in names],
        "map": {
            row["code"]: {"he": row["map_he"], "en": row["map_en"]}
            for row in names
            if row["map_he"]
        },
        "label": labels,
        "streets": ";".join(",".join(map(str, codes)) for codes in belongs),
    }


def clean(raw: dict, overrides: dict[int, list[str]], scoring: dict, city: Polygon) -> dict:
    raw = inside_city(raw, city)
    kept = {code: codes[0] for codes in scoring["one_road"].values() for code in codes}
    road_names = {codes[0]: he for he, codes in scoring["one_road"].items()}
    streets = {}
    segments = {}
    dropped = []
    seen = set()
    for feature in raw["features"]:
        attributes = feature["attributes"]
        he = clean_name(attributes["t_rechov"])
        source = attributes["k_rechov"]
        if he in UNUSABLE_NAMES:
            dropped.extend(LineString(path) for path in feature["geometry"]["paths"])
            continue
        if source in scoring["not_drawn_codes"]:
            continue
        code = kept.get(source, source)
        en = clean_name(attributes["shem_angli"])
        street = streets.setdefault(
            code,
            {
                "code": code,
                "he": road_names.get(code, he),
                "en": [],
                "type": clean_name(attributes["t_sug"]),
                "km": 0,
                "lines": [],
            },
        )
        if en and en not in street["en"]:
            street["en"].append(en)
        for path in feature["geometry"]["paths"]:
            key = (source, json.dumps(path))
            if key in seen:
                continue
            seen.add(key)
            segments.setdefault(code, {}).setdefault(source, []).append(LineString(path))
    for code, street in streets.items():
        groups = segments[code].values()
        metres = sum(counted_metres(line, lines) for lines in groups for line in lines)
        street["km"] = round(metres / len(groups) / 1000, 3)
        street["lines"] = [line for lines in groups for line in lines]
    unnamed = [streets[code] for code in sorted(streets) if unnameable(streets[code], scoring)]
    for street in unnamed:
        del streets[street["code"]]
    add_english(streets, overrides)
    ordered = [streets[code] for code in sorted(streets)]
    hidden = attach(ordered, unnamed)
    surveyed = snapped([street["lines"] for street in ordered], scoring["kept_gaps"])
    lines = links(surveyed, dropped + hidden)
    drawn, exact = draw(
        roundabouts(lines, [street["code"] for street in ordered]),
        [street["type"] == SQUARE for street in ordered],
        hidden,
    )
    for street, lines in zip(ordered, drawn, strict=True):
        street["lines"] = [to_wgs84(line, exact) for line in lines]
    return {
        "totalKm": round(sum(street["km"] for street in ordered), 3),
        "streetCount": len(ordered),
        "streets": ordered,
    }


def pack_names(names: list[list[str]]) -> str:
    if any("," in name or ";" in name for street in names for name in street):
        message = "a name holds a comma or a semicolon"
        raise ValueError(message)
    return ",".join(";".join(street) for street in names)


def pack(street_file: dict) -> dict:
    streets = street_file["streets"]
    codes = [0, *(street["code"] for street in streets)]
    points, steps, rest = pack_lines([line for street in streets for line in street["lines"]])
    return {
        "totalKm": street_file["totalKm"],
        "streetCount": street_file["streetCount"],
        "he": pack_names([[street["he"], *street.get("heAlt", [])] for street in streets]),
        "en": pack_names([street["en"] for street in streets]),
        "metres": pack_numbers([round(street["km"] * 1000) for street in streets]),
        "codes": pack_numbers([code - before for before, code in itertools.pairwise(codes)]),
        "lines": pack_numbers([len(street["lines"]) for street in streets]),
        "points": pack_numbers(points),
        "steps": steps,
        "rest": rest,
    }


def unpack(packed: dict) -> dict:
    lines = iter(unpack_lines(unpack_numbers(packed["points"]), packed["steps"], packed["rest"]))
    streets = []
    for code, names, en, metres, count in zip(
        itertools.accumulate(unpack_numbers(packed["codes"])),
        packed["he"].split(","),
        packed["en"].split(","),
        unpack_numbers(packed["metres"]),
        unpack_numbers(packed["lines"]),
        strict=True,
    ):
        he, *alternatives = names.split(";")
        street = {
            "code": code,
            "he": he,
            "en": en.split(";") if en else [],
            "km": metres / 1000,
            "lines": list(itertools.islice(lines, count)),
        }
        if alternatives:
            street["heAlt"] = alternatives
        streets.append(street)
    return {
        "totalKm": packed["totalKm"],
        "streetCount": packed["streetCount"],
        "streets": streets,
    }


if __name__ == "__main__":
    rings = json.loads(CITY.read_text(encoding="utf-8"))["features"][0]["geometry"]["rings"]
    street_file = clean(
        json.loads(RAW.read_text(encoding="utf-8")),
        read_overrides(OVERRIDES),
        SCORING,
        union_all([Polygon(ring) for ring in rings]),
    )
    add_hebrew(street_file["streets"], read_overrides(ALTERNATIVES, "alt"))
    with LABEL_NUDGES.open(encoding="utf-8", newline="") as file:
        nudge(street_file["streets"], list(csv.DictReader(file)))
    with NEIGHBOURHOOD_NAMES.open(encoding="utf-8", newline="") as file:
        neighbourhood_file = neighbourhoods(
            street_file["streets"],
            json.loads(NEIGHBOURHOODS.read_text(encoding="utf-8")),
            list(csv.DictReader(file)),
            read_landmarks(),
        )
    for path, value in ((OUT, pack(street_file)), (NEIGHBOURHOODS_OUT, neighbourhood_file)):
        path.write_text(
            json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )
