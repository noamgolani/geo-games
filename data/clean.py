import csv
import json
import math
import re
import unicodedata
from pathlib import Path

from pyproj import Transformer
from shapely import LineString, MultiLineString, get_parts, line_merge

RAW = Path(__file__).parent / "raw" / "street_axes.json"
OUT = Path(__file__).parent.parent / "static" / "streets.json"
OVERRIDES = Path(__file__).parent / "english_overrides.csv"
TOLERANCE_METRES = 2
PAIR_METRES = 20
PAIR_DEGREES = 10
STEP_METRES = 5
DECIMALS = 5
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
        street["lines"] = [to_wgs84(line) for line in get_parts(joined)]
        unscored = street["type"] in scoring["unscored_types"]
        unscored = unscored or street["code"] in scoring["unscored_codes"]
        if unscored and street["code"] not in scoring["scored_codes"]:
            street["unscored"] = True
    scored = [street for street in ordered if "unscored" not in street]
    lons, lats = zip(
        *(point for street in ordered for line in street["lines"] for point in line), strict=True
    )
    return {
        "totalKm": round(sum(street["km"] for street in scored), 3),
        "streetCount": len(scored),
        "bounds": [min(lons), min(lats), max(lons), max(lats)],
        "streets": ordered,
    }


if __name__ == "__main__":
    street_file = clean(
        json.loads(RAW.read_text(encoding="utf-8")), read_overrides(OVERRIDES), SCORING
    )
    OUT.write_text(
        json.dumps(street_file, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
