# Legacy artifacts — quarantined, do not load

**Release-tree status (Phase 5.2, owner decision):** obsolete legacy model/dataset artifact files are quarantined locally for provenance and excluded from the proposed public release tree. A verified local backup was also preserved outside the repository (`/home/bingi/exohabitai-backup/phase5.2/legacy-artifacts/`) with SHA-256 recorded in `SHA256SUMS`. Original Git history/provenance is preserved (no history rewrite).

These files are retained only to preserve the original project's history and
scientific provenance. They are **not used by the enhanced ExoHabitAI
application**, are **not copied into the container image**, and are excluded
from the container build context by `.dockerignore`.

> **Do not deserialize `logistic_regression_final.pkl`.** Python pickle files
> can execute arbitrary code while loading. Never unpickle this file, including
> for inspection. The original tracked bytes are preserved here with their
> SHA-256 recorded below.

## Inventory

| Quarantined file | Original path | Size | SHA-256 |
|---|---|---:|---|
| `artifacts/logistic_regression_final.pkl` | `models/logistic_regression_final.pkl` | 3,409 bytes | `51aa33d50a9e4a17ddcdef40138b7805a5e8b3a122dabc2ed8ed41de6556ed94` |
| `artifacts/habitability_ranked.csv` | `data/processed/habitability_ranked.csv` | 409,223 bytes | `6f85758cc4d3d797638ce6bdda4806263670d11b328845166d47c5827d7c8d75` |

Original project history and authorship remain in Git:

- Pickle: added in commit `8d086ae` (“Add files via upload”, BINGI-KEERTHANA,
  2026-02-19); deleted in `a68ba57`; later restored in `ca9cf53`.
- CSV: created in `dc8a7fb`, updated in `0df985e` (BINGI-KEERTHANA,
  2026-02-19).
- The project's Apache License 2.0 text remains in the repository root
  `LICENSE`; the historical artifacts have their own scientific provenance and
  are not relicensed or asserted to be ground truth.

This quarantine is a working-tree relocation, not a Git history rewrite. The
active application still exposes the retired `/predict` endpoint only as an
HTTP 410 response and reports `legacy_model_loaded: false` from `/health`.

## Why the historical classifier is unsuitable

- The CSV contains only a `habitability_probability` column, with no planet
  identifiers or independently validated features/labels. It cannot serve as a
  reproducible scientific dataset for the current catalogue.
- The repository's own implementation notes and retired-endpoint message state
  that the historical 99% label accuracy was misleading and that the training
  labels and preprocessing were not independently valid. That figure measured
  reproduction of historical labels, not real-world habitability.
- The pickle is an opaque serialized Python object with an unsafe loading
  format; retaining it in an active runtime path invites accidental execution.
- The enhanced application uses transparent solar-reference screening and
  exploratory K-means clustering, neither of which predicts life or confirmed
  habitability. No legacy probability is used by the API, frontend, exports,
  tests, or exploratory ML report.

## Safe handling

- Do not add these files to the container build context or copy them into an
  image.
- Do not import, unpickle, or execute the legacy model. `utils.py` deliberately
  raises a `RuntimeError` from the old compatibility entry point.
- Preserve the hashes above if moving or archiving the bytes again.
- See `docs/data.md`, `docs/implementation.md`, and `SECURITY.md` for related
  provenance and security notes.
