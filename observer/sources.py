"""Public data sources: USGS (earthquakes) and NOAA SWPC (geomagnetic Kp index)."""

import json
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone

USGS = (
    "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson"
    "&eventtype=earthquake&minmagnitude=4.5&orderby=time-asc&starttime={}&endtime={}"
)
KP = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"


def fetch(url, tries=4):
    for n in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "telluric-observer"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except (OSError, ValueError):
            if n == tries - 1:
                raise
            time.sleep(5 * 2**n)


def parse_quakes(geojson, d: date):
    start = datetime(d.year, d.month, d.day, tzinfo=timezone.utc).timestamp() * 1000
    out = []
    for f in geojson["features"]:
        p = f["properties"]
        if p["mag"] is None or not start <= p["time"] < start + 86_400_000:
            continue
        lon, lat, depth = f["geometry"]["coordinates"]
        out.append(
            {"id": f["id"], "mag": p["mag"], "place": p["place"], "time": p["time"],
             "lat": lat, "lon": lon, "depth_km": depth}
        )
    return out


def parse_kp(rows):
    """Return {iso date: {time tag: Kp}}. Accepts a list of objects or a header row plus arrays."""
    if rows and isinstance(rows[0], list):
        rows = [dict(zip(rows[0], r)) for r in rows[1:]]
    out = {}
    for r in rows:
        tag = r["time_tag"]
        kp = r.get("Kp", r.get("kp"))
        if kp is not None:
            out.setdefault(tag[:10], {})[tag] = float(kp)
    return out


def quakes(d: date):
    return parse_quakes(fetch(USGS.format(d, d + timedelta(days=1))), d)


def kp_index():
    return parse_kp(fetch(KP))
