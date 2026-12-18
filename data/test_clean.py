import math
from pathlib import Path

import pytest
from pyproj import Transformer
from shapely import LineString, Point, Polygon, box

from clean import SCORING, clean, fit_circle, read_overrides

NO_RULES = {
    "one_road": {},
    "unscored_types": [],
    "unscored_codes": [],
    "scored_codes": [],
    "not_drawn_codes": [],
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
    assert [len(line) for line in bialik["lines"]] == [3]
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


def test_a_gentle_curve_is_smoothed_through_its_surveyed_points() -> None:
    curve = [(100 * math.sin(i / 10), 100 - 100 * math.cos(i / 10)) for i in range(20)]
    [line] = run(segment(1, "אלנבי", curve))["streets"][0]["lines"]
    simplified = LineString(curve).simplify(2)
    assert len(line) > len(simplified.coords)
    drawn = LineString(grid(line))
    assert max(drawn.distance(Point(point)) for point in curve) < max(
        simplified.distance(Point(point)) for point in curve
    )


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
    ring = [*polygon(10, 8)[:-1], (10, 0.3)]
    [line] = run(segment(2411, "2411", ring, kind="כיכר"))["streets"][0]["lines"]
    assert len(line) == len(ring)
    for point, corner in zip(grid(line), ring, strict=True):
        assert math.dist(point, corner) < 1


def test_a_street_along_the_edge_that_goes_12_m_out_for_60_m_and_back_is_kept_whole() -> None:
    bulge = [(800, -200), (1005, -200), (1005, -30), (1012, -30), (1012, 30), (1005, 30)]
    bulge += [(1005, 200)]
    street = run(segment(1, "אלנבי", bulge), city=SMALL_CITY)["streets"][0]
    assert street["km"] == round(LineString(bulge).length / 1000, 3)
    [line] = street["lines"]
    assert max(x for x, _ in grid(line)) > 1011


def test_a_street_along_the_edge_that_goes_12_m_out_and_stays_out_is_cut() -> None:
    leaving = [(800, -200), (1005, -200), (1005, -30), (1012, -30), (1012, 200)]
    street = run(segment(1, "אלנבי", leaving), city=SMALL_CITY)["streets"][0]
    assert street["km"] == round(LineString(leaving[:3]).length / 1000 + 0.005, 3)
    [line] = street["lines"]
    assert max(x for x, _ in grid(line)) < 1010.5
