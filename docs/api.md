# API v1
Same origin, JSON unless stated otherwise.
- GET / — application HTML
- GET /health or /api/v1/health — readiness/snapshot status
- GET /api/v1/planets?q=Kepler&page=1&size=24 — case-insensitive literal planet/host search, 1–100 page size
- GET /api/v1/planet?name=Kepler-186%20f — details, screening, provenance
- GET /api/v1/stats — catalogue counts, methods, years, coverage and provenance
- POST /api/v1/screen — JSON object, optional radius (Earth), mass (Earth), temperature (K), distance (AU), star_radius (solar), star_mass (solar), luminosity (solar), flux (Earth), albedo (0–1).
- GET /api/v1/model/info — snapshot-matched exploratory clustering report
- /predict — HTTP 410 historical endpoint retired; use screen instead.
400 invalid payload; 404 missing planet; 413 oversized body; 415 non-JSON; 500 unexpected error (generic client message).

Screening responses keep the existing `category`, `criteria`, `version`, `disclaimer`, `derived` and `uncertainty` fields and add `withheld` (`null` when screening completes). When screening is withheld, `withheld` contains `code`, `reasons`, `message` and `missing` (logical input names). Codes are `controversial_catalogue_entry`, `missing_measurements` and `unsupported_method_domain`; combined causes list multiple entries in `reasons` with `code` set to the primary reason. `controversial_catalogue_entry` means NASA Exoplanet Archive marks the planet's confirmation status as questioned in the published literature (`pl_controv_flag = 1`); it does not assert that measurements are invalid.
