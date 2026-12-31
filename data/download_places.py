import time

from download import PAUSE_SECONDS, save

LAYERS = [
    (504, "oid_mayim", "water.json"),
    (890, "oid_gvul", "city_boundary.json"),
    (551, "oid_shetach", "parks.json"),
    (579, "OBJECTID", "beaches.json"),
    (968, "oid_hof", "beach_activities.json"),
    (573, "OBJECTID", "nature_sites.json"),
    (597, "oid_makom", "place_names.json"),
    (420, "oid", "sea_sports.json"),
]
LANDMARKS = [
    (606, "ms_pesel", "landmark_sculptures.json", "ms_pesel=68"),
    (527, "id_ktovet", "landmark_addresses.json", "id_ktovet=112415"),
    (843, "id_binyan", "landmark_buildings.json", "id_binyan=19552"),
]

if __name__ == "__main__":
    for query in LAYERS + LANDMARKS:
        save(*query)
        time.sleep(PAUSE_SECONDS)
