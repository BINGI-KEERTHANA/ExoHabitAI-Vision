"""Recover the historical NASA export from this repository without unpickling."""
import datetime, hashlib, io, subprocess, zipfile
from exohabit.catalog import SNAP, read_csv, publish
def main():
    blob=subprocess.check_output(["git","show","342d6e9:ExoHabitAI-Bingi-Keerthana.zip"])
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        name="ExoHabitAI-Bingi-Keerthana/data/raw/exoplanet_data.csv"
        raw=z.read(name)
    rows=read_csv(raw.decode("utf-8-sig"),historical=True)
    publish(rows,{"source":"NASA Exoplanet Archive (historical export recovered from Git)",
                  "source_date":"2025-12-30","source_commit":"342d6e9",
                  "source_sha256":hashlib.sha256(raw).hexdigest(),
                  "selection":"default_flag=1; unique planet names; original export query metadata inconsistent",
                  "retrieved_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),
                  "attribution":"https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html"})
    print(f"Recovered {len(rows)} unique planets")
if __name__=="__main__": main()
