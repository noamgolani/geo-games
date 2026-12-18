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
from shapely import LineString, MultiLineString, Point, STRtree, get_parts, line_merge, polygonize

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
CHORD_METRES = 0.1
GENERATED_DECIMALS = 6
SHARP_DEGREES = 75
DOG_LEG_DEGREES = 30
DOG_LEG_METRES = 30
FILLET_RADIUS_METRES = 25
FILLET_SHARE = 0.4
FILLET_METRES = 4
SQUARE = "כיכר"
TOUCH_METRES = 0.5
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


Coords = tuple[float, float]


def to_wgs84(line: list[Coords], exact: set[Coords]) -> list[list[float]]:
    xs, ys = TO_WGS84.transform(*zip(*line, strict=True))
    out = []
    for x, y, point in zip(xs, ys, line, strict=True):
        decimals = GENERATED_DECIMALS if point in exact else DECIMALS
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
    step = 2 * math.acos(1 - CHORD_METRES / radius)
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


def arc(before: Coords, corner: Coords, radius: float, angle: float) -> list[Coords]:
    ux, uy = ((corner[i] - before[i]) / math.dist(before, corner) for i in (0, 1))
    reach = radius * math.tan(abs(angle) / 2)
    side = math.copysign(radius, angle)
    start = (corner[0] - ux * reach, corner[1] - uy * reach)
    centre = (start[0] - uy * side, start[1] + ux * side)
    first = math.atan2(start[1] - centre[1], start[0] - centre[0])
    steps = math.ceil(abs(angle) / (2 * math.acos(1 - CHORD_METRES / radius)))
    return [
        (
            centre[0] + radius * math.cos(first + angle * step / steps),
            centre[1] + radius * math.sin(first + angle * step / steps),
        )
        for step in range(steps + 1)
    ]


def fillet(line: list[Coords], keep: list[bool], turns: list[float]) -> list[Coords]:
    closed = line[0] == line[-1]
    points = line[:-1] if closed else line
    out = []
    for at, corner in enumerate(points):
        angle = abs(turns[at])
        if keep[at] or not angle:
            out.append(corner)
            continue
        before, after = points[at - 1], points[(at + 1) % len(points)]
        shortest = min(math.dist(before, corner), math.dist(corner, after))
        bulge = 1 / math.cos(angle / 2) - 1
        radius = min(
            FILLET_RADIUS_METRES,
            FILLET_SHARE * shortest / math.tan(angle / 2),
            FILLET_METRES / bulge,
        )
        if radius * bulge < CHORD_METRES:
            out.append(corner)
            continue
        out.extend(arc(before, corner, radius, turns[at]))
    return [*out, out[0]] if closed else out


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


def draw(
    streets: list[list[LineString]], squares: list[bool]
) -> tuple[list[list[list[Coords]]], set[Coords]]:
    flat = [line for lines in streets for line in lines]
    square = [is_square for lines, is_square in zip(streets, squares, strict=True) for _ in lines]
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
    owners = Counter(point for line in flat for point in set(line.coords))
    result = []
    for index, line in enumerate(flat):
        if index in rings:
            result.append(on_circle(line, rings[index]))
            continue
        points = simplified(pinned(line, touching[index]), touching[index])
        fixed = touching[index] | {point for point in points if owners[point] > 1}
        if square[index] and points[0] == points[-1]:
            fixed |= set(points)
        keep, turns = sharp(points, fixed)
        result.append([moved.get(point, point) for point in fillet(points, keep, turns)])
    exact = {point for line in result for point in line} - set(owners)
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
    drawn, exact = draw(
        [street["lines"] for street in ordered], [street["type"] == SQUARE for street in ordered]
    )
    for street, lines in zip(ordered, drawn, strict=True):
        street["lines"] = [to_wgs84(line, exact) for line in lines]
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
