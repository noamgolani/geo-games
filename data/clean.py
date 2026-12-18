import csv
import json
import math
import re
import unicodedata
from pathlib import Path

from pyproj import Transformer
from shapely import (
    LineString,
    MultiLineString,
    Polygon,
    STRtree,
    buffer,
    get_parts,
    line_merge,
    shortest_line,
    union_all,
)

RAW = Path(__file__).parent / "raw" / "street_axes.json"
OUT = Path(__file__).parent.parent / "static" / "streets.json"
OVERRIDES = Path(__file__).parent / "english_overrides.csv"
TOLERANCE_METRES = 2
PAIR_METRES = 20
PAIR_DEGREES = 10
STEP_METRES = 5
DECIMALS = 5
TOUCH_METRES = 0.5
GAP_METRES = 15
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


def to_wgs84(line: LineString) -> list[list[float]]:
    xs, ys = TO_WGS84.transform(*line.simplify(TOLERANCE_METRES).xy)
    return [[round(x, DECIMALS), round(y, DECIMALS)] for x, y in zip(xs, ys, strict=True)]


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
    return added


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
    surveyed = [street["lines"] for street in ordered]
    for street, extra in zip(ordered, links(surveyed, dropped), strict=True):
        joined = line_merge(MultiLineString(street["lines"] + extra))
        street["lines"] = [to_wgs84(line) for line in get_parts(joined)]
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
