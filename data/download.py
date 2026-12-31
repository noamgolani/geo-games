import json
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

PAGE_SIZE = 2000
PAUSE_SECONDS = 2
RAW = Path(__file__).parent / "raw"


def fetch_page(layer: int, order: str, offset: int, where: str) -> dict:
    query = urlencode(
        {
            "where": where,
            "outFields": "*",
            "outSR": 2039,
            "orderByFields": order,
            "resultOffset": offset,
            "resultRecordCount": PAGE_SIZE,
            "f": "json",
        }
    )
    url = (
        f"https://gisn.tel-aviv.gov.il/arcgis/rest/services/IView2/MapServer/{layer}/query?{query}"
    )
    with urlopen(url, timeout=120) as response:
        page = json.load(response)
    if "error" in page:
        raise RuntimeError(page["error"])
    return page


def download(layer: int, order: str, where: str) -> dict:
    features = []
    while True:
        page = fetch_page(layer, order, len(features), where)
        features += page.pop("features")
        print(f"layer {layer}: {len(features)} features")
        if not page.pop("exceededTransferLimit", False):
            return {**page, "features": features}
        time.sleep(PAUSE_SECONDS)


def save(layer: int, order: str, name: str, where: str = "1=1") -> None:
    (RAW / name).write_text(
        json.dumps(download(layer, order, where), ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )


if __name__ == "__main__":
    save(507, "oid_rechov", "street_axes.json")
