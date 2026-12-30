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

if __name__ == "__main__":
    for layer, order, name in LAYERS:
        save(layer, order, name)
        time.sleep(PAUSE_SECONDS)
