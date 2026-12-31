import json
import re
from pathlib import Path

import numpy as np
import pytest
from shapely import (
    LineString,
    MultiLineString,
    MultiPolygon,
    Point,
    Polygon,
    box,
    get_parts,
    union_all,
)

from clean import (
    MARK_MOVED_METRES,
    RETURN_METRES,
    TOLERANCE_METRES,
    centre,
    clean_name,
    landmark_records,
    unpack,
)
from packing import UNITS, unpack_lines, unpack_numbers
from places import (
    BEACH_DEPTH_METRES,
    COAST_METRES,
    DATA,
    DRAIN_METRES,
    ISLAND_SQUARE_METRES,
    LAWN_METRES,
    PARK_SQUARE_METRES,
    SIMPLIFY_METRES,
    STATIC,
    TO_GRID,
    TO_WGS84,
    TREE_STEP,
    area,
    area_shapes,
    build,
    circles,
    cut_line,
    cut_parks,
    encode,
    landmarks,
    pack_areas,
    parks,
    places,
    rows,
    shore,
    street_lines,
    trees,
    unpack_places,
    without_drains,
    without_slivers,
)

EAST = 180000
NORTH = 665000
COMMON_NOUNS = [["מגדל"], ["שוק"], ["שלום"]]
OUTSIDE_METRES = RETURN_METRES + SIMPLIFY_METRES + TOLERANCE_METRES


def shell(x0: float, y0: float, x1: float, y1: float) -> list:
    return [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]]


def island(x0: float, y0: float, x1: float, y1: float) -> list:
    return shell(x0, y0, x1, y1)[::-1]


def water(name: str, *rings: list) -> dict:
    return {"attributes": {"teur": name}, "geometry": {"rings": list(rings)}}


def street(code: int, he: str, path: list, **extra: bool) -> dict:
    lines = [[list(TO_WGS84.transform(EAST + x, NORTH + y)) for x, y in path]]
    return {"code": code, "he": he, "en": [], "lines": lines, **extra}


def to_grid(feature: dict) -> list[Polygon]:
    geometry = feature["geometry"]
    polygons = (
        [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    )
    return [
        Polygon(
            [TO_GRID.transform(*point) for point in rings[0]],
            [[TO_GRID.transform(*point) for point in ring] for ring in rings[1:]],
        )
        for rings in polygons
    ]


SEA_RINGS = [
    [
        [EAST - 9000, NORTH - 9000],
        [EAST - 9000, NORTH + 9000],
        [EAST, NORTH + 9000],
        [EAST, NORTH + 1200],
        [EAST + 20, NORTH + 1000],
        [EAST, NORTH + 800],
        [EAST + 3, NORTH],
        [EAST, NORTH - 800],
        [EAST, NORTH - 9000],
        [EAST - 9000, NORTH - 9000],
    ],
    island(EAST - 1000, NORTH, EAST - 960, NORTH + 50),
    island(EAST - 1000, NORTH + 500, EAST - 940, NORTH + 560),
]
WATER_RAW = {
    "features": [
        water("הים התיכון", *SEA_RINGS),
        water("הירקון", shell(EAST + 500, NORTH, EAST + 600, NORTH + 400)),
        water("הירקון ואילון", shell(EAST + 700, NORTH, EAST + 800, NORTH + 400)),
        water("האגם", shell(EAST + 900, NORTH, EAST + 950, NORTH + 50)),
        water("בריכה", shell(EAST + 1000, NORTH, EAST + 1100, NORTH + 100)),
    ]
}
STREETS = [street(1, "אלנבי", [(-500, 0), (500, 100)])]
BOUNDARY = area(
    [
        [
            [EAST - 200, NORTH - 500],
            [EAST - 200, NORTH + 500],
            [EAST - 1100, NORTH + 500],
            [EAST - 1100, NORTH + 520],
            [EAST - 200, NORTH + 520],
            [EAST - 200, NORTH + 1500],
            [EAST + 1500, NORTH + 1500],
            [EAST + 1500, NORTH - 500],
            [EAST - 200, NORTH - 500],
        ]
    ]
)


def test_sea_water_and_city_are_three_features_with_only_a_kind() -> None:
    place_file, _ = places(WATER_RAW, BOUNDARY, STREETS, Polygon(), Polygon())
    assert [feature["properties"] for feature in place_file["features"]] == [
        {"kind": "sea"},
        {"kind": "water"},
        {"kind": "city"},
    ]
    assert len(to_grid(place_file["features"][1])) == 3


def test_sea_is_clipped_to_the_streets_plus_two_kilometres() -> None:
    place_file, _ = places(WATER_RAW, BOUNDARY, STREETS, Polygon(), Polygon())
    [sea] = to_grid(place_file["features"][0])
    west, south, _, north = sea.bounds
    assert west == pytest.approx(EAST - 2500, abs=2)
    assert south == pytest.approx(NORTH - 2000, abs=2)
    assert north == pytest.approx(NORTH + 2100, abs=2)


def test_islands_under_three_thousand_square_metres_are_dropped() -> None:
    place_file, _ = places(WATER_RAW, BOUNDARY, STREETS, Polygon(), Polygon())
    [sea] = to_grid(place_file["features"][0])
    assert [round(Polygon(hole).area, -2) for hole in sea.interiors] == [3600]


def test_the_coast_is_simplified_to_eight_metres() -> None:
    _, shapes = places(WATER_RAW, BOUNDARY, STREETS, Polygon(), Polygon())
    east_edge = {
        (round(x - EAST), round(y - NORTH))
        for x, y in shapes["sea"].exterior.coords
        if x > EAST - 100
    }
    assert east_edge == {(0, -2000), (0, 800), (0, 1200), (0, 2100), (20, 1000)}


def test_the_city_stops_at_the_coast_and_drops_the_sliver_left_on_an_island() -> None:
    place_file, _ = places(WATER_RAW, BOUNDARY, STREETS, Polygon(), Polygon())
    [city] = to_grid(place_file["features"][2])
    west, south, east, north = city.bounds
    assert west == pytest.approx(EAST, abs=2)
    assert (south, east, north) == pytest.approx((NORTH - 500, EAST + 1500, NORTH + 1500), abs=2)
    assert not city.interiors


def test_the_city_and_the_sea_meet_without_overlapping() -> None:
    place_file, _ = places(WATER_RAW, BOUNDARY, STREETS, Polygon(), Polygon())
    [sea], [city] = to_grid(place_file["features"][0]), to_grid(place_file["features"][2])
    assert city.intersection(sea).area < 1
    assert city.distance(sea) == 0


def test_coordinates_are_rounded_to_five_decimals() -> None:
    place_file, _ = places(WATER_RAW, BOUNDARY, STREETS, Polygon(), Polygon())
    text = json.dumps(place_file)
    assert not re.search(r"\.\d{6}", text)


COAST = box(-1000, -1000, 0, 1000)
NOTHING = Polygon()


def test_a_two_metre_pier_is_removed_from_the_coast() -> None:
    sea = COAST.difference(box(-60, -1, 0, 1)).simplify(8)
    assert without_slivers(sea, COAST_METRES, NOTHING, NOTHING).equals(COAST)


@pytest.mark.parametrize("width", [20, 12.5])
def test_a_jetty_at_least_twelve_metres_wide_is_kept(width: float) -> None:
    sea = COAST.difference(box(-80, -width / 2, 0, width / 2)).simplify(8)
    after = without_slivers(sea, COAST_METRES, NOTHING, NOTHING)
    assert after.symmetric_difference(sea).area < 1


def test_an_eleven_and_a_half_metre_jetty_is_removed() -> None:
    sea = COAST.difference(box(-80, -5.75, 0, 5.75)).simplify(8)
    assert without_slivers(sea, COAST_METRES, NOTHING, NOTHING).equals(COAST)


def test_a_square_corner_is_not_rounded_off() -> None:
    bay = COAST.difference(box(-200, -200, 0, 0))
    kept = without_slivers(bay, COAST_METRES, NOTHING, NOTHING)
    assert kept.symmetric_difference(bay).area < 1
    assert (-200, -200) in kept.exterior.coords


def test_a_keep_list_entry_protects_a_sliver(tmp_path: Path) -> None:
    lon, lat = TO_WGS84.transform(EAST - 30, NORTH)
    kept = tmp_path / "kept.csv"
    kept.write_text(f"lat,lon,metres\n{lat},{lon},10\n", encoding="utf-8")
    keep = circles(kept)
    assert keep.contains(Point(EAST - 30, NORTH))
    sea = box(EAST - 1000, NORTH - 1000, EAST, NORTH + 1000)
    pier = sea.difference(box(EAST - 60, NORTH - 1, EAST, NORTH + 1)).simplify(8)
    assert without_slivers(pier, COAST_METRES, keep, NOTHING).symmetric_difference(pier).area < 1


def test_a_remove_list_entry_takes_a_wide_wedge_off_in_a_straight_line() -> None:
    wedge = [(0, 0), (0, 1000), (450, 1000), (500, 1100), (480, 1000), (1000, 1000), (1000, 0)]
    after = without_slivers(Polygon(wedge), 15, NOTHING, Point(500, 1100).buffer(20))
    assert after.equals(box(0, 0, 1000, 1000))


def test_a_dead_end_drain_is_cut_off_the_river_and_a_narrow_link_is_kept() -> None:
    link = box(200, 20, 300, 26)
    river = union_all([box(0, 0, 200, 40), link, box(300, 0, 500, 40)])
    after = without_drains(river.union(box(97, 40, 103, 60)), DRAIN_METRES)
    assert after.symmetric_difference(river).area < 10
    assert after.bounds == (0, 0, 500, pytest.approx(40, abs=2))


CITY = Polygon(shell(EAST - 3000, NORTH - 3000, EAST + 3000, NORTH + 3000))
SEA = Polygon(shell(EAST - 3000, NORTH - 3000, EAST - 2000, NORTH + 3000))


def row(east: float, north: float, gate: str = "", respectful: str = "false") -> dict:
    lon, lat = TO_WGS84.transform(EAST + east, NORTH + north)
    return {
        "id": "spot",
        "he": "נקודה",
        "en": "Spot",
        "lat": lat,
        "lon": lon,
        "source": "597:1",
        "respectful": respectful,
        "gate": gate,
        "neighbourhood": "",
    }


def garden(kind: str, *rings: list) -> dict:
    return {"attributes": {"shem_gan_tazuga": kind.ljust(20)}, "geometry": {"rings": list(rings)}}


def test_parks_join_over_paths_and_leave_out_small_lawns_strips_and_water() -> None:
    raw = {
        "features": [
            garden("גן", shell(EAST, NORTH, EAST + 100, NORTH + 100)),
            garden("חורשה", shell(EAST + 105, NORTH, EAST + 200, NORTH + 100)),
            garden("גינה", shell(EAST + 500, NORTH, EAST + 560, NORTH + 60)),
            garden("פס ירק", shell(EAST + 1000, NORTH, EAST + 1200, NORTH + 100)),
            {"attributes": {"shem_gan_tazuga": "גן"}},
        ]
    }
    river = box(EAST, NORTH + 80, EAST + 200, NORTH + 120)
    [park] = parks(raw, SEA, river, CITY).geoms
    assert park.symmetric_difference(box(EAST, NORTH, EAST + 200, NORTH + 80)).area < 500


def test_the_shore_is_cut_into_touching_places_and_keeps_off_large_lawns() -> None:
    sea, land = box(EAST - 900, NORTH, EAST, NORTH + 900), box(EAST, NORTH, EAST + 900, NORTH + 900)
    lawn = box(EAST, NORTH + 100, EAST + 80, NORTH + 200)
    record = {"geometry": {"rings": [shell(EAST + 20, NORTH + 200, EAST + 150, NORTH + 400)]}}
    roads = [
        street(1, "טיילת", [(90, 0), (90, 900)]),
        street(2, "ללא מוצא", [(90, 300), (70, 300)]),
    ]
    shapes = {"sea": sea, "water": Polygon(), "city": land, "park": lawn}
    names = {
        9: {"kind": "beach", "he": "נורדאו", "en": "Nordau", "other": ""},
        14: {"kind": "shore", "he": "נמל", "en": "Port", "other": "מעגן|רציף"},
    }
    line = f"{EAST - 50} {NORTH + 500}|{EAST + 200} {NORTH + 500}"
    cuts = [{"south": "9", "north": "14", "line": line}]
    [beach, port], joints = shore({"features": [record]}, names, cuts, roads, shapes)
    assert beach["properties"] == {"kind": "beach", "code": 9, "he": "נורדאו", "en": "Nordau"}
    assert port["properties"] == {
        "kind": "shore",
        "code": 14,
        "he": "נמל",
        "en": "Port",
        "other": ["מעגן", "רציף"],
    }
    [sand], [quay] = to_grid(beach), to_grid(port)
    assert sand.bounds == pytest.approx((EAST, NORTH, EAST + 84, NORTH + 500), abs=1.5)
    assert quay.bounds == pytest.approx((EAST, NORTH + 500, EAST + 40, NORTH + 900), abs=1.5)
    assert sand.intersection(lawn.buffer(-1)).bounds[2] == pytest.approx(
        EAST + LAWN_METRES, abs=1.5
    )
    [[west, east]] = joints
    assert TO_GRID.transform(*west) == pytest.approx((EAST, NORTH + 500), abs=1.5)
    assert TO_GRID.transform(*east) == pytest.approx((EAST + 60, NORTH + 500), abs=1.5)


NEAR_STREETS = [
    street(10, "קרוב", [(250, -100), (250, 100)]),
    street(11, "רחוק", [(350, -100), (350, 100)]),
    street(12, "גשר", [(-100, 100), (100, 100)]),
    street(13, "המדינה", [(2000, 0), (2100, 0)]),
    street(14, "המדינה", [(2000, 50), (2100, 50)]),
]


def test_near_lists_every_street_within_300_metres() -> None:
    [spot] = landmarks([row(0, 0)], NEAR_STREETS, CITY, SEA)
    assert spot["near"] == [10, 12]


def test_a_gate_names_streets_and_holds_every_code_with_those_names() -> None:
    [spot] = landmarks([row(0, 0, "המדינה|רחוק", "true")], NEAR_STREETS, CITY, SEA)
    assert spot["labelGate"] == [11, 13, 14]
    assert spot["respectful"] is True
    assert [spot["lon"], spot["lat"]] == [round(spot["lon"], 5), round(spot["lat"], 5)]


def test_a_gate_naming_no_street_is_refused() -> None:
    with pytest.raises(ValueError, match="אין"):
        landmarks([row(0, 0, "אין")], NEAR_STREETS, CITY, SEA)


@pytest.mark.parametrize(("east", "north"), [(4000, 0), (-2500, 0)])
def test_a_landmark_outside_the_city_or_in_the_sea_is_refused(east: int, north: int) -> None:
    with pytest.raises(ValueError, match="spot"):
        landmarks([row(east, north)], NEAR_STREETS, CITY, SEA)


def test_esri_rings_become_a_polygon_with_its_large_islands() -> None:
    shape = area(SEA_RINGS)
    assert len(shape.interiors) == 1


def words(text: str) -> list[str]:
    found = re.findall(r"[\w'\"]+", clean_name(text).lower())
    found = [re.sub(r"(.)\1", r"\1", word) for word in found]
    return [word[1:] if word.startswith("ה") and len(word) > 2 else word for word in found]


def contains(outer: list[str], inner: list[str]) -> bool:
    size = len(inner)
    return any(outer[i : i + size] == inner for i in range(len(outer) - size + 1))


def reveals(label: str, name: str) -> bool:
    a, b = words(label), words(name)
    return bool(a and b) and b not in COMMON_NOUNS and (contains(a, b) or contains(b, a))


def committed_places() -> dict:
    return unpack_places(committed("places.json"))


def committed(name: str) -> dict | list:
    return json.loads((STATIC / name).read_text(encoding="utf-8"))


def test_no_label_shows_a_street_name_before_its_gate_opens() -> None:
    streets = unpack(committed("streets.json"))["streets"]
    for landmark in committed("landmarks.json"):
        shown = {
            street["code"]
            for street in streets
            if reveals(landmark["he"], street["he"])
            or any(reveals(landmark["en"], en) for en in street["en"])
        }
        assert shown <= set(landmark["labelGate"]), landmark["id"]


def test_gated_labels_wait_for_the_streets_they_name() -> None:
    names = {
        street["code"]: street["he"] for street in unpack(committed("streets.json"))["streets"]
    }
    gates = {
        landmark["id"]: sorted(names[code] for code in landmark["labelGate"])
        for landmark in committed("landmarks.json")
        if landmark["labelGate"]
    }
    assert gates == {
        "hatikva-market": ["התקוה"],
        "kikar-hamedina": ["המדינה"],
        "atarim-square": ["נמיר- אתרים"],
    }


def test_a_landmark_named_like_a_neighbourhood_points_at_it() -> None:
    city_file = committed("neighbourhoods.json")
    names = [city_file[column] for column in ("codes", "he", "en")]
    pairs = {}
    for landmark in committed("landmarks.json"):
        for code, he, en in zip(*names, strict=True):
            drawn = city_file["map"].get(str(code), {"he": he, "en": en})
            if landmark["he"] in (he, drawn["he"]) or landmark["en"] in (en, drawn["en"]):
                assert landmark.get("area") == code
        if "area" in landmark:
            pairs[landmark["id"]] = landmark["area"]
    assert pairs == {"kikar-hamedina": 34, "tel-aviv-university": 11}


def mark_and_lines(landmark_id: str, street: int) -> tuple[Point, MultiLineString]:
    [mark] = [row for row in committed("landmarks.json") if row["id"] == landmark_id]
    [lines] = [
        street_lines(row)
        for row in unpack(committed("streets.json"))["streets"]
        if row["code"] == street
    ]
    return Point(TO_GRID.transform(mark["lon"], mark["lat"])), lines


@pytest.mark.parametrize(
    ("landmark_id", "area_code", "street"),
    [("tel-aviv-university", 11, 2050), ("kikar-hamedina", 34, 567)],
)
def test_a_neighbourhood_name_clears_its_mark_and_the_street_beside_it(
    landmark_id: str, area_code: int, street: int
) -> None:
    mark, lines = mark_and_lines(landmark_id, street)
    city_file = committed("neighbourhoods.json")
    x, y = TO_GRID.transform(*city_file["label"][city_file["codes"].index(area_code)])
    name = box(x - 165, y - 37, x + 165, y + 37)
    assert name.distance(mark) > 44
    assert name.distance(lines) > 3


@pytest.mark.parametrize(
    ("landmark_id", "street", "metres"), [("atarim-square", 2210, 24), ("luna-park", 2051, 52)]
)
def test_a_moved_mark_stands_clear_of_the_street_beside_it(
    landmark_id: str, street: int, metres: int
) -> None:
    mark, lines = mark_and_lines(landmark_id, street)
    assert mark.distance(lines) > metres


def test_every_landmark_stands_on_the_municipal_record_it_cites() -> None:
    records = landmark_records()
    written = {
        row["id"]: [
            clean_name(records[source]["attributes"][key])
            for source in row["source"].split("+")
            for key in ("shem", "shem_pesel", "shem_mivne", "shem_shchuna")
            if key in records[source].get("attributes", {})
        ]
        for row in rows(DATA / "landmarks.csv")
    }
    assert written == {
        "central-bus-station": ["תחנה מרכזית חדשה"],
        "jaffa-clock-tower": ["מגדל השעון - יפו"],
        "hanging-orange-tree": ["עץ התפוז התלוי"],
        "shalom-tower": ["מגדל שלום"],
        "azrieli-towers": ["מרכז עזריאלי-מגדלי השלום"],
        "luna-park": ["לונה פארק"],
        "hatikva-market": ["שוק התקווה"],
        "bloomfield": ["אצטדיון בלומפילד"],
        "kikar-hamedina": ["כיכר המדינה"],
        "atarim-square": ["כיכר אתרים"],
        "tel-aviv-university": ['אוניברסיטת ת"א'],
        "ben-gurion-headstand": [],
        "hostages-square": ["מוזיאון תל אביב-יפו", "ספריית בית אריאלה", "בית משפו השלום"],
    }
    drawn = committed("landmarks.json")
    for landmark, row in zip(drawn, rows(DATA / "landmarks.csv"), strict=True):
        spot = Point(TO_GRID.transform(landmark["lon"], landmark["lat"]))
        shapes = [records[source]["geometry"] for source in row["source"].split("+")]
        moved = Point(MARK_MOVED_METRES.get(row["id"], (0, 0)))
        assert moved.distance(Point(0, 0)) < 31
        x, y = centre(*shapes)
        assert spot.distance(Point(x + moved.x, y + moved.y)) < 1, row["id"]


def test_the_headstand_stands_on_the_joint_of_the_two_beaches_it_cites() -> None:
    cuts = rows(DATA / "shore_cuts.csv")
    index = [(cut["south"], cut["north"]) for cut in cuts].index(("2", "10"))
    joint = LineString([TO_GRID.transform(*spot) for spot in committed_places()["joints"][index]])
    [headstand] = [
        landmark
        for landmark in committed("landmarks.json")
        if landmark["id"] == "ben-gurion-headstand"
    ]
    assert Point(TO_GRID.transform(headstand["lon"], headstand["lat"])).distance(joint) < 1
    shores = {row["code"]: row["en"] for row in rows(DATA / "shore.csv")}
    assert (shores["2"], shores["10"]) == ("Bograshov", "Frishman")


def test_no_landmark_comes_from_openstreetmap_and_no_source_reaches_the_page() -> None:
    written = (DATA / "landmarks.csv").read_text(encoding="utf-8").lower()
    assert "openstreetmap" not in written
    assert "osm" not in written
    assert all("source" not in landmark for landmark in committed("landmarks.json"))


def test_a_polygon_is_marked_at_the_centre_of_its_widest_part() -> None:
    corner = [[0, 0], [0, 100], [100, 100], [100, 90], [10, 90], [10, 0], [0, 0]]
    assert centre({"x": 3, "y": 4}) == (3, 4)
    east, north = centre({"rings": [shell(0, 0, 40, 40)]})
    assert (east, north) == pytest.approx((20, 20), abs=1)
    assert Polygon(corner).contains(Point(centre({"rings": [corner]})))


def test_several_buildings_are_marked_at_the_centre_of_the_open_space_between_them() -> None:
    west, east, north = shell(0, 0, 10, 90), shell(90, 0, 100, 90), shell(0, 90, 100, 100)
    spot = centre({"rings": [west]}, {"rings": [east]}, {"rings": [north]})
    assert Point(spot).distance(box(0, 0, 10, 90)) > 38
    assert Point(spot).distance(box(90, 0, 100, 90)) > 38


def test_only_hostages_square_is_respectful() -> None:
    respectful = [
        landmark["id"] for landmark in committed("landmarks.json") if landmark["respectful"]
    ]
    assert respectful == ["hostages-square"]


def tree_gaps_of(streets: list[dict]) -> dict[str, list[int]]:
    packed = trees([{"code": "1", "he": "שדרה"}], streets)
    return {key: [int(gap) for gap in np.cumsum(unpack_numbers(packed[key]))] for key in packed}


def test_a_cross_street_leaves_a_gap_in_the_trees_only_on_the_side_it_is_on() -> None:
    boulevard = street(1, "שדרה", [(0, 0), (0, 1000)])
    east = street(2, "ממזרח", [(5, 300), (200, 300)])
    across = street(3, "חוצה", [(-200, 700), (200, 700)])
    assert tree_gaps_of([boulevard]) == {"1": [], "-1": []}
    gaps = tree_gaps_of([boulevard, east, across])
    metres = {
        key: [gap * TREE_STEP / UNITS * 111195 for gap in found] for key, found in gaps.items()
    }
    assert all(min(abs(gap - 700) for gap in metres[key]) < 8 for key in ("1", "-1"))
    assert min(abs(gap - 300) for gap in metres["-1"]) < 8
    assert min(abs(gap - 300) for gap in metres["1"]) > 300


def test_a_boulevard_with_a_wrong_name_or_code_is_refused() -> None:
    for code, name in (("1", "רחוב אחר"), ("7", "שדרה")):
        with pytest.raises(ValueError, match=f"street {code}"):
            trees([{"code": code, "he": name}], [street(1, "שדרה", [(0, 0), (0, 500)])])


def test_every_listed_boulevard_has_both_sides_in_the_tree_file() -> None:
    codes = [row["code"] for row in rows(DATA / "boulevards.csv")]
    assert len(codes) == len(set(codes)) == 11
    sides = [f"{sign}{code}" for code in codes for sign in ("", "-")]
    assert list(committed("trees.json")) == sides


def test_the_committed_city_and_sea_overlap_by_under_ten_square_metres() -> None:
    sea, _, city, *_ = committed_places()["features"]
    assert sum(a.intersection(b).area for a in to_grid(city) for b in to_grid(sea)) < 10


def test_the_committed_parks_are_large_and_stay_in_the_city_and_off_the_water() -> None:
    sea, water, city, park, *_ = committed_places()["features"]
    assert park["properties"] == {"kind": "park"}
    assert park["geometry"]["type"] == "MultiPolygon"
    green = to_grid(park)
    assert all(part.is_valid for part in green)
    joined = get_parts(union_all([part.buffer(0.5) for part in green]))
    assert min(part.area for part in joined) > PARK_SQUARE_METRES * 0.99
    whole = union_all(green)
    assert whole.difference(union_all(to_grid(city)).buffer(1)).area < 1
    assert whole.intersection(union_all(to_grid(sea) + to_grid(water)).buffer(-1)).area < 1
    assert whole.contains(Point(TO_GRID.transform(34.81, 32.1)))


def committed_shore() -> dict[int, dict]:
    return {
        feature["properties"]["code"]: feature
        for feature in committed_places()["features"]
        if "code" in feature["properties"]
    }


def test_the_shore_has_21_beaches_and_6_other_places_a_player_can_name() -> None:
    names = [place["properties"] for place in committed_shore().values()]
    kinds = [name["kind"] for name in names]
    assert (kinds.count("beach"), kinds.count("shore"), len(kinds)) == (21, 6, 27)
    for name in names:
        assert re.fullmatch(r"[א-ת' ]+", name["he"])
        assert re.fullmatch(r"[A-Za-z ]+", name["en"])
        assert "חוף" not in name["he"]
        assert "beach" not in name["en"].lower()
    for key in ("he", "en"):
        assert len({name[key] for name in names}) == len(names)


def test_the_first_13_codes_keep_their_beaches() -> None:
    names = {code: place["properties"]["en"] for code, place in committed_shore().items()}
    assert {code: name for code, name in names.items() if code <= 13} == {
        1: "Aviv",
        2: "Bograshov",
        3: "Givat Aliya",
        4: "Gordon",
        5: "Hilton",
        6: "HaTzuk North",
        7: "Jerusalem",
        8: "Metzitzim",
        9: "Nordau",
        10: "Frishman",
        11: "Charles Clore",
        12: "Tel Baruch",
        13: "HaTzuk South",
    }


def official() -> dict[str, dict]:
    return {
        f"{layer}:{record['attributes'][key]}": record
        for layer, key, name in (
            (579, "beach_code", "beaches.json"),
            (968, "oid_hof", "beach_activities.json"),
            (573, "OBJECTID", "nature_sites.json"),
            (597, "oid_makom", "place_names.json"),
            (420, "oid", "sea_sports.json"),
        )
        for record in json.loads((DATA / "raw" / name).read_text(encoding="utf-8"))["features"]
    }


def test_every_hebrew_shore_name_is_in_the_municipal_record_it_cites() -> None:
    records = official()
    cited = {
        row["he"]: records[row["name_source"]]["attributes"] for row in rows(DATA / "shore.csv")
    }
    assert len(cited) == 27
    for name, record in cited.items():
        written = next(
            record[key]
            for key in ("beach_name", "shem_hof", "name", "shem", "facility_name")
            if key in record
        )
        spellings = {name, name.replace("הדרומי", "דרום"), name.removeprefix("ה")}
        assert any(spelling in clean_name(written) for spelling in spellings), name


def test_the_dolphinarium_beach_is_at_the_municipal_point_of_that_name() -> None:
    [record] = [
        record
        for key, record in official().items()
        if key.startswith("420:") and record["attributes"]["facility_name"] == "דולפינריום"
    ]
    beach = union_all(to_grid(committed_shore()[18]))
    assert beach.distance(Point(record["geometry"]["x"], record["geometry"]["y"])) < 100


def test_every_official_cut_lies_on_the_municipal_shape_it_cites() -> None:
    records = official()
    cited = [row for row in rows(DATA / "shore_cuts.csv") if row["edge_of"]]
    assert len(cited) == 17
    for row in cited:
        edge = area(records[row["edge_of"]]["geometry"]["rings"]).boundary
        assert cut_line(row).distance(edge) < 25, row


def test_every_shore_place_lies_on_the_coast_and_overlaps_only_small_lawns() -> None:
    sea, water, city, park, *_ = [
        union_all(to_grid(feature)) for feature in committed_places()["features"][:4]
    ]
    shapes = [union_all(to_grid(place)) for place in committed_shore().values()]
    for shape in shapes:
        assert shape.is_valid
        assert shape.buffer(2).boundary.intersection(sea).length > 100
        assert shape.difference(city.buffer(1)).area < 1
        assert shape.difference(sea.buffer(BEACH_DEPTH_METRES + 1)).area < 1
        assert shape.intersection(union_all([sea, water]).buffer(-1)).area < 1
        lawns = shape.intersection(park).difference(sea.buffer(LAWN_METRES + 2))
        assert all(lawn.area < ISLAND_SQUARE_METRES for lawn in get_parts(lawns))
    assert union_all(shapes).area == pytest.approx(sum(shape.area for shape in shapes), abs=1)


def test_the_shore_is_one_line_with_a_joint_wherever_two_places_touch() -> None:
    shapes = {code: union_all(to_grid(place)) for code, place in committed_shore().items()}
    cuts = rows(DATA / "shore_cuts.csv")
    assert [cut["north"] for cut in cuts[:-1]] == [cut["south"] for cut in cuts[1:]]
    lines = committed_places()["joints"]
    assert len(lines) == len(cuts) == 26
    for cut, line in zip(cuts, lines, strict=True):
        south, north = shapes[int(cut["south"])], shapes[int(cut["north"])]
        drawn = LineString([TO_GRID.transform(*point) for point in line])
        assert south.distance(north) < 2, cut
        assert drawn.length > 15, cut
        assert drawn.difference(union_all([south, north]).buffer(2)).length < 1, cut


def neighbourhood(code: int, *corners: int) -> dict:
    west, south, east, north = corners
    rings = [shell(EAST + west, NORTH + south, EAST + east, NORTH + north)]
    return {"attributes": {"ms_shchuna": code}, "geometry": {"rings": rings}}


def in_steps(west: float, south: float, east: float, north: float) -> Polygon:
    corners = [(west, south), (west, north), (east, north), (east, south)]
    lonlat = [TO_WGS84.transform(EAST + x, NORTH + y) for x, y in corners]
    return Polygon([(round(lon * 1e5), round(lat * 1e5)) for lon, lat in lonlat])


def test_areas_stop_at_the_coast_and_a_gap_goes_to_the_area_beside_it() -> None:
    raw = {"features": [neighbourhood(1, -100, 0, 400, 300), neighbourhood(2, 400, 0, 760, 300)]}
    city = in_steps(0, 0, 800, 300)
    shapes = area_shapes(raw, city)
    assert list(shapes) == [1, 2]
    assert union_all(list(shapes.values())).symmetric_difference(city).area < 0.01 * city.area
    assert shapes[1].intersection(shapes[2]).area == 0
    assert shapes[1].symmetric_difference(in_steps(0, 0, 400, 300)).area < 700
    assert shapes[2].symmetric_difference(in_steps(400, 0, 800, 300)).area < 700


def test_a_park_across_two_areas_is_cut_and_one_barely_over_the_edge_is_not() -> None:
    shapes = {1: MultiPolygon([box(0, 0, 100, 100)]), 2: MultiPolygon([box(100, 0, 200, 100)])}
    across, barely = box(50, 0, 150, 40), box(60, 50, 101, 90)
    pieces, owners = cut_parks(MultiPolygon([across, barely]), shapes)
    assert owners == [1, 2, 1]
    assert [piece.area for piece in pieces] == [2000, 2000, barely.area]
    assert pieces[2].equals(barely)


def test_an_edge_between_two_areas_is_stored_once() -> None:
    shapes = {1: MultiPolygon([box(0, 0, 10, 10)]), 2: MultiPolygon([box(10, 0, 20, 10)])}
    edges, packed = pack_areas(shapes)
    assert len(edges) == 3
    used = [edge for rings in packed for ring in rings for edge in ring]
    assert len(used) == 4
    assert sum(edge < 0 for edge in used) == 1


def committed_areas() -> dict[int, list[Polygon]]:
    packed = committed("areas.json")
    edges = [
        [TO_GRID.transform(*point) for point in line]
        for line in unpack_lines(packed["points"], packed["steps"])
    ]
    return {
        code: [
            Polygon(
                [p for edge in ring for p in (edges[edge] if edge >= 0 else edges[~edge][::-1])]
            )
            for ring in rings
        ]
        for code, rings in zip(packed["codes"], packed["areas"], strict=True)
    }


def test_the_committed_areas_fill_the_city_once_and_stay_out_of_the_sea() -> None:
    sea, _, city, *_ = [union_all(to_grid(found)) for found in committed_places()["features"]]
    found = committed_areas()
    assert set(found) == set(committed("neighbourhoods.json")["codes"])
    parts = [part for rings in found.values() for part in rings]
    assert all(part.is_valid for part in parts)
    whole = union_all(parts)
    assert sum(part.area for part in parts) - whole.area < 1
    assert city.difference(whole.buffer(1)).area < 1
    assert whole.difference(city.buffer(1)).area < 1
    assert whole.intersection(sea.buffer(-1)).area < 1


def test_the_committed_areas_hold_their_own_name_label_parks_and_shore_places() -> None:
    found = {code: union_all(parts) for code, parts in committed_areas().items()}
    named = committed("neighbourhoods.json")
    for code, en, place in zip(named["codes"], named["en"], named["label"], strict=True):
        assert found[code].contains(Point(TO_GRID.transform(*place))), en
    packed = committed("areas.json")
    green = to_grid(committed_places()["features"][3])
    for park, owner in zip(green, packed["parks"], strict=True):
        assert park.intersection(found[owner]).area > 0.94 * park.area
    shore = committed_shore()
    assert [code for code, _ in packed["beaches"]] == list(shore)
    for code, owner in packed["beaches"]:
        place = union_all(to_grid(shore[code]))
        shares = {area: place.intersection(shape).area for area, shape in found.items()}
        assert shares[owner] == max(shares.values()) > 0, code


def test_streets_stay_in_the_city() -> None:
    [city] = to_grid(committed_places()["features"][2])
    outside = {
        street["code"]
        for street in unpack(committed("streets.json"))["streets"]
        if street_lines(street).difference(city.buffer(OUTSIDE_METRES)).length > 0
    }
    assert outside == set()


def test_committed_files_match_a_fresh_build() -> None:
    for name, value in build().items():
        assert (STATIC / name).read_text(encoding="utf-8") == encode(value), name
