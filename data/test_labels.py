import csv
import json
import math
import re
from collections.abc import Iterator
from functools import cache
from itertools import accumulate, pairwise
from pathlib import Path

from clean import LABEL_NUDGES, OUT, unpack

CROWDED = Path(__file__).parent / "crowded_labels.csv"
INK = Path(__file__).parent.parent / "src" / "lib" / "ink.ts"
SETTINGS = [
    "'symbol-placement': 'line',",
    "'symbol-spacing': 300,",
    "'text-font': [labelFont],",
    "'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 15, 14],",
    "'text-offset': [0, 1]\n",
    "const ownLabelKm = 0.5;",
    "const tolerance = 0.05;",
]
WIDTHS = {
    **dict(
        zip(
            "אבגדהוזחטיךכלם",
            (518, 463, 374, 445, 521, 316, 268, 522, 538, 297, 490, 473, 488, 522),
            strict=True,
        )
    ),
    **dict(
        zip(
            "מןנסעףפץצקרשת",
            (528, 270, 349, 502, 473, 495, 500, 474, 481, 506, 481, 619, 577),
            strict=True,
        )
    ),
    **dict(zip("0123456789", (569, 491, 570, 555, 555, 545, 586, 536, 555, 586), strict=True)),
    **dict(zip(" \"'()-", (233, 492, 289, 330, 329, 384), strict=True)),
}
EXTENT = 8192
BUFFER = 2048
UNITS_PER_PX = 16
CLOSEST = 16
LEVELS = range(11, CLOSEST + 1)
SHARES = (0, 0.25, 0.5, 0.75, 0.99)
TOLERANCE = 0.05 * UNITS_PER_PX / EXTENT
LARGEST_TEXT = 14
SPACING = 300 * UNITS_PER_PX
OWN_LABEL_KM = 0.5
TOO_CLOSE_PX = 1
LAST = -1

type XY = tuple[float, float]


def whole(value: float) -> int:
    return math.floor(value + 0.5)


def world(point: list[float]) -> XY:
    lng, lat = point
    sine = math.sin(math.radians(lat))
    return lng / 360 + 0.5, 0.5 - 0.25 * math.log((1 + sine) / (1 - sine)) / math.pi


def off_segment(point: XY, start: XY, end: XY) -> float:
    dx, dy = end[0] - start[0], end[1] - start[1]
    length = dx * dx + dy * dy
    share = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / length if length else 0
    share = min(1, max(0, share))
    return math.dist(point, (start[0] + dx * share, start[1] + dy * share))


def weights(line: list[XY]) -> list[float]:
    found = [0.0] * len(line)
    found[0] = found[LAST] = 1
    todo = [(0, len(line) - 1)]
    while todo:
        first, last = todo.pop()
        inner = range(first + 1, last)
        far, at = max(
            ((off_segment(line[i], line[first], line[last]), i) for i in inner), default=(0, 0)
        )
        if far > TOLERANCE / 2**CLOSEST:
            found[at] = far
            todo += [(first, at), (at, last)]
    return found


def cut(line: list[XY], axis: int, low: float, high: float) -> list[list[XY]]:
    pieces: list[list[XY]] = []
    for start, end in pairwise(line):
        run = end[axis] - start[axis]
        shares = sorted((edge - start[axis]) / run for edge in (low, high)) if run else [0, 1]
        if not run and not low <= start[axis] <= high:
            continue
        enter, leave = max(0, shares[0]), min(1, shares[1])
        touches_low_edge = enter == leave and min(start[axis], end[axis]) < low
        if enter >= leave and not touches_low_edge:
            continue
        points = [
            {0: start, 1: end}.get(share)
            or tuple(a + (b - a) * share for a, b in zip(start, end, strict=True))
            for share in (enter, leave)
        ]
        if pieces and pieces[LAST][LAST] == points[0]:
            pieces[LAST].append(points[1])
        else:
            pieces.append(points)
    return pieces


def in_tile(line: list[XY], column: int, row: int) -> list[list[XY]]:
    inside = [[(x - column * EXTENT, y - row * EXTENT) for x, y in line]]
    for low, high in ((-BUFFER, EXTENT + BUFFER), (0, EXTENT)):
        for axis in (0, 1):
            inside = [piece for part in inside for piece in cut(part, axis, low, high)]
        inside = [[(whole(x), whole(y)) for x, y in part] for part in inside]
    return inside


def bends_too_much(line: list[XY], anchor: XY, segment: int, length: float) -> bool:
    before, at, point = 0.0, segment + 1, anchor
    while before > -length / 2:
        at -= 1
        if at < 0:
            return True
        before -= math.dist(line[at], point)
        point = line[at]
    before += math.dist(line[at], line[at + 1])
    at += 1
    corners: list[tuple[float, float]] = []
    while before < length / 2:
        if at + 1 >= len(line):
            return True
        old, corner, new = line[at - 1 : at + 2]
        turn = math.atan2(old[1] - corner[1], old[0] - corner[0]) - math.atan2(
            corner[1] - new[1], corner[0] - new[0]
        )
        corners.append((before, abs((turn + 3 * math.pi) % math.tau - math.pi)))
        window = 3 / 5 * LARGEST_TEXT * UNITS_PER_PX
        corners = [found for found in corners if before - found[0] <= window]
        if sum(angle for _, angle in corners) > math.radians(45):
            return True
        at += 1
        before += math.dist(corner, new)
    return False


def anchors(line: list[XY], length: float) -> list[tuple[XY, int]]:
    ends = [0, *accumulate(math.dist(a, b) for a, b in pairwise(line))]
    spacing = length + SPACING / 4 if SPACING - length < SPACING / 4 else SPACING
    continued = any(value in (0, EXTENT) for value in line[0])
    first = spacing / 2 if continued else length / 2 + 2 * LARGEST_TEXT * UNITS_PER_PX

    def along(start: float) -> list[tuple[XY, int]]:
        found = []
        marked = start
        for segment, (begin, end) in enumerate(pairwise(ends)):
            while marked < end:
                share = (marked - begin) / (end - begin)
                a, b = line[segment], line[segment + 1]
                x, y = (p + (q - p) * share for p, q in zip(a, b, strict=True))
                fits = marked >= length / 2 and marked + length / 2 <= ends[LAST]
                if fits and 0 <= x < EXTENT and 0 <= y < EXTENT:
                    anchor = whole(x), whole(y)
                    if not bends_too_much(line, anchor, segment, length):
                        found.append((anchor, segment))
                marked += spacing
        return found

    return along(first % spacing) or ([] if continued else along(ends[LAST] / 2 % spacing))


def moved(point: XY, normal: XY) -> XY:
    return point[0] + normal[0], point[1] + normal[1]


def normal_of(start: XY, end: XY, offset: float) -> XY:
    dx, dy = end[0] - start[0], end[1] - start[1]
    length = math.hypot(dx, dy) or math.nan
    return -dy / length * offset, dx / length * offset


def crossing(a: XY, b: XY, c: XY, d: XY) -> XY | None:
    first, second = (b[0] - a[0], b[1] - a[1]), (d[0] - c[0], d[1] - c[1])
    across = second[1] * first[0] - second[0] * first[1]
    if abs(across) <= 1e-9 * math.hypot(*first) * math.hypot(*second):
        return None
    share = (second[0] * (a[1] - c[1]) - second[1] * (a[0] - c[0])) / across
    return a[0] + share * first[0], a[1] + share * first[1]


def offset_path(points: list[XY], anchor: XY, offset: float) -> Iterator[tuple[XY, XY]]:
    before, begin = anchor, None
    for at, point in enumerate(points):
        after = points[at + 1] if at + 1 < len(points) else None
        if before == point and not after:
            return
        start, end = (before, point) if before != point else (point, after)
        normal = normal_of(start, end, offset)
        begin = begin or moved(before, normal)
        finish = moved(point, normal)
        if after:
            turned = normal_of(point, after, offset)
            finish = crossing(begin, finish, moved(point, turned), moved(after, turned)) or finish
        yield begin, finish
        before, begin = point, finish


def placed(path: list[tuple[XY, XY]], distance: float) -> XY | None:
    for begin, finish in path:
        length = math.dist(begin, finish)
        if not length <= distance:
            share = distance / length
            return tuple(a + (b - a) * share for a, b in zip(begin, finish, strict=True))
        distance -= length
    return None


def crowding(line: list[XY], anchor: XY, segment: int, centres: list[float], zoom: float) -> float:
    scale = 2 ** (zoom - min(CLOSEST, math.floor(zoom))) / UNITS_PER_PX
    size = 11 + min(3, max(0, zoom - 12))
    points = [(x * scale, y * scale) for x, y in line]
    start = anchor[0] * scale, anchor[1] * scale
    ahead = list(offset_path(points[segment + 1 :], start, size))
    behind = list(offset_path(points[segment::-1], start, -size))
    wanted = [centre * size for centre in centres]

    def place(sign: int) -> list[XY | None]:
        return [placed(ahead if at * sign > 0 else behind, abs(at)) for at in wanted]

    letters = place(1)
    if None not in letters and letters[0][0] > letters[LAST][0]:
        letters = place(-1)
    if None in letters:
        return 0
    if any(math.isnan(x) for x, _ in letters):
        return math.inf
    gaps = zip(pairwise(letters), pairwise(wanted), strict=True)
    return max((b - a - math.dist(one, two) for (one, two), (a, b) in gaps), default=0)


def carrying_name(lines: list) -> list[list[list[float]]]:
    def km(line: list) -> float:
        return sum(
            math.hypot((b[0] - a[0]) * math.cos(math.radians(b[1])), b[1] - a[1]) * 111.32
            for a, b in pairwise(line)
        )

    longest = max(lines, key=km)
    return [line for line in lines if line is longest or km(line) >= OWN_LABEL_KM]


def label_places(street: dict, level: int) -> Iterator[tuple[list[XY], XY, int, XY]]:
    length = sum(WIDTHS[letter] for letter in street["he"]) / 1000 * LARGEST_TEXT * UNITS_PER_PX
    units = 2**level * EXTENT
    for source in carrying_name(street["lines"]):
        line = [world(point) for point in source]
        least = -1 if level == CLOSEST else TOLERANCE / 2**level
        kept = [
            (x * units, y * units)
            for (x, y), weight in zip(line, weights(line), strict=True)
            if weight > least
        ]
        columns, rows = ({int(p[axis] // EXTENT) for p in kept} for axis in (0, 1))
        for column in range(min(columns), max(columns) + 1):
            for row in range(min(rows), max(rows) + 1):
                for part in in_tile(kept, column, row):
                    for anchor, segment in anchors(part, length):
                        corner = moved(anchor, (column * EXTENT, row * EXTENT))
                        yield part, anchor, segment, (corner[0] / units, corner[1] / units)


def nearest(street: dict, at: XY) -> list[float]:
    points = [point for part in street["lines"] for point in part]
    return min(points, key=lambda point: math.dist(world(point), at))


def problems(street: dict) -> tuple[float, str, str]:
    left_to_right = re.sub(r"[0-9]+", lambda number: number[0][::-1], street["he"][::-1])
    widths = [WIDTHS[letter] / 1000 for letter in left_to_right]
    centres = [
        end - width / 2 - sum(widths) / 2
        for width, end in zip(widths, accumulate(widths), strict=True)
    ]
    worst, crowded, missing = 0.0, "", ""
    for level in LEVELS:
        units = 2**level * EXTENT
        for line, anchor, segment, at in label_places(street, level):
            zooms = [level] if level == CLOSEST else [level + share for share in SHARES]
            close = max(crowding(line, anchor, segment, centres, zoom) for zoom in zooms)
            if close == math.inf:
                twice = min(
                    (a for a, b in pairwise(line) if a == b), key=lambda a: math.dist(a, anchor)
                )
                there = tuple(
                    whole_map + (tile - label) / units
                    for whole_map, tile, label in zip(at, twice, anchor, strict=True)
                )
                lng, lat = nearest(street, there)
                missing = f"level {level}, point {lng},{lat}"
            elif close > worst:
                lng, lat = nearest(street, at)
                away = math.dist(world([lng, lat]), at) * units
                worst = close
                crowded = f"level {level}, point {lng},{lat} is {away:.1f} units from the anchor"
    return worst, crowded, missing


@cache
def all_problems() -> list[tuple[dict, float, str, str]]:
    streets = unpack(json.loads(OUT.read_text(encoding="utf-8")))["streets"]
    return [(street, *problems(street)) for street in streets]


def codes(path: Path) -> set[int]:
    with path.open(encoding="utf-8", newline="") as file:
        return {int(row["code"]) for row in csv.DictReader(file)}


def test_the_label_settings_these_tests_assume_are_the_ones_the_map_uses() -> None:
    ink = INK.read_text(encoding="utf-8")
    assert [line for line in SETTINGS if line not in ink] == [], (
        "The street label settings changed. Update the constants in test_labels.py, then work out "
        "label_nudges.csv and crowded_labels.csv again."
    )


def test_every_street_name_has_a_place_for_each_letter() -> None:
    missing = [
        f"{street['code']} {street['he']}: {gone}" for street, _, _, gone in all_problems() if gone
    ]
    assert missing == [], (
        "The map leaves out the whole name of these streets, because the line has this point twice "
        "once it is rounded to the map tile:\n"
        + "\n".join(missing)
        + "\nAdd a line to label_nudges.csv that moves the point about 10 cm, and run clean.py. "
        "Every street that shares the point moves with it."
    )


def test_no_street_name_gets_letters_on_top_of_each_other() -> None:
    nudged, known = codes(LABEL_NUDGES), codes(CROWDED)
    crowded = {
        street["code"]: f"{street['code']} {street['he']}: {close:.1f} px, {where}"
        for street, close, where, _ in all_problems()
        if close >= TOO_CLOSE_PX
    }
    assert nudged & known == set()
    new = [line for code, line in crowded.items() if code not in known]
    assert new == [], (
        "These street names now have two letters 1 px or more too close:\n"
        + "\n".join(new)
        + "\nIf the point is less than about 20 units from the anchor and no other street shares "
        "it, add a line to label_nudges.csv that moves it 1 to 3 m along its own street, or change "
        "the line the street already has, and run clean.py. If the street bends there, or the "
        "point is shared, add its code and name to crowded_labels.csv."
    )
    better = sorted(known - crowded.keys())
    assert better == [], f"No longer crowded, so take them out of crowded_labels.csv: {better}"
