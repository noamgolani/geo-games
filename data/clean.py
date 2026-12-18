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


def read_overrides(path: Path) -> dict[int, str]:
    with path.open(encoding="utf-8", newline="") as file:
        return {int(row["code"]): row["en"] for row in csv.DictReader(file)}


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


def clean(raw: dict, overrides: dict[int, str]) -> dict:
    streets = {}
    segments = {}
    seen = set()
    for feature in raw["features"]:
        attributes = feature["attributes"]
        he = clean_name(attributes["t_rechov"])
        if he in UNUSABLE_NAMES:
            continue
        code = attributes["k_rechov"]
        en = clean_name(attributes["shem_angli"])
        street = streets.setdefault(
            code,
            {
                "code": code,
                "he": he,
                "en": [en] if en else [],
                "type": clean_name(attributes["t_sug"]),
                "km": 0,
                "lines": [],
            },
        )
        for path in feature["geometry"]["paths"]:
            key = (code, json.dumps(path))
            if key in seen:
                continue
            seen.add(key)
            segments.setdefault(code, []).append(LineString(path))
    for code, en in overrides.items():
        if code in streets:
            streets[code]["en"].append(clean_name(en))
        else:
            print(f"Override for a street code that does not exist: {code} {en}")
    ordered = [streets[code] for code in sorted(streets)]
    for street in ordered:
        if not street["he"].isdigit() and not any(LATIN.search(en) for en in street["en"]):
            print(f"No English name: {street['code']} {street['he']}")
    for street in ordered:
        lines = segments[street["code"]]
        street["km"] = round(sum(counted_metres(line, lines) for line in lines) / 1000, 3)
        joined = line_merge(MultiLineString(lines))
        street["lines"] = [to_wgs84(line) for line in get_parts(joined)]
    return {
        "totalKm": round(sum(street["km"] for street in ordered), 3),
        "streetCount": len(ordered),
        "streets": ordered,
    }


if __name__ == "__main__":
    street_file = clean(json.loads(RAW.read_text(encoding="utf-8")), read_overrides(OVERRIDES))
    OUT.write_text(
        json.dumps(street_file, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
