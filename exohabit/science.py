"""Explainable educational screening; no probability of life."""
import math
VERSION = "solar-flux-screen-v1"
DISCLAIMER = "Screening is not evidence of life or confirmed habitability. Atmospheric conditions are unknown."
FIELDS = {"radius": (0.0001, 1000), "mass": (0.000001, 1000000),
          "temperature": (1, 1000000), "distance": (0.000001, 1000000),
          "star_radius": (0.00001, 100000), "star_mass": (0.0001, 100000),
          "luminosity": (1e-12, 1e12), "flux": (1e-12, 1e15), "albedo": (0, 1)}
def validate(data):
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object.")
    result = {}
    for key, (lo, hi) in FIELDS.items():
        val = data.get(key)
        if val is None or val == "":
            continue
        if isinstance(val, bool):
            raise ValueError(f"{key} must be numeric.")
        try:
            val = float(val)
        except (TypeError, ValueError, OverflowError):
            raise ValueError(f"{key} must be numeric.") from None
        if not math.isfinite(val) or not lo <= val <= hi:
            raise ValueError(f"{key} outside supported range ({lo}–{hi}).")
        result[key] = val
    return result

def screen(data, *, withheld=None):
    v = validate(data)
    r, m, t, a = (v.get(k) for k in ("radius","mass","temperature","distance"))
    sr, sm, lum, flux = (v.get(k) for k in ("star_radius","star_mass","luminosity","flux"))
    source = "catalogue incident flux" if flux is not None else None
    if lum is None and sr is not None and t is not None:
        lum = sr**2 * (t/5772)**4
    if flux is None and lum is not None and a is not None:
        flux = lum/a**2
        source = "luminosity / orbital distance squared"
    albedo = v.get("albedo", 0.3)
    density = 5.514*m/r**3 if m is not None and r is not None else None
    period = 365.25*math.sqrt(a**3/sm) if a is not None and sm is not None else None
    eqt = 278.3*(flux*(1-albedo))**0.25 if flux is not None else None
    # Deliberately simple solar-reference window, NOT a temperature-dependent HZ model.
    in_domain = t is not None and 5000 <= t <= 6000
    tests = [
        {"name":"Solar-like temperature domain", "result":None if t is None else in_domain, "detail":"5000–6000 K; educational solar-reference screening only"},
        {"name":"Earth-like incident flux window", "result":None if flux is None or not in_domain else 0.36 <= flux <= 1.11,
         "detail":"Illustrative 0.36–1.11 Earth-flux window; not a universal habitable zone"},
        {"name":"Small-planet radius window", "result":None if r is None else 0.5 <= r <= 1.8, "detail":"Illustrative radius 0.5–1.8 Earth radii; not a composition measurement"}
    ]
    if not in_domain or any(c["result"] is None for c in tests):
        category = "Insufficient data or outside method domain"
    elif all(c["result"] for c in tests):
        category = "Meets selected screening criteria"
    else:
        category = "Outside selected screening criteria"
    if withheld is None and category == "Insufficient data or outside method domain":
        missing = []
        if t is None: missing.append("temperature")
        if r is None: missing.append("radius")
        if flux is None: missing.append("flux")
        reasons = []
        if t is not None and not in_domain: reasons.append("unsupported_method_domain")
        if missing: reasons.append("missing_measurements")
        if not reasons: reasons.append("missing_measurements")
        parts = []
        if "unsupported_method_domain" in reasons:
            parts.append(f"stellar effective temperature ({t:g} K) is outside the supported 5000–6000 K educational solar-reference domain")
        if "missing_measurements" in reasons:
            labels = {"temperature":"stellar effective temperature","radius":"planet radius","flux":"incident stellar flux"}
            detail = "required screening measurements are missing or cannot be treated as exact values"
            if missing: detail += ": " + ", ".join(labels[k] for k in missing)
            parts.append(detail)
        withheld = {"code":reasons[0],"reasons":reasons,
                    "message":"Screening withheld: "+"; ".join(parts)+". This abstention is not a habitability or life assessment.",
                    "missing":missing}
    return {"category":category,"criteria":tests,"version":VERSION,"disclaimer":DISCLAIMER,
            "derived":{"stellar_luminosity_solar":lum,"incident_flux_earth":flux,
                       "flux_source":source,"equilibrium_temperature_k":eqt,
                       "density_g_cm3":density,"orbital_period_days":period,"assumed_albedo":albedo},
            "uncertainty":"No uncertainty propagation in v1; measurement errors remain available in catalogue.",
            "withheld":withheld}
