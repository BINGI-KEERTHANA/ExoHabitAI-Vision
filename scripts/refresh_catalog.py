"""Fetch a new versioned NASA Exoplanet Archive snapshot (reproducible procedure).

This downloads a NEW snapshot file; it never overwrites an existing destination.
It does not reproduce the exact historical 2026-12-22 snapshot unless the
archive returns identical rows/values (NASA catalogue changes over time).
"""
import argparse, datetime, json, pathlib, sys, time, urllib.error
from exohabit.catalog import fetch, publish, QUERY, TAP

def main():
    p = argparse.ArgumentParser(description="Download a validated NASA Exoplanet Archive PS snapshot to a NEW file.")
    p.add_argument("destination", type=pathlib.Path, help="New CSV path (must not already exist). JSON metadata is written next to it.")
    p.add_argument("--timeout", type=int, default=30, help="HTTP timeout seconds per attempt (default: 30)")
    p.add_argument("--retries", type=int, default=2, help="Retry count after failures (default: 2)")
    args = p.parse_args()
    if args.timeout < 1 or args.retries < 0:
        p.error("Invalid timeout/retries")
    dest = args.destination
    if dest.exists() or dest.with_suffix('.json').exists():
        raise FileExistsError(f"Refusing to overwrite existing snapshot: {dest} (choose a new filename)")

    last_err = None
    for attempt in range(args.retries + 1):
        try:
            now = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00","Z")
            rows = fetch(timeout=args.timeout)
            meta = {
                "source": "NASA Exoplanet Archive TAP",
                "table": "ps",
                "source_date": now[:10],
                "retrieved_at": now,
                "query": QUERY,
                "endpoint": TAP,
                "attribution": "https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html",
                "citation": "Christiansen et al. (2025), https://iopscience.iop.org/article/10.3847/PSJ/ade3c2",
                "note": "Reproducible acquisition procedure; NASA catalogue values/counts may change over time.",
            }
            publish(rows, meta, dest)
            out_meta = json.loads(dest.with_suffix('.json').read_text())
            print(json.dumps({"ok": True, "destination": str(dest), "rows": out_meta["row_count"], "sha256": out_meta["sha256"], "retrieved_at": now}, indent=2))
            return
        except (urllib.error.URLError, TimeoutError, ValueError, OSError) as e:
            last_err = e
            if attempt < args.retries:
                time.sleep(min(2 * (attempt + 1), 5))
            else:
                break
    raise SystemExit(f"Download/validation failed after {args.retries + 1} attempt(s): {last_err}")

if __name__ == "__main__":
    main()
