import hashlib
import json
import math
from pathlib import Path

import pytest
from pyproj import Transformer
from shapely import LineString, Point

from clean import (
    CHAIKIN_METRES,
    OVERRIDES,
    RAW,
    SCORING,
    THIN_METRES,
    TO_WGS84,
    clean,
    fit_circle,
    read_overrides,
)

NO_RULES = {"one_road": {}, "unscored_types": [], "unscored_codes": [], "scored_codes": []}

EAST = 180000
NORTH = 665000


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
    *segments: dict, overrides: dict[int, list[str]] | None = None, scoring: dict = NO_RULES
) -> dict:
    raw = {"spatialReference": {"wkid": 2039}, "features": list(segments)}
    return clean(raw, overrides or {}, scoring)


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
        segment(1, "אלנבי", [(0, 101), (0, 200)]),
    )
    assert len(result["streets"][0]["lines"]) == 2
    assert result["streets"][0]["km"] == 0.199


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
    }
    result = run(
        segment(1, "בר יהודה", [(0, 0), (0, 100)], kind="גשר"),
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


def test_a_bend_is_cut_into_a_curve_within_3_m_of_the_survey() -> None:
    bend = [(0, 0), (100, 0), (100 + 100 * math.cos(1.2), 100 * math.sin(1.2))]
    street = run(segment(1, "אלנבי", bend))["streets"][0]
    assert street["km"] == round(LineString(bend).length / 1000, 3)
    [line] = street["lines"]
    drawn = grid(line)
    assert len(drawn) > len(bend)
    for end, surveyed in ((line[0], bend[0]), (line[-1], bend[2])):
        lon, lat = TO_WGS84.transform(EAST + surveyed[0], NORTH + surveyed[1])
        assert end == [round(lon, 5), round(lat, 5)]
    assert 2 < LineString(drawn).distance(Point(bend[1])) < 3.2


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
    square = [(0, 0), (20, 0), (30, 15), (20, 30), (0, 30), (-10, 15), (0, 0)]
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
    street_file = clean(
        json.loads(RAW.read_text(encoding="utf-8")), read_overrides(OVERRIDES), SCORING
    )
    figures = [[street["code"], street["km"]] for street in street_file["streets"]]
    figures += [street_file["totalKm"], street_file["streetCount"]]
    digest = hashlib.sha256(json.dumps(figures, separators=(",", ":")).encode()).hexdigest()
    assert digest == "24944f84a2d59f44534d56071589481747f26565ec2f85d7a773dadd40627de0"
