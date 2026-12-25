import hashlib
import json
import math
import re
from pathlib import Path

import pytest
from pyproj import Transformer
from shapely import LineString, Point, Polygon, box, union_all

from clean import (
    ARC_THIN_METRES,
    CHAIKIN_METRES,
    OUT,
    OVERRIDES,
    RAW,
    SCORING,
    THIN_METRES,
    TO_WGS84,
    clean,
    fit_circle,
    read_overrides,
    simplified,
)
from clean import CITY as CITY_FILE

NO_RULES = {
    "one_road": {},
    "unscored_types": [],
    "unscored_codes": [],
    "scored_codes": [],
    "not_drawn_codes": [],
    "kept_gaps": [],
    "groups": {},
}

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
    assert "unscored" not in ayalon
    assert allenby["km"] == 0.1
    assert result["streetCount"] == 2
    assert result["totalKm"] == 1.15


def test_bridges_and_access_roads_are_kept_but_not_scored() -> None:
    result = run(
        segment(1, "לוינסקי", [(0, 0), (0, 100)]),
        segment(9004, "לוינסקי", [(0, 100), (0, 300)], kind="גשר"),
        segment(5229, "כניסה דרומית לחניון אביב", [(50, 0), (50, 300)], kind="כביש ש"),
        scoring=SCORING,
    )
    street, access, bridge = result["streets"]
    assert "unscored" not in street
    assert bridge["unscored"] is True
    assert access["unscored"] is True
    assert [bridge["km"], access["km"]] == [0.2, 0.3]
    assert len(bridge["lines"]) == 1
    assert result["streetCount"] == 1
    assert result["totalKm"] == 0.1


def test_street_codes_can_be_excepted_from_the_rule_by_type_either_way() -> None:
    scoring = {
        "one_road": {},
        "unscored_types": ["גשר"],
        "unscored_codes": [3],
        "scored_codes": [2],
        "not_drawn_codes": [],
        "kept_gaps": [],
        "groups": {},
    }
    result = run(
        segment(1, "בר יהודה", [(-50, 50), (50, 50)], kind="גשר"),
        segment(2, "מודעי יצחק", [(0, 0), (0, 200)], kind="גשר"),
        segment(3, "יעוד ודרך", [(0, 0), (0, 400)]),
        segment(4, "אלנבי", [(0, 0), (0, 800)]),
        scoring=scoring,
    )
    assert [street.get("unscored", False) for street in result["streets"]] == [
        True,
        False,
        True,
        False,
    ]
    assert result["streetCount"] == 2
    assert result["totalKm"] == 1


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


def test_a_bridge_alongside_a_street_is_not_drawn_while_one_crossing_a_street_is() -> None:
    result = run(
        segment(1, "אבן גבירול", [(0, 0), (0, 300)]),
        segment(9018, "אבן גבירול", [(4, 50), (4, 250)], kind="גשר"),
        segment(9019, "ההגנה", [(-100, 150), (100, 150)], kind="גשר"),
        segment(9020, "לבון", [(-3, 0), (-3, 100), (100, 200)], kind="גשר"),
        scoring={**NO_RULES, "unscored_types": ["גשר"]},
    )
    assert [street["code"] for street in result["streets"]] == [1, 9019, 9020]
    assert result["streetCount"] == 1
    assert result["totalKm"] == 0.3


def test_a_footbridge_under_40_m_touching_nothing_is_not_drawn() -> None:
    result = run(
        segment(1, "דיזנגוף", [(0, 0), (0, 300)]),
        segment(9046, "9046", [(-15, 100), (15, 100)], kind="גשר"),
        segment(9047, "9047", [(0, 200), (30, 200)], kind="גשר"),
        segment(9048, "9048", [(-25, 250), (25, 250)], kind="גשר"),
        scoring={**NO_RULES, "unscored_types": ["גשר"]},
    )
    assert [street["code"] for street in result["streets"]] == [1, 9047, 9048]


def test_a_bridge_with_its_own_name_is_held_and_a_scored_bridge_stays_with_km_unchanged() -> None:
    result = run(
        segment(1, "אבן גבירול", [(0, 0), (0, 300)]),
        segment(9018, "בר יהודה", [(4, 50), (4, 250)], kind="גשר"),
        segment(9067, "מודעי יצחק", [(-4, 50), (-4, 250)], kind="גשר"),
        scoring={**NO_RULES, "unscored_types": ["גשר"], "scored_codes": [9067]},
    )
    assert [street["code"] for street in result["streets"]] == [1, 9018, 9067]
    assert [len(street["lines"]) for street in result["streets"]] == [1, 1, 1]
    assert result["streetCount"] == 2
    assert result["totalKm"] == 0.5


def test_a_bridge_answered_by_a_remaining_street_or_named_by_digits_goes_and_others_stay() -> None:
    result = run(
        segment(1, "אבן גבירול", [(0, 0), (0, 300)]),
        segment(2, "לוינסקי", [(200, 0), (200, 300)]),
        segment(3, "לבון פנחס", [(400, 0), (400, 300)]),
        segment(9004, "לוינסקי", [(4, 20), (4, 100)], kind="גשר"),
        segment(9005, "גבירול אבן", [(-4, 200), (-4, 280)], kind="גשר"),
        segment(9030, "לבון", [(-4, 100), (-4, 190)], kind="גשר"),
        segment(9015, "9015", [(-4, 20), (-4, 90)], kind="גשר"),
        segment(9020, "בן אליעזר", [(4, 150), (4, 250)], kind="גשר"),
        segment(9074, "שבע טחנות", [(-15, 290), (15, 290)], kind="גשר"),
        scoring={**NO_RULES, "unscored_types": ["גשר"]},
    )
    assert [street["code"] for street in result["streets"]] == [1, 2, 3, 9020, 9074]
    assert result["totalKm"] == 0.9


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
    figures = [[street["code"], street["km"]] for street in street_file["streets"]]
    figures += [street_file["totalKm"], street_file["streetCount"]]
    digest = hashlib.sha256(json.dumps(figures, separators=(",", ":")).encode()).hexdigest()
    assert digest == "1d95ae13aa72057c10574670a00ef9d939b7a599b3ed0f591cd8eab484fe7e45"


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


def lanes(treatment: str) -> dict:
    return {
        **NO_RULES,
        "groups": {
            "letter_lanes": {**SCORING["groups"]["letter_lanes"], "treatment": treatment},
        },
    }


KFAR_SHALEM = (
    segment(1, "אנקאווא", [(0, 0), (0, 300)]),
    segment(4087, "ח'", [(0, 100), (60, 100)]),
    segment(4095, "ט״ז", [(0, 200), (80, 200)]),
)


def test_groups_select_letter_lanes_and_numbered_paths_by_name_and_type() -> None:
    groups = SCORING["groups"]
    names = ["ח'", 'ט"ז', 'י"א', 'נ"ו', "כ'", 'רש"י', 'חב"ד', 'ח"ן', 'נ"ס', "הס", "אב", "355"]
    assert [n for n in names if re.fullmatch(groups["letter_lanes"]["name"], n)] == names[:5]
    assert [n for n in names if re.fullmatch(groups["single_letter_lanes"]["name"], n)] == [
        "ח'",
        "כ'",
    ]
    assert re.fullmatch(groups["numbered_paths"]["name"], "8126")
    assert groups["numbered_paths"]["types"] == ["שביל"]
    assert not re.fullmatch(groups["numbered_paths"]["name"], "8126 א")
    assert [group["treatment"] for group in groups.values()] == [
        "faint",
        "faint",
        "normal",
        "normal",
    ]


def test_a_group_treated_as_normal_is_drawn_and_scored_as_without_the_table() -> None:
    assert run(*KFAR_SHALEM, scoring=lanes("normal")) == run(*KFAR_SHALEM)


def test_a_group_treated_as_faint_is_drawn_but_unscored() -> None:
    result = run(*KFAR_SHALEM, scoring=lanes("faint"))
    street, het, tet_zayin = result["streets"]
    assert "unscored" not in street
    assert "faint" not in street
    assert (het["unscored"], het["faint"]) == (True, True)
    assert (tet_zayin["unscored"], tet_zayin["faint"]) == (True, True)
    assert [len(street["lines"]) for street in result["streets"]] == [1, 1, 1]
    assert result["streetCount"] == 1
    assert result["totalKm"] == 0.3


def test_a_group_treated_as_not_drawn_leaves_the_file_so_no_guess_can_name_it() -> None:
    result = run(*KFAR_SHALEM, scoring=lanes("not_drawn"))
    assert [street["code"] for street in result["streets"]] == [1]
    assert not {"ח'", 'ט"ז'} & {street["he"] for street in result["streets"]}
    assert result["streetCount"] == 1
    assert result["totalKm"] == 0.3


def test_the_kkl_sliver_bridge_is_not_drawn_while_kkl_boulevard_still_answers_its_name() -> None:
    result = run(
        segment(1257, "קרן קיימת לישראל", [(0, 0), (300, 0)], kind="שדרות"),
        segment(9006, "קק'ל-נתיבי-אילון", [(20, 8), (160, 9)], kind="גשר"),
        scoring=SCORING,
    )
    assert [street["code"] for street in result["streets"]] == [1257]
    assert result["streetCount"] == 1


def test_every_street_end_at_a_drawn_circle_lies_on_the_circle() -> None:
    lines = [
        [GRID.transform(*point) for point in line]
        for street in json.loads(OUT.read_text(encoding="utf-8"))["streets"]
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
    streets = json.loads(OUT.read_text(encoding="utf-8"))["streets"]
    at = {}
    for street in streets:
        for point in {tuple(point) for line in street["lines"] for point in line}:
            at.setdefault(point, set()).add(street["code"])
    touching = {street["code"]: set() for street in streets}
    for codes in at.values():
        for code in codes:
            touching[code] |= codes - {code}
    assert sum(map(len, touching.values())) == 2 * 5639
    assert 2237 not in touching[2226]
    reached = {187}
    queue = [187]
    for code in queue:
        queue += touching[code] - reached
        reached |= touching[code]
    scored = {street["code"] for street in streets if "unscored" not in street}
    assert scored - reached == {2054, 2169, 2405, 3863}
