#!/usr/bin/env python3
"""Cache every OpenF1 response needed for one whole race, for build_race.py.

Historical endpoints only, no credentials and no live polling. Requests are
sequential and rate limited; a response already in the cache is never refetched.
The raw cache is large and stays out of Git (see mobile/.gitignore).
Run: python3 mobile/pipeline/scripts/fetch_race.py --session 9496
"""
from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://api.openf1.org/v1/"
PIPELINE = Path(__file__).resolve().parents[1]
SPACING = 2.2  # <= 28 requests/minute, including retries; never parallel.
CHUNK = timedelta(minutes=5)
SESSION_ENDPOINTS = ("sessions", "drivers", "laps", "stints", "position", "intervals", "race_control", "pit")
STREAM_ENDPOINTS = ("location", "car_data")
_last_request = 0.0


def iso(value: datetime) -> str:
    return value.isoformat().replace("+00:00", "Z")


def get(url: str):
    """A successful request returns rows. An empty window is OpenF1's 404."""
    global _last_request
    for attempt in range(4):
        time.sleep(max(0.0, SPACING - (time.monotonic() - _last_request)))
        _last_request = time.monotonic()
        wait = 4 * 2 ** attempt
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "LocalHistoricalReplayPrototype/1.0", "Accept": "application/json"})
            with urllib.request.urlopen(request, timeout=90) as response:
                rows = json.load(response)
            if not isinstance(rows, list):
                raise ValueError("expected a JSON array")
            return rows
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return []
            if error.code not in (408, 429, 500, 502, 503, 504):
                raise
            reason = f"HTTP {error.code}"
            retry_after = error.headers.get("Retry-After", "")
            wait = max(wait, float(retry_after)) if retry_after.isdigit() else wait
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
            reason = f"{type(error).__name__}: {error}"
        print(f"  {reason}; retrying in {wait}s", file=sys.stderr, flush=True)
        time.sleep(wait)
    raise RuntimeError(f"Giving up on {url}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--session", type=int, default=9496)
    parser.add_argument("--cache-dir", type=Path, default=PIPELINE / "cache")
    args = parser.parse_args()
    cache = args.cache_dir.resolve() / str(args.session)
    cache.mkdir(parents=True, exist_ok=True)
    manifest_path = cache / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}

    def fetch(name: str, endpoint: str, params: dict):
        path = cache / name
        url = BASE + endpoint + "?" + urllib.parse.urlencode(params)
        if path.exists() and manifest.get(name, {}).get("url") == url:
            return json.loads(path.read_text())
        rows = get(url)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(rows, separators=(",", ":")))
        temporary.replace(path)
        manifest[name] = {"url": url, "fetchedAt": iso(datetime.now(timezone.utc)), "rows": len(rows)}
        manifest_path.write_text(json.dumps(manifest, indent=1))
        print(f"{name}: {len(rows)} rows", flush=True)
        return rows

    session = fetch("sessions.json", "sessions", {"session_key": args.session})[0]
    for endpoint in SESSION_ENDPOINTS[1:]:
        fetch(f"{endpoint}.json", endpoint, {"session_key": args.session})
    start, end = (datetime.fromisoformat(session[key]) for key in ("date_start", "date_end"))
    # The published envelope can end before the last car does.
    end += timedelta(minutes=15)
    for endpoint in STREAM_ENDPOINTS:
        cursor = start
        while cursor < end:
            stop = min(end, cursor + CHUNK)
            # `date>=` is the key `date>` plus the query separator, as documented.
            fetch(f"{endpoint}-{cursor:%H%M}.json", endpoint,
                  {"session_key": args.session, "date>": iso(cursor), "date<": iso(stop)})
            cursor = stop
    print("complete", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
