"""Single-origin Flask application. Never loads the historical pickle."""
import json, math, os, pathlib, threading, time
from collections import defaultdict, deque
from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException
from exohabit.catalog import load, create_db, stats, planet_inputs, screening_withheld
from exohabit.science import screen, DISCLAIMER, VERSION
BASE=pathlib.Path(__file__).resolve().parent
FRONTEND=BASE/"frontend"
DIST=FRONTEND/"dist"
KNOWN_ROUTES={"/","/explore","/screening","/analytics","/methodology"}
DATA_SETUP_MSG = (
    "NASA snapshot data is not installed. Run: "
    "python scripts/refresh_catalog.py data/snapshot/planets.csv "
    "(then place/keep the generated planets.json alongside it as created). "
    "See README.md for full setup. No data is downloaded automatically."
)
def create_app():
    app=Flask(__name__,static_folder=None)
    app.config.update(MAX_CONTENT_LENGTH=16384)
    # Minimal in-memory rate limit (per IP). Suitable for small public demo.
    rl_window=max(1,int(os.environ.get('RATE_LIMIT_WINDOW_SECONDS','60')))
    rl_max=max(1,int(os.environ.get('RATE_LIMIT_MAX_REQUESTS','120')))
    rl_max_keys=max(256,int(os.environ.get('RATE_LIMIT_MAX_KEYS','4096')))
    trust_proxy=os.environ.get('TRUST_PROXY_HEADERS','0')=='1'
    rl={}; rl_lock=threading.Lock()
    @app.before_request
    def _rate_limit():
        if request.path in ('/health','/api/v1/health'):
            return None
        if trust_proxy:
            xff=request.headers.get('X-Forwarded-For','')
            ip=(xff.split(',')[0].strip() if xff else request.remote_addr) or 'unknown'
        else:
            ip=request.remote_addr or 'unknown'
        now=time.time()
        with rl_lock:
            # Opportunistic bounded cleanup to avoid unbounded memory growth.
            if len(rl) > rl_max_keys:
                cutoff=now-rl_window
                stale=[k for k,q in rl.items() if not q or q[-1] < cutoff]
                for k in stale:
                    rl.pop(k,None)
                if len(rl) > rl_max_keys:
                    # Drop oldest buckets (best-effort) when still over cap.
                    for k in list(rl.keys())[:len(rl)-rl_max_keys]:
                        rl.pop(k,None)
            q=rl.get(ip)
            if q is None:
                q=deque(); rl[ip]=q
            cutoff=now-rl_window
            while q and q[0] < cutoff: q.popleft()
            if len(q) >= rl_max:
                return jsonify(error='Rate limit exceeded. Please try again later.'), 429
            q.append(now)
        return None
    data_error=None
    rows=[]; meta={"source":"NASA Exoplanet Archive","source_date":None,"sha256":"","row_count":0}
    db=None; summary={"total":0,"hosts":0,"methods":{},"years":{},"methods_by_year":{},"coverage":{}}
    try:
        rows,meta=load()
        db=create_db(rows);lock=threading.Lock()
        summary=stats(rows)
    except FileNotFoundError as e:
        data_error=DATA_SETUP_MSG
        lock=threading.Lock()
    except Exception as e:
        data_error=f"Data load failed: {e}. " + DATA_SETUP_MSG
        lock=threading.Lock()
    def require_data():
        if data_error:
            return jsonify(error=data_error, setup="scripts/refresh_catalog.py", status="data_missing"),503
        return None
    def frontend_index():
        root=DIST if (DIST/"index.html").is_file() else FRONTEND
        return send_from_directory(root,"index.html")
    def lookup(name):
        if db is None: return None
        with lock:
            r=db.execute("select body from planets where name=?",(name,)).fetchone()
        return json.loads(r["body"]) if r else None
    @app.after_request
    def secure(response):
        response.headers["X-Content-Type-Options"]="nosniff"
        response.headers["Referrer-Policy"]="no-referrer"
        response.headers["X-Frame-Options"]="DENY"
        response.headers["Content-Security-Policy"]="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
        return response
    @app.errorhandler(HTTPException)
    def http_error(e): return jsonify(error=e.description),e.code
    @app.errorhandler(ValueError)
    def invalid(e): return jsonify(error=str(e)),400
    @app.errorhandler(Exception)
    def unexpected(e):
        app.logger.exception("Unexpected request error")
        return jsonify(error="Unexpected server error."),500
    @app.get("/")
    def home():return frontend_index()
    @app.get("/assets/<path:name>")
    def assets(name):
        if (DIST/"assets"/name).is_file():
            return send_from_directory(DIST/"assets",name)
        return send_from_directory(FRONTEND,name)
    @app.get("/favicon.svg")
    def favicon():
        for root in (DIST, FRONTEND/"public", FRONTEND):
            if (root/"favicon.svg").is_file():
                return send_from_directory(root,"favicon.svg")
        return jsonify(error="Not found"),404
    @app.get("/favicon.ico")
    def favicon_ico():
        # No .ico asset; serve SVG favicon if present to avoid browser 404 noise.
        for root in (DIST, FRONTEND/"public", FRONTEND):
            if (root/"favicon.svg").is_file():
                return send_from_directory(root,"favicon.svg")
        return ("", 204)
    @app.get("/<path:path>")
    def spa(path):
        route="/"+path.strip("/")
        if route in KNOWN_ROUTES:
            return frontend_index()
        return jsonify(error="Not found"),404
    @app.get("/health")
    @app.get("/api/v1/health")
    def health():
        # Liveness/health is 200 when the app is running; data readiness is reported separately.
        if data_error:
            return jsonify(status="degraded",catalogue_rows=0,snapshot=None,legacy_model_loaded=False,error=data_error,ready=False)
        return jsonify(status="ok",catalogue_rows=len(rows),snapshot=meta["sha256"][:12],legacy_model_loaded=False,ready=True)
    @app.get("/api/v1/stats")
    def stats_api():
        guard=require_data()
        if guard: return guard
        return jsonify(**summary,source=meta)
    def _num_arg(name, lo=None, hi=None):
        if name not in request.args: return None
        raw=request.args.get(name,"")
        try:
            v=float(raw)
        except (TypeError, ValueError):
            raise ValueError(f"Invalid {name}")
        if not math.isfinite(v): raise ValueError(f"Invalid {name}")
        if lo is not None and v < lo: raise ValueError(f"Invalid {name}")
        if hi is not None and v > hi: raise ValueError(f"Invalid {name}")
        return v
    @app.get("/api/v1/planets")
    def planets():
        guard=require_data()
        if guard: return guard
        q=request.args.get("q","")[:100]
        host=request.args.get("host","")[:120]
        method=request.args.get("method","")[:120]
        page=request.args.get("page",1,type=int);size=request.args.get("size",24,type=int)
        if ("page" in request.args and request.args.get("page",type=int) is None) or ("size" in request.args and request.args.get("size",type=int) is None): raise ValueError("Invalid pagination")
        if page is None or size is None or page<1 or page>100000 or not 1<=size<=100: raise ValueError("Invalid pagination")
        year_min=_num_arg("year_min",0,10000); year_max=_num_arg("year_max",0,10000)
        radius_min=_num_arg("radius_min",0,1e6); radius_max=_num_arg("radius_max",0,1e6)
        mass_min=_num_arg("mass_min",0,1e9); mass_max=_num_arg("mass_max",0,1e9)
        period_min=_num_arg("period_min",0,1e9); period_max=_num_arg("period_max",0,1e9)
        distance_min=_num_arg("distance_min",0,1e9); distance_max=_num_arg("distance_max",0,1e9)
        temp_min=_num_arg("temp_min",0,1e6); temp_max=_num_arg("temp_max",0,1e6)
        sort=request.args.get("sort","name")
        order=request.args.get("order","asc").lower()
        sort_map={"name":"name","year":"year","radius":"pl_rade","mass":"pl_bmasse","period":"pl_orbper","distance":"pl_orbsmax","temperature":"pl_eqt","host":"host"}
        if sort not in sort_map: raise ValueError("Invalid sort")
        if order not in ("asc","desc"): raise ValueError("Invalid order")
        pattern="%"+q.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%"
        where=["(name like ? escape '\\' or host like ? escape '\\')"]
        params=[pattern,pattern]
        if host:
            where.append("host = ? collate nocase"); params.append(host)
        if method:
            where.append("method = ?"); params.append(method)
        def add_range(col, lo, hi):
            if lo is not None: where.append(f"{col} >= ?"); params.append(lo)
            if hi is not None: where.append(f"{col} <= ?"); params.append(hi)
        add_range("year",year_min,year_max)
        add_range("pl_rade",radius_min,radius_max)
        add_range("pl_bmasse",mass_min,mass_max)
        add_range("pl_orbper",period_min,period_max)
        add_range("pl_orbsmax",distance_min,distance_max)
        add_range("pl_eqt",temp_min,temp_max)
        where_sql="where "+" and ".join(where)
        order_sql=f"order by {sort_map[sort]} {'desc' if order=='desc' else 'asc'}"
        if sort!="name": order_sql += ", name asc"
        with lock:
            total=db.execute("select count(*) from planets "+where_sql,tuple(params)).fetchone()[0]
            found=db.execute("select body from planets "+where_sql+" "+order_sql+" limit ? offset ?",tuple(params+[size,(page-1)*size])).fetchall()
        return jsonify(items=[json.loads(r["body"]) for r in found],total=total,page=page,size=size)
    @app.get("/api/v1/planet")
    def detail():
        guard=require_data()
        if guard: return guard
        row=lookup(request.args.get("name",""))
        if not row:return jsonify(error="Planet not found"),404
        return jsonify(planet=row,screening=screen(planet_inputs(row),withheld=screening_withheld(row)),source=meta)
    @app.post("/api/v1/screen")
    def screening():
        if not request.is_json:return jsonify(error="Expected application/json"),415
        return jsonify(screen(request.get_json()))
    @app.route("/predict",methods=["GET","POST"])
    def legacy():
        return jsonify(error="Legacy classifier retired: training labels and preprocessing were not independently valid. Use /api/v1/screen.",replacement="/api/v1/screen"),410
    @app.get("/api/v1/model/info")
    def model():
        guard=require_data()
        if guard: return guard
        path=BASE/"data"/"snapshot"/"clusters.json"
        if path.exists():
            report=json.loads(path.read_text())
            if report.get("snapshot_sha256")==meta["sha256"]:return jsonify(report)
        return jsonify(status="not available for this snapshot",disclaimer=DISCLAIMER)
    @app.get("/api/v1/analytics/scatter")
    def scatter():
        guard=require_data()
        if guard: return guard
        allowed={"pl_rade","pl_bmasse","pl_orbper","pl_orbsmax","pl_eqt","pl_insol","st_teff"}
        x=request.args.get("x","pl_rade")
        y=request.args.get("y","pl_bmasse")
        if x not in allowed or y not in allowed or x==y: raise ValueError("Invalid scatter fields")
        limit=request.args.get("limit",2000,type=int)
        if ("limit" in request.args and request.args.get("limit",type=int) is None) or limit is None or limit<1 or limit>5000: raise ValueError("Invalid limit")
        method=request.args.get("method")
        clauses=[f"{x} is not null", f"{y} is not null"]
        params=[]
        if method:
            clauses.append("method = ? collate nocase"); params.append(method.strip())
        where=" where "+" and ".join(clauses)
        points=[]
        with lock:
            rows_iter=db.execute(f"select name, {x}, {y} from planets{where}", params).fetchall()
        total=len(rows_iter)
        stride=max(1, total//limit)
        for i,r in enumerate(rows_iter):
            if len(points)>=limit: break
            if i%stride!=0: continue
            points.append({"name":r["name"],"x":r[x],"y":r[y]})
        return jsonify(x=x,y=y,total=total,count=len(points),points=points,method=method,disclaimer="Only records with both selected measurements are shown. Filters apply to the full catalogue subset with those measurements.")
    return app
app=create_app()
if __name__=="__main__":app.run(host="127.0.0.1",port=8000)
