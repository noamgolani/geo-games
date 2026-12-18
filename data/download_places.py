import json
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

PAUSE_SECONDS = 2
RAW = Path(__file__).parent / "raw"
LAYERS = {504: "water.json", 890: "city_boundary.json"}


def fetch_layer(layer: int) -> dict:
    query = urlencode({"where": "1=1", "outFields": "*", "outSR": 2039, "f": "json"})
    url = (
        f"https://gisn.tel-aviv.gov.il/arcgis/rest/services/IView2/MapServer/{layer}/query?{query}"
    )
    with urlopen(url, timeout=120) as response:
        page = json.load(response)
    if "error" in page or page.get("exceededTransferLimit"):
        raise RuntimeError(page.get("error", "exceededTransferLimit"))
    return page


if __name__ == "__main__":
    for layer, name in LAYERS.items():
        page = fetch_layer(layer)
        print(f"layer {layer}: {len(page['features'])} features")
        (RAW / name).write_text(
            json.dumps(page, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )
        time.sleep(PAUSE_SECONDS)
