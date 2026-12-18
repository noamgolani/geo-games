import csv
import itertools
import json
import math
import re
import unicodedata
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
    minimum_bounding_circle,
    minimum_bounding_radius,
    polygonize,
    prepare,
    shortest_line,
    union_all,
)

RAW = Path(__file__).parent / "raw" / "street_axes.json"
OUT = Path(__file__).parent.parent / "static" / "streets.json"
OVERRIDES = Path(__file__).parent / "english_overrides.csv"
CITY = Path(__file__).parent / "raw" / "city_boundary.json"
TOLERANCE_METRES = 2
PAIR_METRES = 20
PAIR_DEGREES = 10
STEP_METRES = 5
DECIMALS = 5
CIRCLE_SHARE = 0.03
CIRCLE_METRES = 2
CURVE_DEGREES = (3, 35)
CURVE_CHORD_METRES = 0.5
CIRCLE_CHORD_METRES = 0.1
CIRCLE_DECIMALS = 6
TOUCH_METRES = 0.5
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
RETURN_METRES = 15
UNUSABLE_NAMES = {"", "*", "0"}
LATIN = re.compile("[A-Za-z]")
SCORING = {
    "one_road": {"נתיבי איילון": [2226, 2227]},
    "unscored_types": ["גשר", "כביש ש"],
    "unscored_codes": [],
    "scored_codes": [],
    "not_drawn_codes": [1314, 9024, 9073, 9078],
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


def clean_name(name: str | None) -> str:
    return " ".join(unicodedata.normalize("NFKC", name or "").translate(MARKS).split())


def read_overrides(path: Path) -> dict[int, list[str]]:
    overrides = {}
    with path.open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            overrides.setdefault(int(row["code"]), []).append(row["en"])
    return overrides


Coords = tuple[float, float]


def to_wgs84(line: list[Coords], exact: set[Coords]) -> list[list[float]]:
    xs, ys = TO_WGS84.transform(*zip(*line, strict=True))
    out = []
    for x, y, point in zip(xs, ys, line, strict=True):
        decimals = CIRCLE_DECIMALS if point in exact else DECIMALS
        out.append([round(x, decimals), round(y, decimals)])
    return out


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


def on_circle(line: LineString, circle: tuple[float, float, float, float]) -> list[Coords]:
    x, y, radius, _ = circle
    xs, ys = np.asarray(line.coords).T
    angles = np.unwrap(np.arctan2(ys - y, xs - x))
    sweep = angles[-1] - angles[0]
    step = 2 * math.acos(1 - CIRCLE_CHORD_METRES / radius)
    steps = max(1, math.ceil(abs(sweep) / step))
    return [
        (x + radius * math.cos(angle), y + radius * math.sin(angle))
        for angle in angles[0] + sweep * np.arange(steps + 1) / steps
    ]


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


def continuations(lines: list[list[Coords]]) -> dict[tuple[int, int], Coords]:
    ends = {}
    for index, line in enumerate(lines):
        if line[0] != line[-1]:
            ends.setdefault(line[0], []).append((index, 0))
            ends.setdefault(line[-1], []).append((index, -1))

    def away(end: tuple[int, int]) -> Coords:
        index, side = end
        return lines[index][1 if side == 0 else -2]

    beyond = {}
    for point, here in ends.items():
        pairs = sorted(
            (abs(turn(away(a), point, away(b))), a, b) for a, b in itertools.combinations(here, 2)
        )
        for angle, a, b in pairs:
            if angle <= math.radians(CURVE_DEGREES[1]) and a not in beyond and b not in beyond:
                beyond[a] = away(b)
                beyond[b] = away(a)
    return beyond


def bends(points: list[Coords | None]) -> list[float]:
    low, high = (math.radians(limit) for limit in CURVE_DEGREES)
    turns = [0.0] * len(points)
    for at in range(1, len(points) - 1):
        if points[at - 1] is not None and points[at + 1] is not None:
            angle = turn(points[at - 1], points[at], points[at + 1])
            turns[at] = angle if low <= abs(angle) <= high else 0.0
    return [
        angle
        if any(angle * turns[near] > 0 for near in (at - 1, at + 1) if 0 <= near < len(turns))
        else 0.0
        for at, angle in enumerate(turns)
    ]


def tangent(points: list[Coords | None], at: int, angle: float, chord: np.ndarray) -> np.ndarray:
    if not angle:
        return chord
    before, here, after = (np.asarray(points[at + step]) for step in (-1, 0, 1))
    t0 = math.dist(before, here) ** 0.5
    t1 = math.dist(here, after) ** 0.5
    velocity = (here - before) / t0 - (after - before) / (t0 + t1) + (after - here) / t1
    return velocity * float(np.linalg.norm(chord)) ** 0.5


def smooth(line: list[Coords], before: Coords | None, after: Coords | None) -> list[Coords]:
    points = [before, *line, after]
    turns = bends(points)
    out = [line[0]]
    for at in range(1, len(points) - 2):
        start, end = np.asarray(points[at]), np.asarray(points[at + 1])
        chord = end - start
        if not turns[at] and not turns[at + 1]:
            out.append(points[at + 1])
            continue
        m0 = tangent(points, at, turns[at], chord)
        m1 = tangent(points, at + 1, turns[at + 1], chord)
        bent = math.acos(
            max(-1, min(1, float(m0 @ m1) / float(np.linalg.norm(m0) * np.linalg.norm(m1))))
        )
        bow = float(np.linalg.norm(chord)) * bent / 8
        if bow > TOLERANCE_METRES:
            out.append(points[at + 1])
            continue
        steps = max(1, math.ceil(math.sqrt(bow / CURVE_CHORD_METRES)))
        for step in range(1, steps + 1):
            u = step / steps
            point = (
                (2 * u**3 - 3 * u**2 + 1) * start
                + (u**3 - 2 * u**2 + u) * m0
                + (-2 * u**3 + 3 * u**2) * end
                + (u**3 - u**2) * m1
            )
            out.append(points[at + 1] if step == steps else (float(point[0]), float(point[1])))
    return out


def pins(lines: list[LineString]) -> list[set[Coords]]:
    tree = STRtree(lines)
    found = [set() for _ in lines]
    for index, line in enumerate(lines):
        for end in (line.coords[0], line.coords[-1]):
            for other in tree.query(Point(end), predicate="dwithin", distance=TOUCH_METRES):
                if other != index and 0 < lines[other].project(Point(end)) < lines[other].length:
                    found[other].add(end)
    return found


def pinned(line: LineString, points: set[Coords]) -> list[Coords]:
    coords = list(line.coords)
    along = np.cumsum([0, *(math.dist(*pair) for pair in itertools.pairwise(coords))]).tolist()
    added = ((line.project(Point(point)), point) for point in points - set(coords))
    return [point for _, point in sorted([*zip(along, coords, strict=True), *added])]


def simplified(line: list[Coords], kept: set[Coords]) -> list[Coords]:
    cuts = [0, *(at for at in range(1, len(line) - 1) if line[at] in kept), len(line) - 1]
    out = [line[0]]
    for start, end in itertools.pairwise(cuts):
        out.extend(LineString(line[start : end + 1]).simplify(TOLERANCE_METRES).coords[1:])
    return out


def draw(streets: list[list[LineString]]) -> tuple[list[list[list[Coords]]], set[Coords]]:
    flat = [line for lines in streets for line in lines]
    rings = {}
    offset = 0
    for lines in streets:
        rings.update({offset + index: circle for index, circle in circles(lines).items()})
        offset += len(lines)
    touching = pins(flat)
    moved = {
        point: onto_circle(point, circle)
        for index, circle in rings.items()
        for point in {flat[index].coords[0], flat[index].coords[-1], *touching[index]}
    }
    drawn = [
        on_circle(line, rings[index])
        if index in rings
        else simplified(pinned(line, touching[index]), touching[index])
        for index, line in enumerate(flat)
    ]
    beyond = continuations(drawn)
    result = []
    for index, line in enumerate(drawn):
        if index in rings:
            result.append(line)
            continue
        closed = line[0] == line[-1]
        smoothed = smooth(
            line,
            line[-2] if closed else beyond.get((index, 0)),
            line[1] if closed else beyond.get((index, -1)),
        )
        result.append([moved.get(point, point) for point in smoothed])
    exact = {point for index in rings for point in result[index]} | set(moved.values())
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
    add_english(streets, overrides)
    ordered = [streets[code] for code in sorted(streets)]
    for street in ordered:
        groups = segments[street["code"]].values()
        metres = sum(counted_metres(line, lines) for lines in groups for line in lines)
        street["km"] = round(metres / len(groups) / 1000, 3)
        street["lines"] = [line for lines in groups for line in lines]
        unscored = street["type"] in scoring["unscored_types"]
        unscored = unscored or street["code"] in scoring["unscored_codes"]
        if unscored and street["code"] not in scoring["scored_codes"]:
            street["unscored"] = True
    lines = links([street["lines"] for street in ordered], dropped)
    drawn, exact = draw(roundabouts(lines, [street["code"] for street in ordered]))
    for street, lines in zip(ordered, drawn, strict=True):
        street["lines"] = [to_wgs84(line, exact) for line in lines]
    scored = [street for street in ordered if "unscored" not in street]
    return {
        "totalKm": round(sum(street["km"] for street in scored), 3),
        "streetCount": len(scored),
        "streets": ordered,
    }


if __name__ == "__main__":
    rings = json.loads(CITY.read_text(encoding="utf-8"))["features"][0]["geometry"]["rings"]
    street_file = clean(
        json.loads(RAW.read_text(encoding="utf-8")),
        read_overrides(OVERRIDES),
        SCORING,
        union_all([Polygon(ring) for ring in rings]),
    )
    OUT.write_text(
        json.dumps(street_file, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
