"""Validated catalogue snapshots; no arbitrary external URLs or queries."""
import csv, hashlib, io, json, math, pathlib, sqlite3, urllib.parse, urllib.request
from collections import Counter
BASE = pathlib.Path(__file__).resolve().parents[1]
SNAP = BASE/"data"/"snapshot"/"planets.csv"
META = SNAP.with_suffix(".json")
TEXT = ["pl_name","hostname","discoverymethod","pl_bmassprov","pl_refname","rowupdate"]
NUM = ["disc_year","pl_rade","pl_bmasse","pl_orbsmax","pl_orbper","pl_orbeccen","pl_eqt","pl_insol","st_teff","st_rad","st_mass","st_lum","pl_controv_flag"]
MEAS = ["pl_rade","pl_bmasse","pl_orbsmax","pl_orbper","pl_eqt","pl_insol","st_teff","st_rad","st_mass","st_lum"]
EXTRA = [k+s for k in MEAS for s in ("err1","err2","lim")]
FIELDS = TEXT+NUM+EXTRA
TAP = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync"
QUERY = "select "+",".join(FIELDS)+" from ps where default_flag=1"
def number(x):
    try:
        n=float(x)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError): return None
def normalize(row):
    return {k:(str(row.get(k) or "").strip() if k in TEXT else number(row.get(k))) for k in FIELDS}
def read_csv(raw, historical=False):
    reader=csv.DictReader(line for line in io.StringIO(raw) if not line.startswith("#"))
    if not reader.fieldnames or not {"pl_name","hostname","pl_rade","st_teff"}.issubset(reader.fieldnames):
        raise ValueError("Unexpected catalogue schema")
    by={}
    for rawrow in reader:
        if historical and rawrow.get("default_flag") != "1": continue
        row=normalize(rawrow)
        key=row["pl_name"]
        if not key or not row["hostname"]: continue
        if key in by: raise ValueError("Duplicate planet identifier: "+key)
        by[key]=row
    if not by: raise ValueError("Empty catalogue")
    return [by[k] for k in sorted(by, key=str.casefold)]
def digest(path): return hashlib.sha256(path.read_bytes()).hexdigest()
def load():
    raw=SNAP.read_text(encoding="utf-8")
    meta=json.loads(META.read_text())
    if digest(SNAP)!=meta["sha256"]: raise ValueError("Catalogue integrity mismatch")
    rows=read_csv(raw)
    if len(rows)!=meta["row_count"]: raise ValueError("Catalogue row count mismatch")
    return rows,meta
def publish(rows, metadata, destination=SNAP):
    destination.parent.mkdir(parents=True,exist_ok=True)
    tmp=destination.with_suffix(".tmp")
    with tmp.open("w",encoding="utf-8",newline="") as f:
        w=csv.DictWriter(f,fieldnames=FIELDS);w.writeheader();w.writerows(rows)
    meta=dict(metadata,row_count=len(rows),sha256=digest(tmp))
    # Never overwrite an existing snapshot from the refresh script.
    if destination.exists() or destination.with_suffix(".json").exists():
        tmp.unlink();raise FileExistsError("Choose a new snapshot filename")
    tmp.replace(destination)
    destination.with_suffix(".json").write_text(json.dumps(meta,indent=2))
def fetch(timeout=30, max_bytes=20_000_000):
    url=TAP+"?"+urllib.parse.urlencode({"query":QUERY,"format":"csv"})
    with urllib.request.urlopen(url,timeout=timeout) as res:
        raw=res.read(max_bytes+1)
    if len(raw)>max_bytes: raise ValueError("Archive response exceeds size limit")
    return read_csv(raw.decode("utf-8-sig"))
def create_db(rows):
    conn=sqlite3.connect(":memory:",check_same_thread=False)
    conn.row_factory=sqlite3.Row
    conn.execute('''create table planets(
        name text primary key collate nocase,
        host text not null,
        method text,
        year real,
        pl_rade real, pl_bmasse real, pl_orbsmax real, pl_orbper real,
        pl_eqt real, pl_insol real, st_teff real, st_rad real, st_mass real, st_lum real,
        pl_controv_flag real,
        body text not null
    )''')
    conn.executemany('''insert into planets values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        [(r["pl_name"],r["hostname"],r["discoverymethod"],r["disc_year"],
          r.get("pl_rade"),r.get("pl_bmasse"),r.get("pl_orbsmax"),r.get("pl_orbper"),
          r.get("pl_eqt"),r.get("pl_insol"),r.get("st_teff"),r.get("st_rad"),r.get("st_mass"),r.get("st_lum"),
          r.get("pl_controv_flag"),
          json.dumps(r,allow_nan=False)) for r in rows])
    conn.execute("create index planet_host on planets(host)")
    conn.execute("create index planet_method on planets(method)")
    conn.execute("create index planet_year on planets(year)")
    conn.commit()
    return conn
def stats(rows):
    methods_by_year={}
    for r in rows:
        if r["disc_year"] is None: continue
        y=str(int(r["disc_year"])); m=r["discoverymethod"] or "Unknown"
        methods_by_year.setdefault(y,{})
        methods_by_year[y][m]=methods_by_year[y].get(m,0)+1
    return {"total":len(rows),"hosts":len({r["hostname"] for r in rows}),
            "methods":dict(Counter(r["discoverymethod"] or "Unknown" for r in rows).most_common(12)),
            "years":dict(sorted(Counter(str(int(r["disc_year"])) for r in rows if r["disc_year"] is not None).items())),
            "methods_by_year":{y:methods_by_year[y] for y in sorted(methods_by_year)},
            "coverage":{k:sum(r[k] is not None for r in rows) for k in MEAS}}
def planet_inputs(row):
    # Limit flags must not be treated as exact values; controversial entries are withheld by screening_withheld.
    if row.get("pl_controv_flag")==1: return {}
    mapping={"radius":"pl_rade","mass":"pl_bmasse","temperature":"st_teff","distance":"pl_orbsmax","star_radius":"st_rad","star_mass":"st_mass","flux":"pl_insol"}
    v={k:row.get(f) for k,f in mapping.items() if row.get(f) is not None and not row.get(f+"lim")}
    if row.get("pl_bmassprov") != "Mass": v.pop("mass",None)
    if row.get("st_lum") is not None and not row.get("st_lumlim") and -12 <= row["st_lum"] <= 12:
        v["luminosity"]=10**row["st_lum"]
    return v
def screening_withheld(row):
    if row.get("pl_controv_flag") != 1: return None
    return {"code":"controversial_catalogue_entry","reasons":["controversial_catalogue_entry"],
            "message":"NASA Exoplanet Archive marks this planet's confirmation status as questioned in the published literature (pl_controv_flag = 1). Screening abstains for flagged entries; catalogue measurements, uncertainties, and provenance remain as published and are not asserted to be invalid. This abstention is not a habitability or life assessment.",
            "missing":[]}
