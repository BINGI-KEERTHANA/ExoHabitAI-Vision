import hashlib, json, re, unittest
from app import app
from exohabit.catalog import BASE, load, planet_inputs, read_csv, screening_withheld
from exohabit.science import screen
class PlatformTests(unittest.TestCase):
    def setUp(self): self.c=app.test_client()
    def test_earth(self):
        s=screen(dict(radius=1,mass=1,temperature=5772,distance=1,star_mass=1,star_radius=1))
        self.assertAlmostEqual(s["derived"]["density_g_cm3"],5.514)
        self.assertAlmostEqual(s["derived"]["orbital_period_days"],365.25)
        self.assertAlmostEqual(s["derived"]["equilibrium_temperature_k"],254.56,places=1)
        self.assertEqual(s["category"],"Meets selected screening criteria")
    def test_no_data(self):self.assertIn("Insufficient",screen({})["category"])
    def test_outside_domain(self):self.assertIn("outside method domain",screen({"temperature":3000,"radius":1,"flux":1})["category"])
    def test_outside_criteria(self):self.assertIn("Outside selected",screen({"temperature":5772,"radius":10,"flux":1})["category"])
    def test_no_solar_defaults(self):self.assertIsNone(screen({"distance":1,"temperature":5772})["derived"]["incident_flux_earth"])
    def test_invalid(self):
        for data in [{"distance":0},{"radius":-1},{"mass":True},{"temperature":"nan"},{"flux":"inf"},[]]:
            with self.subTest(data=data):self.assertEqual(self.c.post("/api/v1/screen",json=data).status_code,400)
    def test_json_type(self):self.assertEqual(self.c.post("/api/v1/screen",data="bad").status_code,415)
    def test_bad_json(self):self.assertEqual(self.c.post("/api/v1/screen",data="{",content_type="application/json").status_code,400)
    def test_large(self):self.assertEqual(self.c.post("/api/v1/screen",json={"str":"x"*17000}).status_code,413)
    def test_legacy_retired(self):self.assertEqual(self.c.post("/predict",json={}).status_code,410)
    def test_cors(self):self.assertNotIn("Access-Control-Allow-Origin",self.c.get("/health",headers={"Origin":"https://example.com"}).headers)
    def test_headers(self):
        with self.c.get("/") as r: self.assertIn("Content-Security-Policy",r.headers)
    def test_health(self):self.assertFalse(self.c.get("/health").json["legacy_model_loaded"])
    def test_asset(self):
        with self.c.get("/assets/script.js") as r: self.assertEqual(r.status_code,200)
    def test_catalogue(self):
        r=self.c.get("/api/v1/planets?q=Kepler-186")
        self.assertEqual(r.status_code,200);self.assertTrue(r.json["items"])
        self.assertTrue(all("kepler-186" in x["pl_name"].lower() or "kepler-186" in x["hostname"].lower() for x in r.json["items"]))
    def test_pagination(self):
        self.assertEqual(len(self.c.get("/api/v1/planets?size=3").json["items"]),3)
        for suffix in ["page=0","size=101","page=nope"]:
            self.assertEqual(self.c.get("/api/v1/planets?"+suffix).status_code,400)
    def test_sql_literal(self):
        self.assertEqual(self.c.get("/api/v1/planets?q=%25").json["total"],0)
        self.assertEqual(self.c.get("/api/v1/planets?q=%27%20OR%201%3D1").json["total"],0)
    def test_detail(self):self.assertEqual(self.c.get("/api/v1/planet?name=Kepler-186%20f").status_code,200)
    def test_missing_planet(self):self.assertEqual(self.c.get("/api/v1/planet?name=missing").status_code,404)
    def test_catalogue_integrity(self):
        rows,meta=load()
        self.assertEqual(len(rows),meta["row_count"]);self.assertEqual(len({r["pl_name"] for r in rows}),len(rows))
        for row in rows:screen(planet_inputs(row))
    def test_duplicates(self):
        with self.assertRaises(ValueError):read_csv("pl_name,hostname,pl_rade,st_teff\na,b,1,5\na,b,1,5")
    def test_clusters(self):
        r=self.c.get("/api/v1/model/info").json
        self.assertEqual(sum(x["count"] for x in r["clusters"]),r["sample_count"])
        self.assertLessEqual(r["silhouette"],1)
    def test_year_formatting(self):
        script=(BASE/"frontend"/"script.js").read_text(encoding="utf-8")
        self.assertIn("const fmtYear=",script)
        self.assertIn("Math.trunc(Number(v))",script)
        self.assertIn("fmtYear(p.disc_year)",script)
        self.assertIn("Number(v.toPrecision(4)).toLocaleString()",script)
    def test_field_labels(self):
        script=(BASE/"frontend"/"script.js").read_text(encoding="utf-8")
        labels={"pl_bmasse":"Planet mass estimate","pl_eqt":"Equilibrium temperature","pl_insol":"Incident stellar flux","pl_orbper":"Orbital period","pl_orbsmax":"Orbital distance","pl_rade":"Planet radius","st_lum":"Stellar luminosity","st_mass":"Stellar mass","st_rad":"Stellar radius","st_teff":"Stellar effective temperature"}
        for key,label in labels.items(): self.assertIn(f'{key}:"{label}"',script)
        self.assertEqual(set(self.c.get("/api/v1/stats").json["coverage"]),set(labels))
    def test_favicon(self):
        with self.c.get("/") as r:
            html=r.get_data(as_text=True)
            self.assertIn('rel="icon"',html)
            self.assertIn('/favicon.svg',html)
            self.assertIn("img-src 'self' data:",r.headers["Content-Security-Policy"])
        with self.c.get("/favicon.svg") as r:
            self.assertEqual(r.status_code,200)
            self.assertTrue(r.content_type.startswith("image/svg+xml"))
            svg=r.get_data(as_text=True)
            self.assertIn("<svg",svg)
            self.assertNotIn("<image",svg)
            self.assertNotIn("href=",svg)
            self.assertNotIn("url(",svg)
        with self.c.get("/favicon.ico") as r:
            self.assertIn(r.status_code, (200,204))
    def test_mobile_stats_css(self):
        css=(BASE/"frontend"/"style.css").read_text(encoding="utf-8")
        self.assertIn("@media(max-width:480px){.stats{grid-template-columns:1fr;gap:.4rem}.stats strong{white-space:nowrap}}",css)
    def test_controversial_withheld_detail(self):
        r=self.c.get("/api/v1/planet?name=Kepler-186%20f")
        self.assertEqual(r.status_code,200)
        p=r.json["planet"];s=r.json["screening"]
        self.assertEqual(p["pl_controv_flag"],1.0)
        self.assertEqual(p["pl_rade"],1.17)
        self.assertEqual(p["pl_radeerr1"],0.08);self.assertEqual(p["pl_radeerr2"],-0.08)
        self.assertEqual(p["pl_insol"],0.3);self.assertEqual(p["st_teff"],3755.0)
        self.assertIn("Torres et al. 2015",p["pl_refname"])
        self.assertEqual(s["category"],"Insufficient data or outside method domain")
        self.assertEqual(s["version"],"solar-flux-screen-v1")
        self.assertEqual(s["disclaimer"],"Screening is not evidence of life or confirmed habitability. Atmospheric conditions are unknown.")
        self.assertTrue(all(c["result"] is None for c in s["criteria"]))
        w=s["withheld"]
        self.assertEqual(w["code"],"controversial_catalogue_entry")
        self.assertEqual(w["reasons"],["controversial_catalogue_entry"])
        self.assertEqual(w["missing"],[])
        self.assertIn("confirmation status",w["message"])
        self.assertIn("questioned in the published literature",w["message"])
        self.assertIn("pl_controv_flag = 1",w["message"])
        self.assertIn("not asserted to be invalid",w["message"])
        self.assertIn("not a habitability or life assessment",w["message"])
    def test_catalogue_withheld_helper(self):
        rows,_=load()
        controversial=[r for r in rows if r.get("pl_controv_flag")==1]
        self.assertTrue(controversial)
        for row in controversial:
            w=screening_withheld(row)
            self.assertEqual(w["code"],"controversial_catalogue_entry")
            s=screen(planet_inputs(row),withheld=w)
            self.assertEqual(s["withheld"]["code"],"controversial_catalogue_entry")
            self.assertEqual(s["withheld"]["missing"],[])
        self.assertIsNone(screening_withheld(next(r for r in rows if r.get("pl_controv_flag")!=1)))
    def test_non_controversial_screened_not_withheld(self):
        r=self.c.get("/api/v1/planet?name=55%20Cnc%20e")
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json["planet"]["pl_controv_flag"],0.0)
        self.assertEqual(r.json["screening"]["category"],"Outside selected screening criteria")
        self.assertIsNone(r.json["screening"]["withheld"])
    def test_missing_measurements_withheld(self):
        s=self.c.post("/api/v1/screen",json={}).json
        self.assertEqual(s["category"],"Insufficient data or outside method domain")
        w=s["withheld"]
        self.assertEqual(w["code"],"missing_measurements")
        self.assertEqual(w["reasons"],["missing_measurements"])
        self.assertEqual(w["missing"],["temperature","radius","flux"])
        self.assertIn("missing or cannot be treated as exact values",w["message"])
        r=self.c.get("/api/v1/planet?name=14%20Her%20b")
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json["planet"]["pl_controv_flag"],0.0)
        w=r.json["screening"]["withheld"]
        self.assertEqual(w["code"],"missing_measurements")
        self.assertEqual(w["missing"],["temperature","radius","flux"])
        self.assertEqual(r.json["planet"]["pl_orbsmax"],2.839)
    def test_unsupported_domain_withheld(self):
        s=self.c.post("/api/v1/screen",json={"temperature":3000,"radius":1,"flux":1}).json
        self.assertEqual(s["category"],"Insufficient data or outside method domain")
        w=s["withheld"]
        self.assertEqual(w["code"],"unsupported_method_domain")
        self.assertEqual(w["reasons"],["unsupported_method_domain"])
        self.assertEqual(w["missing"],[])
        self.assertIn("5000–6000 K",w["message"])
        self.assertIn("3000 K",w["message"])
        r=self.c.get("/api/v1/planet?name=Kepler-442%20b")
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json["planet"]["pl_controv_flag"],0.0)
        w=r.json["screening"]["withheld"]
        self.assertEqual(w["code"],"unsupported_method_domain")
        self.assertEqual(w["reasons"],["unsupported_method_domain"])
        self.assertEqual(w["missing"],[])
        combined=self.c.post("/api/v1/screen",json={"temperature":3000,"radius":1}).json["withheld"]
        self.assertEqual(combined["code"],"unsupported_method_domain")
        self.assertEqual(combined["reasons"],["unsupported_method_domain","missing_measurements"])
        self.assertEqual(combined["missing"],["flux"])
        self.assertIn("incident stellar flux",combined["message"])
    def test_earth_screening_not_withheld_and_unchanged(self):
        s=screen(dict(radius=1,mass=1,temperature=5772,distance=1,star_mass=1,star_radius=1))
        self.assertIsNone(s["withheld"])
        self.assertEqual(s["category"],"Meets selected screening criteria")
        self.assertAlmostEqual(s["derived"]["density_g_cm3"],5.514)
        self.assertAlmostEqual(s["derived"]["orbital_period_days"],365.25)
        self.assertAlmostEqual(s["derived"]["equilibrium_temperature_k"],254.56,places=1)
        self.assertEqual(s["criteria"][1]["detail"],"Illustrative 0.36–1.11 Earth-flux window; not a universal habitable zone")
    def test_frontend_displays_withheld_reason(self):
        script=(BASE/"frontend"/"script.js").read_text(encoding="utf-8")
        self.assertIn("result.withheld",script)
        self.assertIn("withheldLabels",script)
        self.assertIn("Why screening is withheld",script)
        self.assertIn("w.message",script)
    def test_container_runtime_pinned_and_matches_runtime(self):
        containerfile=(BASE/"Containerfile").read_text(encoding="utf-8")
        runtime=(BASE/"runtime.txt").read_text(encoding="utf-8").strip()
        self.assertEqual(runtime,"python-3.12.16")
        match=re.search(r"^FROM python:(\d+\.\d+\.\d+)-slim@sha256:([0-9a-f]{64})$",containerfile,re.M)
        self.assertIsNotNone(match)
        self.assertEqual("python-"+match.group(1),runtime)
        self.assertEqual(match.group(2),"d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14")
        self.assertNotRegex(containerfile,r"^FROM python:\d+\.\d+(?:\.\d+)?-slim\s*$")
    def test_dockerignore_excludes_dev_and_legacy_but_keeps_runtime_assets(self):
        ignore=BASE/".dockerignore"
        self.assertTrue(ignore.is_file())
        lines={line.strip() for line in ignore.read_text(encoding="utf-8").splitlines() if line.strip() and not line.strip().startswith("#")}
        for excluded in (".git",".venv","legacy","models","data/processed","tests","docs"):
            self.assertTrue(excluded in lines or excluded+"/" in lines or f"**/{excluded}" in lines or f"**/{excluded}/" in lines, excluded)
        for pattern in ("__pycache__/","**/__pycache__/","*.py[cod]","**/*.py[cod]"):
            self.assertIn(pattern,lines)
        for asset in ("requirements-lock.txt","app.py","utils.py","exohabit","frontend","data/snapshot","scripts/refresh_catalog.py"):
            parts=asset.split("/")
            for i in range(1,len(parts)+1):
                self.assertNotIn("/".join(parts[:i]),lines)
        self.assertNotIn("*",lines);self.assertNotIn("**",lines)
    def test_container_healthcheck_nonroot_and_runtime_hygiene(self):
        containerfile=(BASE/"Containerfile").read_text(encoding="utf-8")
        self.assertIn("HEALTHCHECK",containerfile)
        self.assertIn("urllib.request.urlopen('http://127.0.0.1:8000/health'",containerfile)
        self.assertIn("USER exo",containerfile)
        self.assertNotIn("USER root",containerfile)
        self.assertIn('"gunicorn","app:app"',containerfile)
        self.assertIn('"--workers","2"',containerfile)
        self.assertIn("COPY --chown=exo:exo data/snapshot ./data/snapshot",containerfile)
        self.assertNotRegex(containerfile,r"COPY\s+.*(?:models|data/processed|legacy)")
        self.assertNotIn("COPY . .",containerfile)
    def test_legacy_artifacts_quarantined_with_hashes_and_warning(self):
        readme = (BASE/"legacy/README.md").read_text(encoding="utf-8")
        self.assertIn("Do not deserialize", readme)
        self.assertIn("never unpickle", readme.lower())
        self.assertIn("HTTP 410", readme)
        manifest_path = BASE/"legacy/manifest.json"
        self.assertTrue(manifest_path.is_file())
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        self.assertEqual(manifest.get("status"), "quarantined-excluded-from-release-tree")
        cases = {
            "logistic_regression_final.pkl": {
                "size": 3409,
                "sha256": "51aa33d50a9e4a17ddcdef40138b7805a5e8b3a122dabc2ed8ed41de6556ed94",
                "original": "models/logistic_regression_final.pkl",
            },
            "habitability_ranked.csv": {
                "size": 409223,
                "sha256": "6f85758cc4d3d797638ce6bdda4806263670d11b328845166d47c5827d7c8d75",
                "original": "data/processed/habitability_ranked.csv",
            },
        }
        by_name = {a["name"]: a for a in manifest.get("artifacts", [])}
        for name, expected in cases.items():
            self.assertIn(name, by_name)
            entry = by_name[name]
            self.assertEqual(entry["size_bytes"], expected["size"])
            self.assertEqual(entry["sha256"], expected["sha256"])
            self.assertEqual(entry["original_path"], expected["original"])
            self.assertIs(entry["present_in_release_tree"], False)
            self.assertIn(expected["sha256"], readme)
            self.assertIn(expected["original"], readme)
        # Quarantined binaries must not be in active runtime paths.
        self.assertFalse((BASE/"models/logistic_regression_final.pkl").exists())
        self.assertFalse((BASE/"data/processed/habitability_ranked.csv").exists())
        # Runtime must not load legacy model.
        health = self.c.get("/api/v1/health").json
        self.assertIs(health["legacy_model_loaded"], False)

    def test_phase42_homepage_hero_foundation(self):
        dist = BASE / "frontend" / "dist" / "index.html"
        self.assertTrue(dist.is_file())
        html = dist.read_text(encoding="utf-8")
        self.assertIn('/assets/', html)
        self.assertNotRegex(html, r'src="https?://')
        # built assets exist and are local
        assets = list((BASE / "frontend" / "dist" / "assets").glob("*"))
        self.assertTrue(any(a.suffix == '.js' for a in assets))
        self.assertTrue(any(a.suffix == '.css' for a in assets))
        # hero source markers
        main = (BASE / "frontend" / "src" / "main.ts").read_text(encoding="utf-8")
        for marker in ("Explore Worlds Beyond Our Solar System", "Explore Exoplanets", "Scientific Screening", "hero-canvas", "Artistic impression", "Pause", "Reset view", "prefers-reduced-motion", "requestIdleCallback", "import(\"./three/hero\")"):
            self.assertIn(marker, main)
        hero = (BASE / "frontend" / "src" / "three" / "hero.ts").read_text(encoding="utf-8")
        for marker in ("WebGLRenderer", "dispose()", "webglcontextlost", "prefers-reduced-motion", "ResizeObserver", "setPixelRatio"):
            self.assertIn(marker, hero)

    def test_phase42_three_dependency_declared(self):
        pkg = json.loads((BASE / "frontend" / "package.json").read_text(encoding="utf-8"))
        deps = pkg.get("dependencies", {})
        dev = pkg.get("devDependencies", {})
        self.assertIn("three", deps)
        self.assertIn("@types/three", dev)
        lock = (BASE / "frontend" / "package-lock.json").read_text(encoding="utf-8")
        self.assertIn('"three"', lock)

    def test_phase422_screening_request_sends_json_content_type(self):
        src = (BASE / "frontend" / "src" / "api" / "client.ts").read_text(encoding="utf-8")
        self.assertIn('Content-Type', src)
        self.assertIn('application/json', src)
        self.assertIn('Accept', src)
        # friendly network/server handling
        self.assertIn('Could not connect', src)

    def test_phase422_screening_ui_is_user_friendly(self):
        main = (BASE / "frontend" / "src" / "main.ts").read_text(encoding="utf-8")
        for marker in (
            "Load Earth example", "Run screening", "Clear values",
            "Leave unknown fields blank", "plain-English explanations", "Technical details (for developers/researchers)",
            "Export result JSON", "Check-by-check results", "Calculated physical values",
            "Screening withheld", "Matches the selected Earth-like screening checks",
            "Artistic impression"  # homepage preserved
        ):
            self.assertIn(marker, main)
        # raw field names should not be the primary measurement labels in detail view
        self.assertIn("Planet radius (Earth radii)", main)
        self.assertIn("Starlight received (Earth = 1)", main)
        self.assertIn("Measurement uncertainty (when reported)", main)

    def test_phase422_screening_contract_accepts_json_and_rejects_plain_text(self):
        # root cause regression: server requires JSON content type; client must send it
        r = self.c.post("/api/v1/screen", data='{"radius":1}', content_type="text/plain")
        self.assertEqual(r.status_code, 415)
        self.assertEqual(r.json["error"], "Expected application/json")
        r2 = self.c.post("/api/v1/screen", json={"radius":1,"mass":1,"temperature":5772,"distance":1,"star_radius":1,"star_mass":1,"albedo":0.3})
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json["category"], "Meets selected screening criteria")
    def test_legacy_guard_and_retired_endpoint_remain_safe(self):
        from utils import load_model
        with self.assertRaises(RuntimeError):load_model()
        for method in (self.c.get,self.c.post):
            r=method("/predict",json={})
            self.assertEqual(r.status_code,410)
            self.assertEqual(r.json["replacement"],"/api/v1/screen")
        self.assertFalse(self.c.get("/health").json["legacy_model_loaded"])
        runtime_files=[BASE/"app.py",BASE/"utils.py",BASE/"exohabit"/"catalog.py",BASE/"exohabit"/"science.py"]
        for path in runtime_files:
            text=path.read_text(encoding="utf-8")
            self.assertNotIn("pickle.load",text)
            self.assertNotIn("joblib.load",text)
    def test_spa_routes_and_unknown_404(self):
        for route in ("/","/explore","/screening","/analytics","/methodology"):
            with self.c.get(route) as r:
                self.assertEqual(r.status_code,200)
                self.assertIn("text/html",r.content_type)
                self.assertIn("Content-Security-Policy",r.headers)
                body=r.get_data(as_text=True)
                self.assertIn("/favicon.svg",body)
                self.assertIn('id="app"',body)
        with self.c.get("/no-such-route") as r:
            self.assertEqual(r.status_code,404)
            self.assertEqual(r.json["error"],"Not found")
        with self.c.get("/api/v1/nope") as r:
            self.assertEqual(r.status_code,404)
    def test_frontend_build_artifacts_present(self):
        dist=BASE/"frontend"/"dist"/"index.html"
        self.assertTrue(dist.is_file())
        html=dist.read_text(encoding="utf-8")
        self.assertIn('/favicon.svg',html)
        self.assertNotRegex(html,r'src="https?://')
        self.assertNotRegex(html,r'href="https?://(?!exoplanetarchive|arxiv|github)')
        self.assertIn("/assets/",html)
        assets=BASE/"frontend"/"dist"/"assets"
        self.assertTrue(any(p.suffix==".js" for p in assets.iterdir()))
        self.assertTrue(any(p.suffix==".css" for p in assets.iterdir()))
    def test_frontend_source_scaffold_present(self):
        pkg=json.loads((BASE/"frontend"/"package.json").read_text())
        self.assertEqual(pkg["name"],"exohabitai-vision-frontend")
        self.assertIn("typescript",pkg["devDependencies"])
        self.assertIn("vite",pkg["devDependencies"])
        self.assertTrue((BASE/"frontend"/"tsconfig.json").is_file())
        self.assertTrue((BASE/"frontend"/"vite.config.ts").is_file())
        self.assertTrue((BASE/"frontend"/"src"/"main.ts").is_file())
        self.assertTrue((BASE/"frontend"/"src"/"api"/"client.ts").is_file())
    def test_api_contracts_unchanged_after_frontend_migration(self):
        health=self.c.get("/health").json
        self.assertEqual(health["status"],"ok")
        self.assertFalse(health["legacy_model_loaded"])
        self.assertEqual(health["catalogue_rows"],6488)
        stats=self.c.get("/api/v1/stats").json
        self.assertEqual(stats["total"],6488)
        self.assertIn("coverage",stats)
        planets=self.c.get("/api/v1/planets?q=Kepler-186&page=1&size=12").json
        self.assertIn("items",planets);self.assertIn("total",planets)
        self.assertEqual(planets["page"],1);self.assertEqual(planets["size"],12)
    def test_phase43_server_side_filters_full_catalogue(self):
        # method filter across whole catalogue
        r=self.c.get('/api/v1/planets?method=Transit&size=1')
        self.assertEqual(r.status_code,200)
        self.assertGreater(r.json['total'],4000)
        # year range
        r=self.c.get('/api/v1/planets?year_min=2014&year_max=2014&size=1')
        self.assertEqual(r.status_code,200); self.assertGreater(r.json['total'],100)
        # radius range
        r=self.c.get('/api/v1/planets?radius_min=0.8&radius_max=1.2&size=100')
        self.assertEqual(r.status_code,200)
        for p in r.json['items']:
            self.assertIsNotNone(p['pl_rade']); self.assertGreaterEqual(p['pl_rade'],0.8); self.assertLessEqual(p['pl_rade'],1.2)
        # host filter for orbital explorer/system view
        r=self.c.get('/api/v1/planets?host=TRAPPIST-1&size=100&sort=distance&order=asc')
        self.assertEqual(r.status_code,200); self.assertEqual(r.json['total'],7)
        names=[p['pl_name'] for p in r.json['items']]
        self.assertIn('TRAPPIST-1 b', names); self.assertIn('TRAPPIST-1 e', names)
        # combined filters
        r=self.c.get('/api/v1/planets?method=Transit&year_min=2016&year_max=2016&size=1')
        self.assertEqual(r.status_code,200); self.assertGreater(r.json['total'],0)
        # sort
        r=self.c.get('/api/v1/planets?sort=radius&order=desc&size=5')
        self.assertEqual(r.status_code,200)
        radii=[p['pl_rade'] for p in r.json['items'] if p['pl_rade'] is not None]
        self.assertEqual(radii, sorted(radii, reverse=True))
        # backward compatible existing params still work
        r=self.c.get('/api/v1/planets?q=Kepler-186&page=1&size=12')
        self.assertEqual(r.status_code,200); self.assertTrue(r.json['total']>=1)
    def test_phase43_filter_validation(self):
        for bad in ['sort=bad','order=sideways','year_min=nope','radius_min=-1','mass_max=inf','period_min=nan']:
            with self.subTest(bad=bad):
                r=self.c.get('/api/v1/planets?'+bad)
                self.assertEqual(r.status_code,400)
        # unknown extra params ignored safely (backward compat)
        r=self.c.get('/api/v1/planets?unknown_param=x&page=1&size=1')
        self.assertEqual(r.status_code,200)
    def test_phase43_explorer_ui_markers(self):
        main=(BASE/'frontend'/'src'/'main.ts').read_text(encoding='utf-8')
        for marker in ('Filters and sorting','Apply filters','Reset filters','Discovery method','Orbital distance min','Table view','Card view','No planets match these filters','full catalogue filter applied','mountPlanetViewerFor','mountOrbitViewerFor','host: host'):
            self.assertIn(marker, main)
        self.assertIn('planetViewer', main)
        self.assertIn('orbitViewer', main)
    def test_phase44_earth_comparison_markers_and_earth_reference(self):
        main=(BASE/'frontend'/'src'/'main.ts').read_text(encoding='utf-8')
        for marker in ('Compare with Earth','mountEarthComparison','compareViewer','Your scenario','Side-by-side 3D view (illustrative)'):
            self.assertIn(marker, main)
        cmp=(BASE/'frontend'/'src'/'ui'/'compare.ts').read_text(encoding='utf-8')
        for marker in ('Earth vs','equilibrium estimate (255 K)',"not Earth's actual surface temperature",'unknown (not zero)','Missing values are shown as unknown'):
            self.assertIn(marker, cmp)
        earth=(BASE/'frontend'/'src'/'utils'/'earth.ts').read_text(encoding='utf-8')
        self.assertIn('value: 255', earth)
        self.assertIn('value: 5.514', earth)
        self.assertIn('value: 365.25', earth)
    def test_phase44_earth_reference_screening_unchanged(self):
        # API contract unchanged
        r=self.c.post('/api/v1/screen', json={"radius":1,"mass":1,"temperature":5772,"distance":1,"star_radius":1,"star_mass":1,"albedo":0.3})
        self.assertEqual(r.status_code,200)
        s=r.json
        self.assertEqual(s['category'],'Meets selected screening criteria')
        self.assertAlmostEqual(s['derived']['density_g_cm3'],5.514,places=3)
        self.assertAlmostEqual(s['derived']['orbital_period_days'],365.25,places=2)
        self.assertAlmostEqual(s['derived']['equilibrium_temperature_k'],254.56,places=1)
        self.assertIsNone(s['withheld'])

    def test_phase45_stats_has_methods_by_year_and_consistent_totals(self):
        r = self.c.get('/api/v1/stats')
        s = r.json
        self.assertEqual(r.status_code, 200)
        self.assertIn('methods_by_year', s)
        self.assertEqual(sum(s['methods'].values()), s['total'])
        self.assertEqual(sum(s['years'].values()), s['total'])
        # methods_by_year sums per year should match years counts
        for year, count in s['years'].items():
            self.assertIn(year, s['methods_by_year'])
            self.assertEqual(sum(s['methods_by_year'][year].values()), count)

    def test_phase45_scatter_endpoint_validation_and_filter(self):
        r = self.c.get('/api/v1/analytics/scatter?x=pl_rade&y=pl_bmasse&limit=5')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json['x'], 'pl_rade')
        self.assertEqual(r.json['y'], 'pl_bmasse')
        self.assertLessEqual(r.json['count'], 5)
        self.assertGreater(r.json['total'], 0)
        for p in r.json['points']:
            self.assertIsInstance(p['name'], str)
            self.assertIsInstance(p['x'], (int, float))
            self.assertIsInstance(p['y'], (int, float))
        # method filter
        r2 = self.c.get('/api/v1/analytics/scatter?x=pl_rade&y=pl_bmasse&method=Transit&limit=5')
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json['method'], 'Transit')
        # invalid
        self.assertEqual(self.c.get('/api/v1/analytics/scatter?x=bad&y=pl_bmasse').status_code, 400)
        self.assertEqual(self.c.get('/api/v1/analytics/scatter?x=pl_rade&y=pl_rade').status_code, 400)

    def test_phase45_analytics_ui_and_ml_integrity(self):
        main=(BASE/'frontend'/'src'/'main.ts').read_text(encoding='utf-8')
        for marker in ('Discovery methods (DEF-03)', 'Discovery timeline', 'Planetary property analytics', 'Data completeness', 'Machine learning (exploratory)', 'not a habitability classifier', 'Per-planet cluster assignment IDs are not stored', 'scatter-method'):
            self.assertIn(marker, main)
        # ML artifact integrity (unchanged)
        info = json.loads((BASE/'data'/'snapshot'/'clusters.json').read_text())
        self.assertEqual(info['sample_count'], 836)
        self.assertAlmostEqual(info['silhouette'], 0.3849, places=4)
        sizes = sorted([c['count'] for c in info['clusters']])
        self.assertEqual(sizes, [83, 170, 255, 328])
        self.assertEqual(info['features'], ['pl_rade','pl_orbper','pl_insol'])

    def test_phase43_representative_catalogue_entries(self):
        # Kepler-186 f controversial withheld preserved
        r=self.c.get('/api/v1/planet?name=Kepler-186%20f')
        self.assertEqual(r.status_code,200)
        p=r.json['planet']; s=r.json['screening']
        self.assertEqual(p['pl_controv_flag'],1.0)
        self.assertEqual(s['withheld']['code'],'controversial_catalogue_entry')
        # Proxima Cen b exists, not controversial (withheld may be domain-related by rule)
        r=self.c.get('/api/v1/planet?name=Proxima%20Cen%20b')
        self.assertEqual(r.status_code,200)
        p=r.json['planet']; s=r.json['screening']
        self.assertEqual(p['pl_controv_flag'],0.0)
        self.assertIsNotNone(p['hostname'])
        # TRAPPIST-1 system host filter returns multiple planets
        r=self.c.get('/api/v1/planets?host=TRAPPIST-1&size=100&sort=distance&order=asc')
        self.assertEqual(r.status_code,200); self.assertEqual(r.json['total'],7)
        names=[x['pl_name'] for x in r.json['items']]
        self.assertTrue(all(n.startswith('TRAPPIST-1') for n in names))
        # missing orbital measurements case: planet exists but some fields may be null
        r=self.c.get('/api/v1/planet?name=TRAPPIST-1%20e')
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json['planet']['hostname'],'TRAPPIST-1')

    def test_phase52_missing_dataset_returns_actionable_503(self):
        from unittest import mock
        from app import create_app
        with mock.patch('app.load', side_effect=FileNotFoundError('missing snapshot')):
            a = create_app(); c=a.test_client()
            h=c.get('/api/v1/health')
            self.assertEqual(h.status_code,200)
            self.assertEqual(h.json['status'],'degraded')
            self.assertFalse(h.json['ready'])
            self.assertIn('refresh_catalog.py', h.json['error'])
            s=c.get('/api/v1/stats')
            self.assertEqual(s.status_code,503)
            self.assertIn('setup', s.json)
            # screening should still work without catalogue
            r=c.post('/api/v1/screen', json={"radius":1,"mass":1,"temperature":5772,"distance":1,"star_radius":1,"star_mass":1,"albedo":0.3})
            self.assertEqual(r.status_code,200)
            self.assertEqual(r.json['category'],'Meets selected screening criteria')

    def test_phase52_refresh_script_exists_and_publish_is_safe(self):
        script = (BASE/'scripts'/'refresh_catalog.py').read_text()
        self.assertIn('never overwrites', script.lower())
        self.assertIn('retries', script.lower())
        self.assertIn('sha256', script.lower())
        self.assertIn('Christiansen', script)
        # publish refuses overwrite
        from exohabit.catalog import publish
        import tempfile, pathlib
        with tempfile.TemporaryDirectory() as td:
            p=pathlib.Path(td)/'planets.csv'
            p.write_text('x')
            try:
                publish([], {'source':'t'}, p)
                self.fail('expected FileExistsError')
            except FileExistsError:
                pass

    def test_phase55_rate_limit_and_proxy_header_safety(self):
        import os
        from unittest import mock
        from app import create_app
        with mock.patch.dict(os.environ, {'RATE_LIMIT_MAX_REQUESTS':'2','RATE_LIMIT_WINDOW_SECONDS':'60','TRUST_PROXY_HEADERS':'0'}):
            a=create_app(); c=a.test_client()
            self.assertEqual(c.get('/api/v1/health').status_code,200)
            self.assertEqual(c.get('/api/v1/health').status_code,200)
            self.assertEqual(c.get('/api/v1/health').status_code,200)  # health exempt
            r1=c.get('/api/v1/stats')
            r2=c.get('/api/v1/stats')
            r3=c.get('/api/v1/stats')
            self.assertEqual(r1.status_code,200)
            self.assertEqual(r2.status_code,200)
            self.assertEqual(r3.status_code,429)
            self.assertIn('Rate limit', r3.json['error'])

    def test_phase55_container_default_no_auto_download(self):
        container=(BASE/'Containerfile').read_text()
        docker=(BASE/'Dockerfile').read_text()
        for text in (container,docker):
            self.assertIn('ARG DOWNLOAD_NASA_SNAPSHOT=0', text)
            self.assertIn('DOWNLOAD_NASA_SNAPSHOT" = "1"', text)
            self.assertIn('Do not commit downloaded snapshot artifacts to git.', text)
if __name__=="__main__":unittest.main()
