import csv
import json
import re
from pathlib import Path
from urllib.parse import urlparse

import pytest
from shapely import MultiPolygon, Point, Polygon, box, get_parts, union_all

from clean import RETURN_METRES, TOLERANCE_METRES, clean_name, unpack
from places import (
    BEACH_DEPTH_METRES,
    COAST_METRES,
    DATA,
    DRAIN_METRES,
    PARK_SQUARE_METRES,
    SIMPLIFY_METRES,
    STATIC,
    TO_GRID,
    TO_WGS84,
    area,
    area_shapes,
    beaches,
    build,
    circles,
    cut_parks,
    encode,
    landmarks,
    pack_areas,
    parks,
    places,
    street_lines,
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
        "lat": str(lat),
        "lon": str(lon),
        "source": "https://www.openstreetmap.org/node/1",
        "respectful": respectful,
        "gate": gate,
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


def test_a_beach_runs_from_the_coast_to_its_promenade_and_keeps_off_lawns() -> None:
    sea, land = box(EAST - 900, NORTH, EAST, NORTH + 900), box(EAST, NORTH, EAST + 900, NORTH + 900)
    lawn = box(EAST, NORTH + 180, EAST + 80, NORTH + 200)
    record = {
        "attributes": {"beach_code": "9", "beach_name": "חוף נורדאו נפרד"},
        "geometry": {"rings": [shell(EAST + 20, NORTH + 100, EAST + 150, NORTH + 200)]},
    }
    roads = [
        street(1, "טיילת", [(66, 0), (66, 900)]),
        street(2, "ללא מוצא", [(66, 150), (40, 150)]),
    ]
    shapes = {"sea": sea, "water": Polygon(), "city": land}
    [beach] = beaches({"features": [record]}, {9: ["Nordau"]}, roads, shapes, lawn)
    assert beach["properties"] == {"kind": "beach", "code": 9, "he": "נורדאו", "en": "Nordau"}
    [sand] = to_grid(beach)
    west, south, east, north = sand.bounds
    assert (west, east) == pytest.approx((EAST, EAST + 60), abs=1.5)
    assert (south, north) == pytest.approx((NORTH + 100, NORTH + 180), abs=11)
    assert sand.intersection(lawn.buffer(-1)).is_empty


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


def test_every_landmark_source_is_an_https_address_kept_out_of_the_page() -> None:
    with (DATA / "landmarks.csv").open(encoding="utf-8", newline="") as file:
        sources = [row["source"] for row in csv.DictReader(file)]
    assert len(sources) == 14
    assert all(urlparse(source).scheme == "https" and urlparse(source).netloc for source in sources)
    assert all("source" not in landmark for landmark in committed("landmarks.json"))


def test_only_hostages_square_is_respectful() -> None:
    respectful = [
        landmark["id"] for landmark in committed("landmarks.json") if landmark["respectful"]
    ]
    assert respectful == ["hostages-square"]


def test_the_committed_city_and_sea_overlap_by_under_ten_square_metres() -> None:
    sea, _, city, *_ = committed("places.json")["features"]
    assert sum(a.intersection(b).area for a in to_grid(city) for b in to_grid(sea)) < 10


def test_the_committed_parks_are_large_and_stay_in_the_city_and_off_the_water() -> None:
    sea, water, city, park, *_ = committed("places.json")["features"]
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


def committed_beaches() -> list[dict]:
    return [
        feature
        for feature in committed("places.json")["features"]
        if feature["properties"]["kind"] == "beach"
    ]


def test_every_beach_outline_is_one_a_player_can_name() -> None:
    names = [beach["properties"] for beach in committed_beaches()]
    assert len(names) == 13
    for name in names:
        assert list(name) == ["kind", "code", "he", "en"]
        assert re.fullmatch(r"[א-ת' ]+", name["he"])
        assert re.fullmatch(r"[A-Za-z ]+", name["en"])
        assert "חוף" not in name["he"]
        assert "beach" not in name["en"].lower()
    for key in ("code", "he", "en"):
        assert len({name[key] for name in names}) == len(names)


def test_the_english_beach_names_match_the_hebrew_ones_beside_them() -> None:
    with (DATA / "beach_english.csv").open(encoding="utf-8", newline="") as file:
        rows = {(int(row["code"]), row["he"], row["en"]) for row in csv.DictReader(file)}
    assert rows == {
        (beach["properties"]["code"], beach["properties"]["he"], beach["properties"]["en"])
        for beach in committed_beaches()
    }


def test_every_beach_lies_on_the_coast_and_overlaps_nothing() -> None:
    sea, water, city, park, *_ = [
        union_all(to_grid(feature)) for feature in committed("places.json")["features"]
    ]
    sands = [union_all(to_grid(beach)) for beach in committed_beaches()]
    for sand in sands:
        assert sand.is_valid
        assert sand.buffer(2).boundary.intersection(sea).length > 100
        assert sand.difference(city.buffer(1)).area < 1
        assert sand.difference(sea.buffer(BEACH_DEPTH_METRES + 1)).area < 1
        assert sand.intersection(union_all([sea, water, park]).buffer(-1)).area < 1
    assert union_all(sands).area == pytest.approx(sum(sand.area for sand in sands), abs=0.01)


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
    x = y = 0
    edges = []
    for flat in packed["edges"]:
        edges.append([])
        for dx, dy in zip(flat[::2], flat[1::2], strict=True):
            x, y = x + dx, y + dy
            edges[-1].append(TO_GRID.transform(x / 1e5, y / 1e5))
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
    sea, _, city, *_ = [union_all(to_grid(found)) for found in committed("places.json")["features"]]
    found = committed_areas()
    assert set(found) == {
        place["code"] for place in committed("neighbourhoods.json")["neighbourhoods"]
    }
    parts = [part for rings in found.values() for part in rings]
    assert all(part.is_valid for part in parts)
    whole = union_all(parts)
    assert sum(part.area for part in parts) - whole.area < 1
    assert city.difference(whole.buffer(1)).area < 1
    assert whole.difference(city.buffer(1)).area < 1
    assert whole.intersection(sea.buffer(-1)).area < 1


def test_the_committed_areas_hold_their_own_name_label_parks_and_beaches() -> None:
    found = {code: union_all(parts) for code, parts in committed_areas().items()}
    for place in committed("neighbourhoods.json")["neighbourhoods"]:
        label = Point(TO_GRID.transform(*place["label"]))
        assert found[place["code"]].contains(label), place["en"]
    packed = committed("areas.json")
    green = to_grid(committed("places.json")["features"][3])
    for park, owner in zip(green, packed["parks"], strict=True):
        assert park.intersection(found[owner]).area > 0.94 * park.area
    assert [code for code, _ in packed["beaches"]] == [
        beach["properties"]["code"] for beach in committed_beaches()
    ]
    for (_, owner), beach in zip(packed["beaches"], committed_beaches(), strict=True):
        assert union_all(to_grid(beach)).distance(found[owner]) == 0


def test_streets_stay_in_the_city() -> None:
    [city] = to_grid(committed("places.json")["features"][2])
    outside = {
        street["code"]
        for street in unpack(committed("streets.json"))["streets"]
        if street_lines(street).difference(city.buffer(OUTSIDE_METRES)).length > 0
    }
    assert outside == set()


def test_committed_files_match_a_fresh_build() -> None:
    for name, value in build().items():
        assert (STATIC / name).read_text(encoding="utf-8") == encode(value), name
