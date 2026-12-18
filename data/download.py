import json
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

PAGE_SIZE = 2000
PAUSE_SECONDS = 2
RAW = Path(__file__).parent / "raw" / "street_axes.json"


def fetch_page(offset: int) -> dict:
    query = urlencode(
        {
            "where": "1=1",
            "outFields": "*",
            "outSR": 2039,
            "orderByFields": "oid_rechov",
            "resultOffset": offset,
            "resultRecordCount": PAGE_SIZE,
            "f": "json",
        }
    )
    url = f"https://gisn.tel-aviv.gov.il/arcgis/rest/services/IView2/MapServer/507/query?{query}"
    with urlopen(url, timeout=120) as response:
        page = json.load(response)
    if "error" in page:
        raise RuntimeError(page["error"])
    return page


def download() -> dict:
    features = []
    while True:
        page = fetch_page(len(features))
        features += page.pop("features")
        print(f"{len(features)} segments")
        if not page.pop("exceededTransferLimit", False):
            return {**page, "features": features}
        time.sleep(PAUSE_SECONDS)


if __name__ == "__main__":
    RAW.write_text(
        json.dumps(download(), ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
