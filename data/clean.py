import json
import unicodedata
from pathlib import Path

from pyproj import Transformer
from shapely import LineString, MultiLineString, get_parts, line_merge

RAW = Path(__file__).parent / "raw" / "street_axes.json"
OUT = Path(__file__).parent.parent / "static" / "streets.json"
TOLERANCE_METRES = 2
DECIMALS = 5
UNUSABLE_NAMES = {"", "*", "0"}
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


def to_wgs84(line: LineString) -> list[list[float]]:
    xs, ys = TO_WGS84.transform(*line.simplify(TOLERANCE_METRES).xy)
    return [[round(x, DECIMALS), round(y, DECIMALS)] for x, y in zip(xs, ys, strict=True)]


def clean(raw: dict) -> dict:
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
            line = LineString(path)
            street["km"] += line.length / 1000
            segments.setdefault(code, []).append(line)
    ordered = [streets[code] for code in sorted(streets)]
    for street in ordered:
        street["km"] = round(street["km"], 3)
        joined = line_merge(MultiLineString(segments[street["code"]]))
        street["lines"] = [to_wgs84(line) for line in get_parts(joined)]
    return {
        "totalKm": round(sum(street["km"] for street in ordered), 3),
        "streetCount": len(ordered),
        "streets": ordered,
    }


if __name__ == "__main__":
    street_file = clean(json.loads(RAW.read_text(encoding="utf-8")))
    OUT.write_text(
        json.dumps(street_file, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
