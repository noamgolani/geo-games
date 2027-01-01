import csv
import hashlib
import itertools
import json
import math
import re
from collections import Counter
from pathlib import Path

import pytest
from pyproj import Transformer
from shapely import LineString, MultiLineString, Point, Polygon, box, union_all

from clean import (
    ALTERNATIVES,
    ARC_THIN_METRES,
    CHAIKIN_METRES,
    LABEL_NUDGES,
    NEIGHBOURHOOD_NAMES,
    NEIGHBOURHOODS,
    NEIGHBOURHOODS_OUT,
    OUT,
    OVERRIDES,
    RAW,
    SCORING,
    THIN_METRES,
    TO_GRID,
    TO_WGS84,
    add_hebrew,
    clean,
    fit_circle,
    members,
    neighbourhoods,
    nudge,
    pack,
    read_landmarks,
    read_overrides,
    simplified,
    to_wgs84,
    unnameable,
    unpack,
)
from clean import CITY as CITY_FILE

NO_RULES = {
    "one_road": {},
    "unnameable_types": [],
    "unnameable_names": "",
    "not_drawn_codes": [],
    "kept_gaps": [],
}

NUDGE_METRES = 0.25
EAST = 180000
NORTH = 665000
CITY = box(EAST - 9000, NORTH - 9000, EAST + 9000, NORTH + 9000)


def segment(code: int, name: str, path: list, en: str = "", kind: str = "רחוב") -> dict:
    return {
        "attributes": {
            "oid_rechov": code,
            "k_rechov": code,
            "t_rechov": name,
            "shem_angli": en,
            "ms_lamas": 0,
            "t_sug": kind,
            "k_kivun": 0,
            "k_reka": 100,
            "UniqueId": f"507-{code}",
        },
        "geometry": {"paths": [[[EAST + x, NORTH + y] for x, y in path]]},
    }


def run(
    *segments: dict,
    overrides: dict[int, list[str]] | None = None,
    scoring: dict = NO_RULES,
    city: Polygon = CITY,
) -> dict:
    raw = {"spatialReference": {"wkid": 2039}, "features": list(segments)}
    return clean(raw, overrides or {}, scoring, city)


def city_streets() -> dict:
    return unpack(json.loads(OUT.read_text(encoding="utf-8")))


def test_the_packed_file_holds_short_texts_and_unpacks_to_the_same_streets() -> None:
    street_file = {
        "totalKm": 1.5,
        "streetCount": 2,
        "streets": [
            {
                "code": 7,
                "he": "יפו",
                "en": ["Jaffa"],
                "km": 1,
                "lines": [[[34.76741, 32.05962], [34.767409, 32.05972]]],
            },
            {
                "code": 10,
                "he": "2",
                "en": [],
                "km": 0.5,
                "lines": [[[34.7674, 32.05], [34.7675, 32.05]], [[34.7, 32.1], [34.7, 32.2]]],
                "heAlt": ["שתיים"],
            },
        ],
    }
    packed = json.loads(json.dumps(pack(street_file)))
    assert packed == {
        "totalKm": 1.5,
        "streetCount": 2,
        "codes": "1)7",
        "he": "יפו,2;שתיים",
        "en": "Jaffa,",
        "metres": "~u.~u$~u8",
        "lines": "%')",
        "points": "&'''",
        "steps": "v~yxz`xx~vvZ#7$wz-7#}uz'~uu$#~uu.~uuu}x'",
        "rest": "#66",
    }
    assert unpack(packed) == street_file
    assert list(packed) == [
        "totalKm",
        "streetCount",
        "he",
        "en",
        "metres",
        "codes",
        "lines",
        "points",
        "steps",
        "rest",
    ]


def test_packing_loses_nothing_that_the_data_step_builds() -> None:
    bend = [(x, 40 * math.sin(x / 40)) for x in range(0, 400, 7)]
    built = run(segment(1, "אלנבי", bend, "ALLENBY"), segment(5, "הרצל", [(0, 90), (300, 95)]))
    without_types = [
        {field: value for field, value in street.items() if field != "type"}
        for street in built["streets"]
    ]
    assert unpack(pack(built)) == {**built, "streets": without_types}


def test_a_name_that_would_split_in_two_is_refused() -> None:
    built = run(segment(1, "אלנבי", [(0, 0), (90, 0)], "ALLENBY, SOUTH"))
    with pytest.raises(ValueError, match="comma"):
        pack(built)


def test_the_city_file_packs_to_itself() -> None:
    packed = json.dumps(pack(city_streets()), ensure_ascii=False, separators=(",", ":"))
    assert packed == OUT.read_text(encoding="utf-8")


def test_segments_are_grouped_into_streets_by_code() -> None:
    result = run(
        segment(2, "הרצל", [(0, 0), (300, 400)], "HERZL"),
        segment(1, "אלנבי", [(0, 0), (0, 100)], "ALLENBY"),
        segment(2, "הרצל", [(300, 500), (300, 650)], "HERZL"),
    )
    assert [
        (street["code"], street["he"], len(street["lines"])) for street in result["streets"]
    ] == [
        (1, "אלנבי", 1),
        (2, "הרצל", 2),
    ]
    assert result["streetCount"] == 2


def test_lengths_are_metres_in_the_israeli_grid_stored_as_kilometres() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (300, 400)]),
        segment(1, "אלנבי", [(300, 400), (300, 650)]),
        segment(2, "הרצל", [(0, 0), (0, 100)]),
    )
    assert [street["km"] for street in result["streets"]] == [0.75, 0.1]
    assert result["totalKm"] == 0.85


def test_segments_without_a_usable_name_are_dropped() -> None:
    result = run(
        segment(1, "*", [(0, 0), (0, 100)]),
        segment(2, "  ", [(0, 0), (0, 100)]),
        segment(0, "0", [(0, 0), (0, 100)], "UKNOWN"),
        segment(3, "אלנבי", [(0, 0), (0, 100)]),
    )
    assert [street["code"] for street in result["streets"]] == [3]


def test_numbered_streets_and_every_street_type_are_kept() -> None:
    types = ["רחוב", "שדרות", "דרך", "שביל", "סמטת", "כיכר", "גשר", "מתחם"]
    types += ["כביש", "רציף", "מבוא", "משעול", "רחבה", "כביש ש", "מדרגות", "טיילת"]
    result = run(
        *(
            segment(code, f"שם {code}", [(0, 0), (0, 100)], kind=kind)
            for code, kind in enumerate(types, 1)
        ),
        segment(8126, "8126", [(0, 0), (0, 100)], "8126", "שביל"),
    )
    assert [street["type"] for street in result["streets"]] == [*types, "שביל"]
    assert result["streets"][-1]["he"] == "8126"
    assert result["streets"][-1]["en"] == ["8126"]


def test_exact_duplicate_segments_are_dropped() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (0, 100)]),
        segment(1, "אלנבי", [(0, 0), (0, 100)]),
        segment(1, "אלנבי", [(0, 150), (0, 250)]),
    )
    assert len(result["streets"][0]["lines"]) == 2
    assert result["streets"][0]["km"] == 0.2


def test_names_are_cleaned() -> None:
    result = run(
        segment(1, "  לוין   שלום  ד״ר ", [(0, 0), (0, 100)], "DR  LEVIN SHALOM "),
        segment(2, "דולצ׳ין\u00a0אריה", [(0, 0), (0, 100)], "Sha’ul HaMelekh"),
        segment(3, "בר־כוכבא", [(0, 0), (0, 100)], "Bar\u2013Kochba"),
    )
    assert [(street["he"], street["en"]) for street in result["streets"]] == [
        ('לוין שלום ד"ר', ["DR LEVIN SHALOM"]),
        ("דולצ'ין אריה", ["Sha'ul HaMelekh"]),
        ("בר-כוכבא", ["Bar-Kochba"]),
    ]


def test_a_street_without_an_english_name_gets_an_empty_list() -> None:
    result = run(segment(1, "טאגור", [(0, 0), (0, 100)]))
    assert result["streets"][0]["en"] == []


def test_an_override_fills_a_missing_english_name() -> None:
    result = run(segment(1, "טאגור", [(0, 0), (0, 100)]), overrides={1: [" Tagore "]})
    assert result["streets"][0]["en"] == ["Tagore"]


def test_a_municipal_english_name_is_kept_beside_an_override() -> None:
    result = run(
        segment(1, 'חב"ד', [(0, 0), (0, 100)], "H?abad Blvd"),
        segment(2, "אלנבי", [(0, 0), (0, 100)], "ALLENBY"),
        overrides={1: ["Chabad"]},
    )
    assert [street["en"] for street in result["streets"]] == [
        ["H?abad Blvd", "Chabad"],
        ["ALLENBY"],
    ]


def test_corrected_english_names_come_last_and_the_municipal_spelling_stays() -> None:
    names = {street["code"]: street["en"] for street in city_streets()["streets"]}
    corrected = {
        435: ["HAKNESET KIKR", "Kikar HaKneset"],
        939: ["H A'ARAD", "HaArad"],
        3557: ["CYAYIN ABUL'AFIA", "Abulafia"],
        3951: ["Dajanu Fouad Ismael DR", "Dajani Fouad Ismael"],
        678: ["Uri Le ser", "Lesser Uri"],
        234: ["IBESHITZ", "Eybeschutz"],
        3066: ["ROMAN ROLAND", "Romain Rolland"],
    }
    assert {code: names[code] for code in corrected} == corrected


def test_a_street_code_repeated_in_the_overrides_file_adds_each_name(tmp_path: Path) -> None:
    path = tmp_path / "overrides.csv"
    path.write_text(
        "code,he,en\n406,המלך ג'ורג',King George\n1,יפו,Jaffa\n406,המלך ג'ורג',HaMelech George\n",
        encoding="utf-8",
    )
    overrides = read_overrides(path)
    assert overrides == {406: ["King George", "HaMelech George"], 1: ["Jaffa"]}
    result = run(
        segment(406, "המלך ג'ורג'", [(0, 0), (0, 100)], "HA-MELEKH GEORGE"), overrides=overrides
    )
    assert result["streets"][0]["en"] == ["HA-MELEKH GEORGE", "King George", "HaMelech George"]


def test_an_override_starting_with_a_dash_drops_that_municipal_english_name() -> None:
    result = run(
        segment(2129, "שורר חיים", [(0, 0), (0, 100)], "SHORASHIM"),
        segment(3691, "שרשים", [(0, 0), (0, 100)], "SHORASHIM"),
        overrides={2129: ["Shorer Haim", " -SHORASHIM "]},
    )
    assert [street["en"] for street in result["streets"]] == [["Shorer Haim"], ["SHORASHIM"]]


def test_an_override_for_a_street_code_that_does_not_exist_is_reported(
    capsys: pytest.CaptureFixture[str],
) -> None:
    result = run(segment(1, "טאגור", [(0, 0), (0, 100)]), overrides={1: ["Tagore"], 99: ["Gone"]})
    assert [street["code"] for street in result["streets"]] == [1]
    assert capsys.readouterr().out == "Override for a street code that does not exist: 99 Gone\n"


def test_a_hebrew_alternative_is_added_to_its_street_only(
    capsys: pytest.CaptureFixture[str],
) -> None:
    streets = [{"code": 403, "he": "ב' בנובמבר"}, {"code": 101, "he": "דיזנגוף"}]
    add_hebrew(streets, {403: [" 2  בנובמבר "], 99: ["איננו"]})
    assert streets == [
        {"code": 403, "he": "ב' בנובמבר", "heAlt": ["2 בנובמבר"]},
        {"code": 101, "he": "דיזנגוף"},
    ]
    out = capsys.readouterr().out
    assert out == "Hebrew alternative for a street code that does not exist: 99\n"


def test_the_city_file_carries_every_hebrew_alternative_of_the_street_it_was_written_for() -> None:
    streets = city_streets()["streets"]
    alternatives = read_overrides(ALTERNATIVES, "alt")
    assert {s["code"]: s["heAlt"] for s in streets if "heAlt" in s} == alternatives
    names = {street["code"]: street["he"] for street in streets}
    for code, written_for in read_overrides(ALTERNATIVES, "he").items():
        assert set(written_for) == {names[code]}


def test_real_streets_with_no_latin_english_name_are_listed(
    capsys: pytest.CaptureFixture[str],
) -> None:
    run(
        segment(1, "טאגור", [(0, 0), (0, 100)]),
        segment(2, "סוניה", [(0, 0), (0, 100)], "2"),
        segment(3, "אלנבי", [(0, 0), (0, 100)], "ALLENBY"),
        segment(4, "4", [(0, 0), (0, 100)], "4"),
        segment(5, "וולפסון", [(0, 0), (0, 100)]),
        overrides={5: ["Wolfson"]},
    )
    assert capsys.readouterr().out == "No English name: 1 טאגור\nNo English name: 2 סוניה\n"


def test_lines_are_simplified_and_written_in_wgs84_after_measuring() -> None:
    zigzag = [(x, 1.9 * (x % 4 == 2)) for x in range(0, 101, 2)]
    street = run(segment(1, "אלנבי", zigzag))["streets"][0]
    assert street["km"] == 0.138
    [line] = street["lines"]
    assert len(line) == 2
    for lon, lat in line:
        assert 34.7 < lon < 34.9
        assert 32.0 < lat < 32.2
        assert round(lon, 5) == lon
        assert round(lat, 5) == lat


def test_touching_segments_of_a_street_are_joined_into_one_line() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (0, 100)]),
        segment(1, "אלנבי", [(300, 100), (0, 100)]),
        segment(2, "הרצל", [(300, 100), (300, 300)]),
    )
    allenby, herzl = result["streets"]
    assert len(allenby["lines"]) == 1
    assert len(allenby["lines"][0]) == 3
    assert allenby["km"] == 0.4
    assert len(herzl["lines"]) == 1
    assert result["totalKm"] == 0.6


def test_segments_of_a_street_that_do_not_touch_stay_separate_lines() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (0, 100)]),
        segment(1, "אלנבי", [(0, 120), (0, 200)]),
    )
    assert len(result["streets"][0]["lines"]) == 2
    assert result["streets"][0]["km"] == 0.18


def test_a_parallel_pair_of_a_street_counts_the_length_of_one_line() -> None:
    result = run(
        segment(1, "רוטשילד", [(0, 0), (0, 500)]),
        segment(1, "רוטשילד", [(15, 500), (15, 0)]),
    )
    street = result["streets"][0]
    assert street["km"] == 0.5
    assert len(street["lines"]) == 2


def test_a_street_drawn_as_a_single_line_keeps_its_full_length() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (0, 100)]),
        segment(1, "אלנבי", [(0, 100), (0, 300)]),
        segment(1, "אלנבי", [(0, 300), (50, 300)]),
        segment(1, "אלנבי", [(50, 300), (50, 0)]),
    )
    assert result["streets"][0]["km"] == 0.65


def test_two_different_streets_running_close_together_are_not_halved() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (0, 500)]),
        segment(2, "הרצל", [(10, 0), (10, 500)]),
    )
    assert [street["km"] for street in result["streets"]] == [0.5, 0.5]
    assert result["totalKm"] == 1


def test_the_two_directions_of_the_ayalon_are_one_street_counted_once() -> None:
    result = run(
        segment(2226, "נתיבי אילון דרום", [(0, 0), (0, 1000)], "AYALON SOUTH", "כביש"),
        segment(2227, "נתיבי אילון צפון", [(40, 1100), (40, 600)], "AYALON NORTH", "כביש"),
        segment(2227, "נתיבי אילון צפון", [(40, 600), (40, 0)], "AYALON NORTH", "כביש"),
        segment(1, "אלנבי", [(100, 0), (100, 100)]),
        scoring=SCORING,
    )
    allenby, ayalon = result["streets"]
    assert ayalon["code"] == 2226
    assert ayalon["he"] == "נתיבי איילון"
    assert ayalon["en"] == ["AYALON SOUTH", "AYALON NORTH"]
    assert ayalon["km"] == 1.05
    assert len(ayalon["lines"]) == 2
    assert allenby["km"] == 0.1
    assert result["streetCount"] == 2
    assert result["totalKm"] == 1.15


BRIDGES_OUT = {**NO_RULES, "unnameable_types": ["גשר"]}


def test_bridges_access_roads_and_letter_lanes_leave_the_file_and_the_totals() -> None:
    result = run(
        segment(1, "אנקאווא", [(0, 0), (0, 300)]),
        segment(4087, "ח'", [(0, 100), (60, 100)]),
        segment(5229, "כניסה דרומית לחניון אביב", [(0, 0), (50, 300)], kind="כביש ש"),
        segment(9018, "בר יהודה", [(-50, 50), (50, 50)], kind="גשר"),
        segment(9023, "9023", [(-50, 250), (50, 250)], kind="גשר"),
        scoring=SCORING,
    )
    assert [street["code"] for street in result["streets"]] == [1]
    assert result["streetCount"] == 1
    assert result["totalKm"] == 0.3


def test_a_bridge_with_the_name_of_a_street_is_drawn_with_it_and_adds_no_kilometres() -> None:
    result = run(
        segment(533, "שדה יצחק", [(0, 0), (0, 300)]),
        segment(730, "השלום", [(200, 0), (200, 300)], kind="דרך"),
        segment(9060, "יצחק שדה", [(-50, 100), (50, 100)], kind="גשר"),
        segment(9039, "דרך השלום", [(150, 100), (250, 100)], kind="גשר"),
        scoring=BRIDGES_OUT,
    )
    assert [street["code"] for street in result["streets"]] == [533, 730]
    assert [len(street["lines"]) for street in result["streets"]] == [2, 2]
    assert [street["km"] for street in result["streets"]] == [0.3, 0.3]


def test_a_bridge_alongside_the_street_it_is_named_after_is_not_drawn() -> None:
    result = run(
        segment(1, "לוינסקי", [(0, 0), (0, 300)]),
        segment(9004, "לוינסקי", [(4, 50), (4, 250)], kind="גשר"),
        scoring=BRIDGES_OUT,
    )
    assert [len(street["lines"]) for street in result["streets"]] == [1]


def test_a_street_only_a_bridge_joins_to_the_network_keeps_that_bridge() -> None:
    result = run(
        segment(1, "וייז", [(0, 0), (300, 0)]),
        segment(2063, "שבט דן", [(100, 100), (100, 200)]),
        segment(9010, "9010", [(100, 0), (100, 100)], kind="גשר"),
        segment(9011, "9011", [(200, 0), (200, 100)], kind="גשר"),
        scoring=BRIDGES_OUT,
    )
    weizz, dan = result["streets"]
    assert len(weizz["lines"]) == 1
    [line] = dan["lines"]
    assert LineString(grid(line)).length == pytest.approx(200, abs=1)
    assert [weizz["km"], dan["km"]] == [0.3, 0.1]


def test_a_piece_cut_off_by_a_dropped_segment_is_drawn_with_the_segment_that_joins_it() -> None:
    result = run(
        segment(2, "הרצל", [(0, 0), (500, 0)]),
        segment(1, "אלנבי", [(0, 0), (0, 100)]),
        segment(1, "אלנבי", [(200, 200), (300, 300)]),
        segment(0, "0", [(300, 300), (300, 0)]),
        segment(30001, "*", [(300, 300), (400, 400)]),
        segment(0, "0", [(1000, 1000), (1000, 1100)]),
    )
    allenby, herzl = result["streets"]
    assert sorted(len(line) for line in allenby["lines"]) == [2, 3]
    assert len(herzl["lines"]) == 1
    assert allenby["km"] == 0.241
    assert result["streetCount"] == 2
    assert result["totalKm"] == 0.741


def test_a_gap_under_15_m_to_the_streets_is_closed_and_a_wider_one_is_not() -> None:
    result = run(
        segment(2, "הרצל", [(0, 0), (500, 0)]),
        segment(3, "ביאליק", [(100, 10), (150, 100)]),
        segment(4, "גורדון", [(300, 20), (300, 100)]),
    )
    herzl, bialik, gordon = result["streets"]
    assert len(bialik["lines"]) == 1
    assert min(lat for _, lat in bialik["lines"][0]) <= max(lat for _, lat in herzl["lines"][0])
    assert [len(line) for line in gordon["lines"]] == [2]
    assert len(herzl["lines"]) == 1
    assert [herzl["km"], bialik["km"], gordon["km"]] == [0.5, 0.103, 0.08]


def test_streets_on_the_not_drawn_list_leave_the_file() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (0, 100)]),
        segment(1314, 'אוניברסיטת ת"א', [(50, 50), (50, 150)], kind="מתחם"),
        scoring={**NO_RULES, "not_drawn_codes": [1314]},
    )
    assert [street["code"] for street in result["streets"]] == [1]
    assert result["streetCount"] == 1
    assert result["totalKm"] == 0.1


GRID = Transformer.from_crs(4326, 2039, always_xy=True)


def grid(line: list) -> list[tuple[float, float]]:
    xs, ys = GRID.transform(*zip(*line, strict=True))
    return [(x - EAST, y - NORTH) for x, y in zip(xs, ys, strict=True)]


def test_a_ring_of_points_on_a_circle_is_drawn_round_and_keeps_its_surveyed_length() -> None:
    ring = [(50 * math.cos(math.tau * i / 24), 50 * math.sin(math.tau * i / 24)) for i in range(25)]
    ring[-1] = ring[0]
    street = run(segment(1, "כיכר", ring, kind="כיכר"))["streets"][0]
    assert street["km"] == round(LineString(ring).length / 1000, 3)
    assert street["km"] != round(math.tau * 50 / 1000, 3)
    [line] = street["lines"]
    assert len(line) > 48
    assert any(round(lon, 5) != lon for lon, _ in line)
    drawn = LineString(grid(line)).segmentize(0.05)
    x, y, radius, _ = fit_circle(drawn)
    assert max(abs(math.dist((x, y), point) - radius) for point in drawn.coords) < 0.15


def test_a_straight_street_with_small_wiggles_keeps_only_its_ends() -> None:
    wiggly = [(x, 0.4 * math.sin(x)) for x in range(0, 501, 10)]
    [line] = run(segment(1, "אלנבי", wiggly))["streets"][0]["lines"]
    assert len(line) == 2


def test_a_real_corner_stays_sharp() -> None:
    corner = [(0, 0), (0, 50), (0, 100), (50, 100), (100, 100)]
    [line] = run(segment(1, "אלנבי", corner))["streets"][0]["lines"]
    expected = [(0, 0), (0, 100), (100, 100)]
    assert len(line) == len(expected)
    for point, corner in zip(grid(line), expected, strict=True):
        assert math.dist(point, corner) < 1


def test_a_gentle_curve_is_cut_smooth_and_stays_close_to_its_survey() -> None:
    curve = [(100 * math.sin(i / 10), 100 - 100 * math.cos(i / 10)) for i in range(20)]
    [line] = run(segment(1, "אלנבי", curve))["streets"][0]["lines"]
    assert len(line) > len(LineString(curve).simplify(2).coords)
    drawn = LineString(grid(line))
    assert max(drawn.distance(Point(point)) for point in curve) < 2.5


def test_a_point_shared_by_two_streets_does_not_move() -> None:
    curve = [(100 * math.sin(i / 10), 100 - 100 * math.cos(i / 10)) for i in range(8)]
    result = run(
        segment(1, "אלנבי", curve),
        segment(2, "הרצל", [curve[3], (curve[3][0], -100)]),
    )
    curved, stub = (street["lines"][0] for street in result["streets"])
    assert stub[0] in curved


def test_a_street_ending_in_the_middle_of_a_segment_still_touches_it_after_simplifying() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (100, 1.5), (200, 0)]),
        segment(2, "הרצל", [(50, 0.75), (50, 100)]),
    )
    kinked, stub = (street["lines"][0] for street in result["streets"])
    assert len(kinked) == 3
    assert stub[0] in kinked
    assert result["streets"][0]["km"] == round(
        LineString([(0, 0), (100, 1.5), (200, 0)]).length / 1000, 3
    )


def test_streets_crossing_at_a_surveyed_point_share_it_and_a_road_passing_over_does_not() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (100, 1.5), (200, 0)]),
        segment(2, "הרצל", [(100, -80), (100, 1.5), (100, 80)]),
        segment(3, "איילון", [(50, -80), (50, 80)]),
    )
    allenby, herzl, ayalon = (
        {tuple(point) for line in street["lines"] for point in line} for street in result["streets"]
    )
    assert len(allenby & herzl) == 1
    assert not allenby & ayalon


def test_a_free_end_just_past_a_street_is_joined_to_it_and_a_road_carrying_on_is_not() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (300, 0)]),
        segment(2, "הרצל", [(100, -80), (100, 0.8)]),
        segment(3, "מוזס", [(200, -80), (200, 0.8)]),
        segment(4, "גשר", [(200, 0.8), (200, 80)]),
    )
    allenby, herzl, moses, _ = (
        {tuple(point) for line in street["lines"] for point in line} for street in result["streets"]
    )
    assert len(allenby & herzl) == 1
    assert not allenby & moses


def test_a_bend_is_cut_into_a_curve_within_the_cap_of_the_survey() -> None:
    bend = [(0, 0), (100, 0), (100 + 100 * math.cos(1.2), 100 * math.sin(1.2))]
    street = run(segment(1, "אלנבי", bend))["streets"][0]
    assert street["km"] == round(LineString(bend).length / 1000, 3)
    [line] = street["lines"]
    drawn = grid(line)
    assert len(drawn) > len(bend)
    for end, surveyed in ((line[0], bend[0]), (line[-1], bend[2])):
        lon, lat = TO_WGS84.transform(EAST + surveyed[0], NORTH + surveyed[1])
        assert end == [round(lon, 5), round(lat, 5)]
    assert CHAIKIN_METRES - 1 < LineString(drawn).distance(Point(bend[1])) < CHAIKIN_METRES + 0.2


def test_a_bend_at_a_junction_stays_sharp() -> None:
    bend = [(0, 0), (100, 0), (100 + 100 * math.cos(0.4), 100 * math.sin(0.4))]
    result = run(segment(1, "אלנבי", bend), segment(2, "הרצל", [(100, 0), (100, -100)]))
    bent, stub = (street["lines"][0] for street in result["streets"])
    assert len(bent) == len(bend)
    assert stub[0] == bent[1]


def test_a_dog_leg_stays_sharp() -> None:
    dog_leg = [(0, 0), (50, 0), (65, 10), (115, 10)]
    [line] = run(segment(1, "אלנבי", dog_leg))["streets"][0]["lines"]
    assert len(line) == len(dog_leg)


def test_the_corners_of_a_square_stay_sharp() -> None:
    square = [(0, 0), (60, 0), (90, 45), (60, 90), (0, 90), (-30, 45), (0, 0)]
    [line] = run(segment(1, "כיכר", square, kind="כיכר"))["streets"][0]["lines"]
    assert len(line) == len(square)


def test_a_thinned_run_keeps_every_pinned_point_and_stays_within_the_cap() -> None:
    street = [(0, 0), (50, 0.1), (100, 0), (150, 30), (200, 80)]
    result = run(
        segment(1, "אלנבי", street),
        segment(2, "הרצל", [(50, 0.1), (50, -100)]),
    )
    drawn, stub = (found["lines"][0] for found in result["streets"])
    assert stub[0] in drawn
    line = LineString(grid(drawn))
    assert line.distance(Point(street[3])) < CHAIKIN_METRES + THIN_METRES
    assert len(drawn) < 30


def test_drawing_never_changes_the_kilometres_of_the_real_city() -> None:
    rings = json.loads(CITY_FILE.read_text(encoding="utf-8"))["features"][0]["geometry"]["rings"]
    street_file = clean(
        json.loads(RAW.read_text(encoding="utf-8")),
        read_overrides(OVERRIDES),
        SCORING,
        union_all([Polygon(ring) for ring in rings]),
    )
    assert not any(unnameable(street, SCORING) for street in street_file["streets"])
    for streets in (street_file, city_streets()):
        figures = [[street["code"], street["km"]] for street in streets["streets"]]
        figures += [streets["totalKm"], streets["streetCount"]]
        digest = hashlib.sha256(json.dumps(figures, separators=(",", ":")).encode()).hexdigest()
        assert digest == "3e05d4a9d61c7abb78389c1d68bf3aa8c8e2ab437fc8a1f58ef4d6b5d50d8802"


def polygon(radius: float, sides: int) -> list[tuple[float, float]]:
    ring = [
        (radius * math.cos(math.tau * i / sides), radius * math.sin(math.tau * i / sides))
        for i in range(sides)
    ]
    return [*ring, ring[0]]


def test_a_small_ring_drawn_as_a_polygon_is_drawn_round_and_keeps_its_surveyed_length() -> None:
    ring = polygon(10, 8)
    street = run(segment(1, "כיכר", ring, kind="כיכר"))["streets"][0]
    assert street["km"] == round(LineString(ring).length / 1000, 3)
    [line] = street["lines"]
    assert any(round(lon, 5) != lon for lon, _ in line)
    assert max(abs(math.dist(point, (0, 0)) - 10) for point in grid(line)) < 0.15


def test_a_street_through_a_small_ring_is_cut_where_it_enters_the_ring() -> None:
    pie = [(0, 0), *polygon(10, 12), (0, 0)]
    result = run(
        segment(1, "כיכר", pie, kind="כיכר"),
        segment(2, "אלנבי", [(0, -60), (0, 60)]),
    )
    ring, through = result["streets"]
    [circle] = ring["lines"]
    assert min(math.dist(point, (0, 0)) for point in grid(circle)) > 9.85
    assert len(through["lines"]) == 2
    for line in map(grid, through["lines"]):
        assert min(math.dist(point, (0, 0)) for point in line) > 9.85
        assert min(abs(math.dist(end, (0, 0)) - 10) for end in (line[0], line[-1])) < 0.15
    assert through["km"] == 0.12


def test_a_square_block_the_size_of_a_small_ring_is_not_drawn_round() -> None:
    square = [(x, 0) for x in range(0, 20, 5)] + [(20, y) for y in range(0, 20, 5)]
    square += [(x, 20) for x in range(20, 0, -5)] + [(0, y) for y in range(20, -1, -5)]
    [line] = run(segment(1, "אלנבי", square))["streets"][0]["lines"]
    expected = [(0, 0), (20, 0), (20, 20), (0, 20), (0, 0)]
    assert len(line) == len(expected)
    for point, corner in zip(grid(line), expected, strict=True):
        assert math.dist(point, corner) < 1


def test_a_square_on_the_round_list_is_drawn_as_the_smallest_circle_around_it() -> None:
    kite = [(0, 0), (20, 6), (28, 0), (20, -6), (0, 0)]
    [line] = run(segment(435, "הכנסת", kite, kind="כיכר"))["streets"][0]["lines"]
    assert max(abs(math.dist(point, (14, 0)) - 14) for point in grid(line)) < 0.15


SMALL_CITY = box(EAST, NORTH - 500, EAST + 1000, NORTH + 500)


def test_a_street_crossing_the_city_edge_is_cut_at_the_edge_and_scores_only_the_inside() -> None:
    street = run(segment(1, "אלנבי", [(500, 0), (1500, 0)]), city=SMALL_CITY)["streets"][0]
    assert street["km"] == 0.5
    [line] = street["lines"]
    assert [round(x) for x, _ in grid(line)] == [500, 1000]


def test_a_street_running_along_the_city_edge_within_10_m_is_kept_whole() -> None:
    along = [(800, -200), (1005, -200), (1005, 200)]
    street = run(segment(1, "אלנבי", along), city=SMALL_CITY)["streets"][0]
    assert street["km"] == 0.605
    [line] = street["lines"]
    assert [(round(x), round(y)) for x, y in grid(line)] == along


def test_a_street_running_along_the_edge_then_leaving_keeps_10_m_of_the_way_out() -> None:
    leaving = [(800, -200), (1005, -200), (1005, 200), (1105, 200)]
    street = run(segment(1, "אלנבי", leaving), city=SMALL_CITY)["streets"][0]
    assert street["km"] == 0.61
    [line] = street["lines"]
    assert [(round(x), round(y)) for x, y in grid(line)][-1] == (1010, 200)


def test_a_street_inside_the_city_is_unchanged_by_the_edge() -> None:
    inside = segment(1, "אלנבי", [(100, 0), (300, 50), (400, 0)])
    assert run(inside, city=SMALL_CITY) == run(inside)


def test_a_street_wholly_outside_the_city_leaves_the_file() -> None:
    result = run(
        segment(1, "אלנבי", [(100, 0), (400, 0)]),
        segment(2, "גלילות", [(1100, 0), (1400, 0)]),
        city=SMALL_CITY,
    )
    assert [street["code"] for street in result["streets"]] == [1]
    assert result["totalKm"] == 0.3


def test_a_flag_shaped_square_off_the_round_list_stays_as_surveyed() -> None:
    kite = [(0, 0), (20, 6), (28, 0), (20, -6), (0, 0)]
    [line] = run(segment(2162, "מיכאלס", kite, kind="כיכר"))["streets"][0]["lines"]
    assert len(line) == len(kite)
    for point, corner in zip(grid(line), kite, strict=True):
        assert math.dist(point, corner) < 1


def test_a_ring_on_the_not_round_list_stays_as_surveyed() -> None:
    ring = [*polygon(10, 8)[:-1], (10, 1)]
    [line] = run(segment(2411, "2411", ring, kind="כיכר"))["streets"][0]["lines"]
    radii = [math.dist(point, (0, 0)) for point in grid(line)]
    assert max(radii) - min(radii) > 0.3


def test_a_street_along_the_edge_that_goes_30_m_out_and_back_is_kept_whole() -> None:
    bulge = [(800, -200), (1005, -200), (1005, -30), (1030, -30), (1030, 30), (1005, 30)]
    bulge += [(1005, 200)]
    street = run(segment(1, "אלנבי", bulge), city=SMALL_CITY)["streets"][0]
    assert street["km"] == round(LineString(bulge).length / 1000, 3)
    [line] = street["lines"]
    assert max(x for x, _ in grid(line)) > 1029


def test_a_street_along_the_edge_that_goes_12_m_out_and_stays_out_is_cut() -> None:
    leaving = [(800, -200), (1005, -200), (1005, -30), (1012, -30), (1012, 200)]
    street = run(segment(1, "אלנבי", leaving), city=SMALL_CITY)["streets"][0]
    assert street["km"] == round(LineString(leaving[:3]).length / 1000 + 0.005, 3)
    [line] = street["lines"]
    assert max(x for x, _ in grid(line)) < 1010.5


def test_an_end_8_m_short_of_the_street_it_points_at_is_snapped_and_one_16_m_short_is_not() -> None:
    result = run(
        segment(1, "נחלת בנימין", [(0, 0), (0, 300)]),
        segment(6, "יהודה הלוי", [(3, 100), (100, 100)]),
        segment(7, "מונטיפיורי", [(8, 200), (100, 200)]),
        segment(8, "אלנבי", [(100, 0), (100, 300)]),
        segment(9, "רוטשילד", [(16, 250), (100, 250)]),
    )
    _, halevi, montefiore, _, rothschild = result["streets"]
    assert min(x for x, _ in grid(halevi["lines"][0])) < 1
    assert min(x for x, _ in grid(montefiore["lines"][0])) < 1
    assert min(x for x, _ in grid(rothschild["lines"][0])) > 15
    assert [halevi["km"], montefiore["km"], rothschild["km"]] == [0.097, 0.092, 0.084]
    assert result["totalKm"] == 0.873


def test_a_far_end_is_snapped_only_within_30_degrees_and_with_no_street_in_the_way() -> None:
    rise = 90 * math.tan(math.radians(20))
    result = run(
        segment(1, "נחלת בנימין", [(0, 0), (0, 300)]),
        segment(8, "אלנבי", [(100, 0), (100, 300)]),
        segment(10, "שינקין", [(100, 50 + rise), (10, 50)]),
        segment(11, "גן", [(5, 49.5), (5, 56)]),
        segment(12, "מלצ'ט", [(100, 150 + rise), (10, 150)]),
        segment(13, "בלפור", [(100, 290), (10, 200)]),
    )
    ends = {
        street["code"]: min(x for x, _ in grid(street["lines"][0])) for street in result["streets"]
    }
    assert ends[10] > 9
    assert ends[12] < 1
    assert ends[13] > 9


def test_an_end_on_the_kept_gaps_list_is_not_snapped() -> None:
    lon, lat = Transformer.from_crs(2039, 4326, always_xy=True).transform(EAST + 3, NORTH + 100)
    result = run(
        segment(1, "נחלת בנימין", [(0, 0), (0, 300)]),
        segment(6, "יהודה הלוי", [(3, 100), (100, 100)]),
        segment(8, "אלנבי", [(100, 0), (100, 300)]),
        scoring={**NO_RULES, "kept_gaps": [[round(lon, 5), round(lat, 5)]]},
    )
    assert min(x for x, _ in grid(result["streets"][1]["lines"][0])) > 2


def test_an_end_beside_a_street_but_not_pointing_at_it_is_not_snapped() -> None:
    result = run(
        segment(1, "נחלת בנימין", [(0, 0), (0, 300)]),
        segment(6, "יהודה הלוי", [(3, 100), (3, 200)]),
        segment(8, "אלנבי", [(3, 200), (100, 200)]),
    )
    assert min(y for _, y in grid(result["streets"][1]["lines"][0])) > 99


def test_two_ends_within_half_a_metre_meet_at_their_midpoint_and_km_do_not_change() -> None:
    result = run(
        segment(1, "אלנבי", [(0, 0), (0, 100)]),
        segment(2, "הרצל", [(0.4, 100), (100, 150)]),
    )
    allenby, herzl = result["streets"]
    assert allenby["lines"][0][-1] == herzl["lines"][0][0]
    assert math.dist(grid([herzl["lines"][0][0]])[0], (0.2, 100)) < 1
    assert [allenby["km"], herzl["km"]] == [0.1, 0.111]


def test_letter_lanes_are_told_from_street_names_that_are_initials() -> None:
    names = ["ח'", 'ט"ז', 'י"א', 'נ"ו', "כ'", 'פ"ד', 'רש"י', 'חב"ד', 'ח"ן', 'נ"ס', "הס", "355"]
    assert [n for n in names if re.fullmatch(SCORING["unnameable_names"], n)] == names[:6]


def test_every_line_in_the_city_file_belongs_to_a_street_a_player_can_name() -> None:
    street_file = city_streets()
    streets = street_file["streets"]
    rail_foot_or_ramp = re.compile(r"\b(רכבת|ברזל|רגלי|הולכי|גישה|כניסה|לכוון)\b")
    assert [
        (street["code"], street["he"])
        for street in streets
        if unnameable({**street, "type": ""}, SCORING)
        or rail_foot_or_ramp.search(street["he"])
        or not re.search("[א-ת]{2}|^[0-9]+$", street["he"].replace('"', ""))
    ] == []
    assert sum(street["he"].isdigit() for street in streets) == 370
    keys = {"code", "he", "en", "km", "lines"}
    assert all(set(street) - {"heAlt"} == keys and street["km"] > 0 for street in streets)
    assert [street_file["totalKm"], street_file["streetCount"], len(streets)] == [
        732.229,
        2445,
        2445,
    ]


def test_drawn_lines_follow_their_own_street_but_for_six_attached_pieces_and_a_fitted_circle() -> (
    None
):
    survey = {}
    for feature in json.loads(RAW.read_text(encoding="utf-8"))["features"]:
        code = feature["attributes"]["k_rechov"]
        survey.setdefault(2226 if code == 2227 else code, []).extend(feature["geometry"]["paths"])
    off = {}
    for street in city_streets()["streets"]:
        drawn = MultiLineString(
            [[GRID.transform(*point) for point in line] for line in street["lines"]]
        )
        near = MultiLineString(survey[street["code"]]).buffer(CHAIKIN_METRES + 0.5)
        if (away := drawn.difference(near).length) > 10:
            off[street["code"]] = round(away)
    assert off == {435: 24, 533: 107, 730: 148, 744: 36, 1250: 99, 2063: 73, 3691: 14}


def test_every_street_end_at_a_drawn_circle_lies_on_the_circle() -> None:
    lines = [
        [GRID.transform(*point) for point in line]
        for street in city_streets()["streets"]
        for line in street["lines"]
    ]
    rings = []
    for line in lines:
        if len(line) >= 16 and math.dist(line[0], line[-1]) < 0.05:
            x, y, radius, rms = fit_circle(LineString(line))
            if rms < 0.15:
                rings.append(((x, y), radius, LineString(line)))
    ends = [
        ring.distance(Point(end))
        for centre, radius, ring in rings
        for line in lines
        for end in (line[0], line[-1])
        if abs(math.dist(end, centre) - radius) < 3 and math.dist(line[0], line[-1]) > 0.05
    ]
    assert len(rings) > 40
    assert len(ends) > 140
    assert max(ends) < 0.1


def test_a_capped_arc_is_thinned_more_finely_than_the_rest_of_the_line() -> None:
    off = (ARC_THIN_METRES + THIN_METRES) / 2
    line = [(0.0, 0.0), (10.0, off), (20.0, 0.0)]
    ends = {line[0], line[-1]}
    assert simplified(line, ends, THIN_METRES, frozenset(ends)) == line
    assert simplified(line, ends, THIN_METRES) == [line[0], line[-1]]


def test_the_city_streets_that_meet_share_a_point_and_all_but_four_scored_ones_connect() -> None:
    streets = city_streets()["streets"]
    at = {}
    for street in streets:
        for point in {tuple(point) for line in street["lines"] for point in line}:
            at.setdefault(point, set()).add(street["code"])
    touching = {street["code"]: set() for street in streets}
    for codes in at.values():
        for code in codes:
            touching[code] |= codes - {code}
    assert sum(map(len, touching.values())) == 2 * 5543
    assert 2237 not in touching[2226]
    reached = {187}
    queue = [187]
    for code in queue:
        queue += touching[code] - reached
        reached |= touching[code]
    assert set(touching) - reached == {2054, 2169, 2405, 3863}


@pytest.mark.parametrize(
    ("inside", "length", "belongs"),
    [(99, 1000, False), (100, 1000, True), (24, 100, False), (25, 100, True)],
)
def test_a_street_belongs_to_a_neighbourhood_from_100_m_or_a_quarter_of_its_length(
    inside: int, length: int, *, belongs: bool
) -> None:
    areas = {1: box(0, -50, inside, 50), 2: box(inside, -50, length, 50)}
    street = MultiLineString([[(0, 0), (length, 0)]])
    assert members(street, length, areas) == ([1, 2] if belongs else [2])


def test_both_carriageways_of_a_street_count_as_one_length() -> None:
    areas = {1: box(0, -50, 60, 50), 2: box(60, -50, 1000, 50)}
    street = MultiLineString([[(0, 0), (1000, 0)], [(0, 10), (1000, 10)]])
    assert members(street, 1000, areas) == [2]


def test_a_street_under_the_rule_everywhere_goes_where_most_of_it_lies_or_else_the_nearest() -> (
    None
):
    areas = {code: box(code * 20, 0, code * 20 + 20, 50) for code in range(5)}
    assert members(MultiLineString([[(1, 25), (22, 25)], [(25, 99), (199, 99)]]), 95, areas) == [0]
    assert members(MultiLineString([[(120, 0), (120, 50)]]), 50, areas) == [4]


@pytest.mark.parametrize(
    ("line", "belongs"),
    [
        ([(-10, 0), (-10, 200)], [1, 2]),
        ([(-20, 0), (-20, 200)], [2]),
        ([(0, 100), (-50, 100)], [2]),
        ([(5, 100), (-45, 100)], [2]),
        ([(-10, 0), (-10, 60), (-400, 60)], [2]),
    ],
    ids=["along", "too far", "touching", "crossing at one end", "along for a short stretch"],
)
def test_a_street_along_a_boundary_belongs_to_both_sides_but_one_that_meets_it_does_not(
    line: list[tuple[float, float]], belongs: list[int]
) -> None:
    areas = {1: box(0, 0, 500, 500), 2: box(-500, 0, 0, 500)}
    street = LineString(line)
    assert members(MultiLineString([street]), street.length, areas) == belongs


def street_neighbourhoods(city_file: dict) -> list[list[int]]:
    return [
        [int(code) for code in codes.split(",") if code]
        for codes in city_file["streets"].split(";")
    ]


def test_hacarmel_and_ben_gurion_count_for_the_neighbourhoods_on_both_sides() -> None:
    city_file = json.loads(NEIGHBOURHOODS_OUT.read_text(encoding="utf-8"))
    names = dict(enumerate(city_file["he"], 1))
    streets = city_streets()["streets"]
    belongs = {
        street["code"]: {names[code] for code in codes}
        for street, codes in zip(streets, street_neighbourhoods(city_file), strict=True)
    }
    assert belongs[9] == {"לב תל-אביב", "נוה צדק", "כרם התימנים"}
    assert belongs[204] == {"הצפון הישן - החלק הצפוני", "הצפון הישן - החלק הדרומי"}


def test_a_street_that_is_only_a_number_counts_for_no_neighbourhood() -> None:
    city_file = json.loads(NEIGHBOURHOODS_OUT.read_text(encoding="utf-8"))
    streets = city_streets()["streets"]
    belongs = street_neighbourhoods(city_file)
    assert {street["he"] for street, codes in zip(streets, belongs, strict=True) if not codes} == {
        street["he"] for street in streets if street["he"].isdigit()
    }
    totals = Counter(code for codes in belongs for code in codes)
    assert totals[city_file["en"].index("Neve Ofer") + 1] == 26
    assert totals[city_file["en"].index("Maoz Aviv") + 1] == 5


def test_a_neighbourhood_missing_from_the_names_file_stops_the_build() -> None:
    raw = {"features": [{"attributes": {"ms_shchuna": 1, "shem_shchuna": "אפקה"}}]}
    with pytest.raises(ValueError, match="does not match"):
        neighbourhoods([], raw, [], [])


def test_neighbourhood_codes_with_a_gap_stop_the_build() -> None:
    names = [{"code": "1", "source": "אפקה"}, {"code": "3", "source": "בבלי"}]
    raw = {
        "features": [
            {"attributes": {"ms_shchuna": int(row["code"]), "shem_shchuna": row["source"]}}
            for row in names
        ]
    }
    with pytest.raises(ValueError, match="without a gap"):
        neighbourhoods([], raw, names, [])


def test_the_city_file_puts_every_named_street_in_a_neighbourhood_and_places_each_one() -> None:
    city_file = json.loads(NEIGHBOURHOODS_OUT.read_text(encoding="utf-8"))
    streets = city_streets()["streets"]
    raw = json.loads(NEIGHBOURHOODS.read_text(encoding="utf-8"))
    with NEIGHBOURHOOD_NAMES.open(encoding="utf-8", newline="") as file:
        assert city_file == neighbourhoods(
            streets, raw, list(csv.DictReader(file)), read_landmarks()
        )
    belongs = street_neighbourhoods(city_file)
    assert len(belongs) == len(streets)
    assert {code for codes in belongs for code in codes} == set(range(1, 72))
    areas = {
        feature["attributes"]["ms_shchuna"]: Polygon(feature["geometry"]["rings"][0])
        for feature in raw["features"]
    }
    rings = json.loads(CITY_FILE.read_text(encoding="utf-8"))["features"][0]["geometry"]["rings"]
    city = union_all([Polygon(ring) for ring in rings])
    columns = (city_file[column] for column in ("he", "en", "label"))
    for code, (he, en, place) in enumerate(zip(*columns, strict=True), 1):
        assert re.search("[א-ת]", he)
        assert re.fullmatch("[A-Z][A-Za-z', ()-]+", en)
        label = Point(TO_GRID.transform(*place))
        assert city.contains(label)
        assert areas[code].buffer(-50).contains(label)


def test_a_short_map_name_is_unique_shorter_and_belongs_to_a_neighbourhood() -> None:
    city_file = json.loads(NEIGHBOURHOODS_OUT.read_text(encoding="utf-8"))
    codes = [str(code) for code in range(1, len(city_file["label"]) + 1)]
    short = city_file["map"]
    assert len(short) == 19
    assert set(short) <= set(codes)
    for language, letters in (("he", "[א-ת' –]+"), ("en", "[A-Za-z' –]+")):
        full = dict(zip(codes, city_file[language], strict=True))
        drawn = [short[code][language] if code in short else full[code] for code in codes]
        assert len(set(drawn)) == len(codes)
        for code, name in short.items():
            assert re.fullmatch(letters, name[language])
            assert len(name[language]) <= len(full[code])


def test_the_name_of_the_holon_business_area_hides_the_end_of_the_street_behind_it() -> None:
    city_file = json.loads(NEIGHBOURHOODS_OUT.read_text(encoding="utf-8"))
    label = city_file["label"][50]
    [[line]] = [street["lines"] for street in city_streets()["streets"] if street["code"] == 3948]
    x, y = (a - b for a, b in zip(grid([line[0]])[0], grid([label])[0], strict=True))
    assert 0 < x < 200
    assert abs(y) < 10


def test_a_nudge_moves_one_inner_point_and_a_stale_one_stops_the_build() -> None:
    street = {"code": 7, "lines": [[[34.7, 32.0], [34.8, 32.1], [34.9, 32.2]]]}
    row = {
        "code": "7",
        "he": "יפו",
        "from_lng": "34.8",
        "from_lat": "32.1",
        "to_lng": "34.80001",
        "to_lat": "32.10001",
    }
    nudge([street], [row])
    assert street["lines"] == [[[34.7, 32.0], [34.80001, 32.10001], [34.9, 32.2]]]
    with pytest.raises(ValueError, match="does not match the drawn street"):
        nudge([street], [row])
    crossing = {"code": 8, "lines": [[[34.8, 32.1], [34.8, 32.2]]]}
    nudge([{"code": 7, "lines": [[[34.7, 32.0], [34.8, 32.1], [34.9, 32.2]]]}, crossing], [row])
    assert crossing["lines"] == [[[34.80001, 32.10001], [34.8, 32.2]]]
    end = {**row, "from_lng": "34.7", "from_lat": "32.0"}
    with pytest.raises(ValueError, match="does not match the drawn street"):
        nudge([street], [end])


def meetings(streets: list[dict]) -> set[tuple[int, int]]:
    here = {}
    for street in streets:
        for line in street["lines"]:
            for lng, lat in line:
                here.setdefault((round(lng * 1e5), round(lat * 1e5)), set()).add(street["code"])
    return {pair for codes in here.values() for pair in itertools.combinations(sorted(codes), 2)}


def test_the_nudges_keep_which_streets_meet_and_hardly_move_the_drawn_lines() -> None:
    after, before = city_streets()["streets"], city_streets()["streets"]
    with LABEL_NUDGES.open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file))
    assert rows
    back = {"from_lng": "to_lng", "from_lat": "to_lat", "to_lng": "from_lng", "to_lat": "from_lat"}
    nudge(before, [{**row, **{key: row[other] for key, other in back.items()}} for row in rows])
    moved = set()
    for old, new in zip(before, after, strict=True):
        for was, now in zip(old["lines"], new["lines"], strict=True):
            if was == now:
                continue
            moved.add(new["code"])
            drawn = [
                LineString([TO_GRID.transform(*point) for point in line]) for line in (was, now)
            ]
            assert drawn[0].hausdorff_distance(drawn[1]) < NUDGE_METRES, new["he"]
    assert moved == {int(row["code"]) for row in rows} | {41, 635}
    assert meetings(after) == meetings(before)


def test_no_drawn_line_has_the_same_point_twice_in_a_row() -> None:
    line = [(EAST, NORTH), (EAST + 50, NORTH), (EAST + 50.001, NORTH), (EAST + 100, NORTH)]
    first, second, _, last = [to_wgs84([point], set())[0] for point in line]
    assert to_wgs84(line, set()) == [first, second, last]
    lines = [line for street in city_streets()["streets"] for line in street["lines"]]
    assert min(map(len, lines)) >= 2
    assert [a for line in lines for a, b in itertools.pairwise(line) if a == b] == []


def test_the_name_of_vakhtangov_is_not_anchored_almost_on_a_point_of_the_street() -> None:
    streets = unpack(json.loads(OUT.read_text(encoding="utf-8")))["streets"]
    [[line]] = [street["lines"] for street in streets if street["he"] == "וכטנגוב"]
    units = 2**14 * 8192
    drawn = [
        Point(
            units * (lng + 180) / 360,
            units * (0.5 - math.asinh(math.tan(math.radians(lat))) / math.tau),
        )
        for lng, lat in line
    ]
    middle = LineString(drawn).interpolate(0.5, normalized=True)
    assert min(middle.distance(point) for point in drawn) > 4
