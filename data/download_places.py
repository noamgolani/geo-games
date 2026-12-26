import time

from download import PAUSE_SECONDS, save

LAYERS = [
    (504, "oid_mayim", "water.json"),
    (890, "oid_gvul", "city_boundary.json"),
    (551, "oid_shetach", "parks.json"),
    (579, "OBJECTID", "beaches.json"),
]

if __name__ == "__main__":
    for layer, order, name in LAYERS:
        save(layer, order, name)
        time.sleep(PAUSE_SECONDS)
