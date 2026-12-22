# syntax=docker/dockerfile:1

FROM node:22.22.2-slim@sha256:868499d55378719bffa87b0ed1f099591823c029b543043c09c2483468e93201 AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/index.html ./
COPY frontend/src ./src
COPY frontend/public ./public
RUN npm run build

FROM python:3.12.16-slim@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN groupadd --gid 10001 exo \
    && useradd --uid 10001 --gid exo --create-home --shell /usr/sbin/nologin exo

COPY requirements-lock.txt ./
RUN pip install --no-cache-dir --disable-pip-version-check -r requirements-lock.txt \
    && rm -rf /root/.cache/pip

COPY --chown=exo:exo app.py utils.py ./
COPY --chown=exo:exo exohabit ./exohabit
COPY --chown=exo:exo scripts ./scripts
COPY --chown=exo:exo --from=frontend-build /build/frontend/dist ./frontend/dist
COPY --chown=exo:exo frontend/favicon.svg frontend/script.js frontend/style.css frontend/bg.js ./frontend/
COPY --chown=exo:exo data/snapshot ./data/snapshot

# Optional build-time data provisioning from official NASA Exoplanet Archive TAP.
# DEFAULT OFF (safe): source-only image does not include or fetch NASA snapshot data.
# To provision data intentionally (verify rights/terms before public hosting), build with:
#   --build-arg DOWNLOAD_NASA_SNAPSHOT=1
# Do not commit downloaded snapshot artifacts to git.
ARG DOWNLOAD_NASA_SNAPSHOT=0
RUN if [ "$DOWNLOAD_NASA_SNAPSHOT" = "1" ] && [ ! -f /app/data/snapshot/planets.csv ]; then \
      PYTHONPATH=/app python scripts/refresh_catalog.py /app/data/snapshot/planets.csv; \
    fi && chown -R exo:exo /app/data/snapshot

USER exo
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD ["python","-c","import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).read()"]
CMD ["gunicorn","app:app","--bind","0.0.0.0:8000","--workers","2","--timeout","30","--access-logfile","-"]
