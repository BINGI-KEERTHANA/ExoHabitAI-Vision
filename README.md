# ExoHabitAI-Vision

**Explore Beyond Earth. Visualize the Unknown.**

An open-source interactive exoplanet exploration platform integrating NASA data, 3D planetary visualization, transparent scientific screening, and exploratory machine learning analytics.

ExoHabitAI-Vision helps users browse real NASA Exoplanet Archive measurements, compare planets with Earth, inspect provenance, and run transparent physics-informed screening. It does **not** predict life or confirm habitability.

Original project: [BINGI-KEERTHANA/ExoHabitAI](https://github.com/BINGI-KEERTHANA/ExoHabitAI). This release preserves the original project's authorship, history, Apache-2.0 license, and scientific intent.

## Real-world use cases

- **Education:** explore how exoplanets are discovered and what measurements mean.
- **Research exploration:** filter and compare real NASA archive records by method, year, radius, mass, period, distance, and temperature.
- **Scientific screening demos:** run transparent, assumption-labeled screening on catalogue or custom inputs (not life detection).
- **Data storytelling:** visualize discovery trends, method mix, coverage, and exploratory ML groupings.


## Screenshots

Screenshots can be generated locally after running the app (see Quick start). The UI includes: animated 3D hero/home, explorer with filters/detail/compare, scientific screening form, Earth comparison, analytics charts, and methodology pages.

## Quick start (fresh clone)

Prerequisites: Python 3.12+ (tested with 3.12.16), Node.js 22+ for frontend build.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-lock.txt

# 1) Download a validated NASA Exoplanet Archive snapshot (requires internet)
python scripts/refresh_catalog.py data/snapshot/planets.csv

# 2) Build frontend
cd frontend && npm ci && npm run build && cd ..

# 3) Run
python app.py
```

Open http://127.0.0.1:8000.

Notes:
- The data download step uses the official NASA Exoplanet Archive TAP endpoint and writes a validated CSV+JSON metadata pair. No private API key is required.
- The app does **not** download data automatically at startup. If data is missing, it returns actionable setup guidance.
- After data is downloaded and validated, normal app runtime works offline (no external CDN).
- NASA catalogue values/counts can change over time; a new download is a reproducible acquisition procedure, not a guarantee of the exact historical 2026-12-22 snapshot.

## Architecture

- **Frontend:** Vite + TypeScript SPA (Three.js for 3D visualizations), built to static assets.
- **Backend:** Flask API serving validated NASA snapshot data from an in-memory SQLite index.
- **Data:** NASA Exoplanet Archive PSCompPars snapshot downloaded via `scripts/refresh_catalog.py` (validated CSV + metadata JSON).
- **Science:** transparent solar-reference screening (`exohabit/science.py`) with explicit assumptions/withheld reasons.
- **ML:** exploratory K-means artifact (`data/snapshot/clusters.json`) shown only when snapshot hash matches.

## Features

- Search/paginate real planetary data, inspect measured parameters, references and uncertainty fields.
- Solar-reference screening with explicit units, assumptions and abstention.
- Earth reference comparison and JSON report export.
- Discovery statistics, coverage and exploratory K-means analysis.
- Same-origin Flask API, SQLite in-memory index, validated JSON, safe rendered results.
- Historical classifier disabled: no pickle loading. The probability-only CSV and pickle are quarantined under `legacy/` with provenance and a do-not-load warning; original commit history is preserved.

## Data refresh and ML

To retrieve a new snapshot, run:

```bash
PYTHONPATH=. python scripts/refresh_catalog.py data/snapshot/planets.csv
```

The script uses the fixed NASA TAP endpoint (`https://exoplanetarchive.ipac.caltech.edu/TAP/sync`), fixed PSCompPars query (`select ... from ps where default_flag=1`), column allowlist, schema/row validation, bounded retries/timeouts, and atomic writes. It refuses to overwrite an existing destination. Record the generated SHA-256/metadata.

Do not assume NASA archive availability. A new download is a reproducible procedure; NASA catalogue counts/values may differ from the historical 2026-12-22 reference snapshot.

### ML artifact compatibility (important)

`data/snapshot/clusters.json` is an exploratory K-means artifact tied to a specific snapshot SHA-256. The app only shows it when the snapshot hash matches. If you download a new snapshot with a different checksum, the old cluster artifact is **not** used (the API reports it unavailable). To regenerate a compatible exploratory artifact for a new snapshot, run:

```bash
pip install -r requirements-ml.txt
PYTHONPATH=. python scripts/cluster_catalog.py --force
```

This writes `data/snapshot/clusters.json` for the active snapshot. Do not treat cluster counts/silhouette as stable historical constants across different snapshots; historical reference (2026-12-22 snapshot): 6,488 planets, 4,877 host stars, 836 analyzed records, silhouette 0.3849, cluster sizes 328/255/83/170.

## Container (Podman/Docker)

```bash
# Safe default: source-only image (no NASA snapshot downloaded/bundled)
podman build -t exohabitai-vision -f Containerfile .
podman run --rm -p 8000:8000 exohabitai-vision

# Optional: provision NASA snapshot at build time (verify data rights/terms before public hosting)
podman build --build-arg DOWNLOAD_NASA_SNAPSHOT=1 -t exohabitai-vision-data -f Containerfile .
```

Open http://127.0.0.1:8000. Default build is a safe limited demo (screening works; catalogue requires local data provisioning). For full local catalogue, download the NASA snapshot first (see Quick start) or use the explicit build arg. After data is present, runtime is offline.

## Tests

```bash
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s tests -v
cd frontend && npm ci && npm run typecheck && npm run build
```

## Science, attribution and limitations

See [methodology](docs/methodology.md), [data provenance](docs/data.md), [API](docs/api.md), and [implementation report](docs/implementation.md).
This is a research-learning prototype, not a verified habitability classifier or a life detection tool.

## Data attribution (NASA Exoplanet Archive)

This project uses data from the NASA Exoplanet Archive, operated by the California Institute of Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program.

Please cite: Christiansen et al. (2025), "The NASA Exoplanet Archive and Exoplanet Follow-up Observing Program: Data, Tools, and Usage", *Planetary Science Journal* (https://iopscience.iop.org/article/10.3847/PSJ/ade3c2). When using specific values, also cite the original literature references provided by the archive.

NASA Exoplanet Archive acknowledgements: https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html

**Redistribution note:** confirm NASA/IPAC/Caltech terms before publicly redistributing the included snapshot; if unclear, publish code and use `scripts/refresh_catalog.py` to fetch data.

## License / third-party notices

The repository includes an Apache License 2.0 text in `LICENSE`. Original authorship/copyright should be preserved. Confirm rights with relevant contributors/owners before public release. Third-party software/data/asset notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). See [contributing](CONTRIBUTING.md) and [security](SECURITY.md).

## Production preparation

`gunicorn app:app --bind 127.0.0.1:8000` starts the same service locally. A Containerfile is included. Configure HTTPS, rate limits, logging, and hosting-specific safeguards before public deployment. No deployment has been performed.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Please keep scientific claims transparent and evidence-labeled.
