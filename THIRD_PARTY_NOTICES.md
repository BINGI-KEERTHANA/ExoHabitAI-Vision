# Third-Party Notices

This file summarizes third-party software, data, and assets used by ExoHabitAI.
It is for release-preparation transparency and does not replace upstream license texts.

## Python runtime dependencies (from `requirements-lock.txt` / installed dist-info)

| Package | Version | License (metadata) | Upstream / source | Notes |
|---|---:|---|---|---|
| Flask | 3.1.3 | BSD-3-Clause | https://github.com/pallets/flask | Web framework |
| Werkzeug | 3.1.9 | BSD-3-Clause | https://github.com/pallets/werkzeug | Flask dependency |
| Jinja2 | 3.1.6 | BSD-3-Clause (Pallets license file in dist-info) | https://github.com/pallets/jinja | Flask dependency |
| click | 8.5.1 | BSD-3-Clause | https://github.com/pallets/click | Flask dependency |
| itsdangerous | 2.2.0 | BSD-3-Clause (Pallets license file in dist-info) | https://github.com/pallets/itsdangerous | Flask dependency |
| MarkupSafe | 3.0.4 | BSD-3-Clause | https://github.com/pallets/markupsafe | Jinja2 dependency |
| blinker | 1.9.0 | MIT (license file in dist-info) | https://github.com/pallets-eco/blinker | Flask signaling dependency |
| gunicorn | 23.0.0 | MIT | https://gunicorn.org / https://github.com/benoitc/gunicorn | Production WSGI server |
| packaging | 26.4 | Apache-2.0 OR BSD-2-Clause (dual) | https://github.com/pypa/packaging | Python packaging utility |

License evidence: inspected installed `*.dist-info/METADATA` and license files under `.venv/lib/python*/site-packages/` on 2026-12-22. Include upstream license texts when redistributing binaries/images as required.

## Frontend runtime dependency (bundled)

| Package | Version | License | Upstream |
|---|---:|---|---|
| three | 0.183.2 | MIT | https://github.com/mrdoob/three.js |

`three` license (from installed package): MIT, Copyright © 2010-2026 three.js authors.

## Frontend development dependencies (not runtime-distributed)

| Package | Version | License (upstream) |
|---|---:|---|
| vite | 6.4.6 | MIT |
| typescript | 5.9.3 | Apache-2.0 |
| @types/three | 0.183.1 | MIT (DefinitelyTyped) |

## Data attribution

**NASA Exoplanet Archive / PSCompPars**
- Source: NASA Exoplanet Archive (Caltech/IPAC), operated under contract with NASA under the Exoplanet Exploration Program.
- Acknowledgement: "This research has made use of the NASA Exoplanet Archive, which is operated by the California Institute of Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program."
- Citation: Christiansen et al. (2025), "The NASA Exoplanet Archive and Exoplanet Follow-up Observing Program: Data, Tools, and Usage", *Planetary Science Journal*. https://iopscience.iop.org/article/10.3847/PSJ/ade3c2
- Acknowledgements page: https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html
- Snapshot metadata (local historical reference): retrieved 2026-12-22, SHA-256 `9393bf486e8f14fdfa0413ccb6364f5eca6f258e671c57261ca7c15c008f68a2` (see local backup/metadata).

**Redistribution note (unresolved):** reviewed official pages do not provide an explicit blanket redistribution license for republishing a derived snapshot in a third-party public repo. Before public publication, obtain/confirm permission from NASA Exoplanet Archive/IPAC/Caltech. If unclear, publish code without bundled snapshot and use `scripts/refresh_catalog.py`.

## Assets

- `frontend/public/favicon.svg`: project-created SVG.
- 3D visuals: procedural/illustrative Three.js scenes (no third-party texture images bundled).

## Legacy artifacts

- Obsolete legacy model/dataset binaries (`logistic_regression_final.pkl`, `habitability_ranked.csv`) are quarantined, excluded from proposed public release tree, and must never be deserialized. Provenance/hashes recorded in `legacy/manifest.json` and `legacy/README.md`.

## Project license

- ExoHabitAI source: Apache-2.0 (`LICENSE`). Preserve original copyright/attribution.
