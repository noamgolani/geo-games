import csv
import itertools
import json
import math
import re
import unicodedata
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import LineString, MultiLineString, get_parts, line_merge, polygonize

RAW = Path(__file__).parent / "raw" / "street_axes.json"
OUT = Path(__file__).parent.parent / "static" / "streets.json"
OVERRIDES = Path(__file__).parent / "english_overrides.csv"
TOLERANCE_METRES = 2
PAIR_METRES = 20
PAIR_DEGREES = 10
STEP_METRES = 5
DECIMALS = 5
CIRCLE_SHARE = 0.03
CIRCLE_METRES = 2
CURVE_DEGREES = (3, 35)
CHORD_METRES = 0.5
UNUSABLE_NAMES = {"", "*", "0"}
LATIN = re.compile("[A-Za-z]")
SCORING = {
    "one_road": {"נתיבי איילון": [2226, 2227]},
    "unscored_types": ["גשר", "כביש ש"],
    "unscored_codes": [],
    "scored_codes": [],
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


Point = tuple[float, float]


def to_wgs84(line: list[Point]) -> list[list[float]]:
    xs, ys = TO_WGS84.transform(*zip(*line, strict=True))
    return [[round(x, DECIMALS), round(y, DECIMALS)] for x, y in zip(xs, ys, strict=True)]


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


def on_circle(line: LineString, circle: tuple[float, float, float, float]) -> list[Point]:
    x, y, radius, _ = circle
    xs, ys = np.asarray(line.coords).T
    angles = np.unwrap(np.arctan2(ys - y, xs - x))
    sweep = angles[-1] - angles[0]
    step = 2 * math.acos(1 - CHORD_METRES / radius)
    steps = max(1, math.ceil(abs(sweep) / step))
    return [
        (x + radius * math.cos(angle), y + radius * math.sin(angle))
        for angle in angles[0] + sweep * np.arange(steps + 1) / steps
    ]


def circles(lines: list[LineString]) -> dict[int, tuple[float, float, float, float]]:
    found = {}
    for face in get_parts(polygonize(lines)):
        circle = fit_circle(face.exterior)
        if is_circle(face.exterior, circle[2], circle[3]):
            for index, line in enumerate(lines):
                if face.exterior.buffer(0.01).covers(line):
                    found[index] = circle
    return found


def turn(before: Point, corner: Point, after: Point) -> float:
    heading_in = math.atan2(corner[1] - before[1], corner[0] - before[0])
    heading_out = math.atan2(after[1] - corner[1], after[0] - corner[0])
    return math.remainder(heading_out - heading_in, math.tau)


def continuations(lines: list[list[Point]]) -> dict[tuple[int, int], Point]:
    ends = {}
    for index, line in enumerate(lines):
        if line[0] != line[-1]:
            ends.setdefault(line[0], []).append((index, 0))
            ends.setdefault(line[-1], []).append((index, -1))

    def away(end: tuple[int, int]) -> Point:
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


def bends(points: list[Point | None]) -> list[float]:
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


def tangent(points: list[Point | None], at: int, angle: float, chord: np.ndarray) -> np.ndarray:
    if not angle:
        return chord
    before, here, after = (np.asarray(points[at + step]) for step in (-1, 0, 1))
    t0 = math.dist(before, here) ** 0.5
    t1 = math.dist(here, after) ** 0.5
    velocity = (here - before) / t0 - (after - before) / (t0 + t1) + (after - here) / t1
    return velocity * float(np.linalg.norm(chord)) ** 0.5


def smooth(line: list[Point], before: Point | None, after: Point | None) -> list[Point]:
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
        steps = max(1, math.ceil(math.sqrt(bow / CHORD_METRES)))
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


def draw(streets: list[list[LineString]]) -> list[list[list[Point]]]:
    found = [circles(lines) for lines in streets]
    moved = {}
    drawn = []
    for lines, rings in zip(streets, found, strict=True):
        street = []
        for index, line in enumerate(lines):
            if index in rings:
                arc = on_circle(line, rings[index])
                moved[line.coords[0]] = arc[0]
                moved[line.coords[-1]] = arc[-1]
                street.append(arc)
            else:
                street.append(list(line.simplify(TOLERANCE_METRES).coords))
        drawn.append(street)
    flat = [line for street in drawn for line in street]
    fixed = {
        id(line)
        for lines, rings, street in zip(streets, found, drawn, strict=True)
        for index, line in enumerate(street)
        if index in rings
    }
    beyond = continuations(flat)
    result = []
    for index, line in enumerate(flat):
        if id(line) in fixed:
            result.append(line)
            continue
        closed = line[0] == line[-1]
        smoothed = smooth(
            line,
            line[-2] if closed else beyond.get((index, 0)),
            line[1] if closed else beyond.get((index, -1)),
        )
        smoothed[0] = moved.get(line[0], smoothed[0])
        smoothed[-1] = moved.get(line[-1], smoothed[-1])
        result.append(smoothed)
    shaped = iter(result)
    return [[next(shaped) for _ in street] for street in drawn]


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


def clean(raw: dict, overrides: dict[int, list[str]], scoring: dict) -> dict:
    kept = {code: codes[0] for codes in scoring["one_road"].values() for code in codes}
    road_names = {codes[0]: he for he, codes in scoring["one_road"].items()}
    streets = {}
    segments = {}
    seen = set()
    for feature in raw["features"]:
        attributes = feature["attributes"]
        he = clean_name(attributes["t_rechov"])
        if he in UNUSABLE_NAMES:
            continue
        source = attributes["k_rechov"]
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
        joined = line_merge(MultiLineString([line for lines in groups for line in lines]))
        street["lines"] = list(get_parts(joined))
        unscored = street["type"] in scoring["unscored_types"]
        unscored = unscored or street["code"] in scoring["unscored_codes"]
        if unscored and street["code"] not in scoring["scored_codes"]:
            street["unscored"] = True
    for street, lines in zip(ordered, draw([street["lines"] for street in ordered]), strict=True):
        street["lines"] = [to_wgs84(line) for line in lines]
    scored = [street for street in ordered if "unscored" not in street]
    return {
        "totalKm": round(sum(street["km"] for street in scored), 3),
        "streetCount": len(scored),
        "streets": ordered,
    }


if __name__ == "__main__":
    street_file = clean(
        json.loads(RAW.read_text(encoding="utf-8")), read_overrides(OVERRIDES), SCORING
    )
    OUT.write_text(
        json.dumps(street_file, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
