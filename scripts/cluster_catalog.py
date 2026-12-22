"""Exploratory unsupervised ML; clustering is not habitability prediction.

Writes an exploratory cluster report for the ACTIVE snapshot. Refuses to
overwrite an existing output unless --force is passed.
"""
import argparse, json, pathlib
import numpy as np
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import silhouette_score
from exohabit.catalog import load, SNAP

def build_report(rows, meta):
    fields=["pl_rade","pl_orbper","pl_insol"]
    records=[r for r in rows if r.get("pl_controv_flag")!=1 and all(r.get(k) is not None and r[k]>0 and not r.get(k+"lim") for k in fields)]
    if len(records)<20:raise ValueError("Insufficient complete records")
    x=np.log10(np.array([[r[k] for k in fields] for r in records]))
    scaler=StandardScaler();z=scaler.fit_transform(x)
    model=KMeans(n_clusters=4,n_init=20,random_state=42);labels=model.fit_predict(z)
    return {"snapshot_sha256":meta["sha256"],"status":"exploratory","description":"K-means groups planets using log-transformed radius, orbital period, and incident flux.","features":fields,"sample_count":len(records),"excluded_count":len(rows)-len(records),"silhouette":round(float(silhouette_score(z,labels,sample_size=min(len(z),2000),random_state=42)),4),
        "clusters":[{"group":int(i)+1,"count":int((labels==i).sum()),"geometric_centres":dict(zip(fields,(10**scaler.inverse_transform(model.cluster_centers_)[i]).tolist()))} for i in range(4)],
        "limitations":"Complete-case sample; survey selection and missing data bias; no ground truth, no habitability classification or generalization claim. Silhouette measures descriptive cluster separation only. Cluster results are specific to the snapshot checksum.","seed":42}

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--output', type=pathlib.Path, default=SNAP.with_name('clusters.json'))
    p.add_argument('--force', action='store_true', help='Overwrite existing output (use only when intentionally regenerating for the active snapshot).')
    args=p.parse_args()
    rows,meta=load()
    report=build_report(rows,meta)
    out=args.output
    if out.exists() and not args.force:
        raise FileExistsError(f'Refusing to overwrite existing {out}. Use --force to regenerate intentionally.')
    out.write_text(json.dumps(report,indent=2))
    print(json.dumps(report,indent=2))

if __name__=="__main__":main()
