# syntax=docker/dockerfile:1
# Avatar API + web studio. Build from the repository root:
#   docker build -t avatar-runtime .

FROM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.11-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY backend/pyproject.toml ./
COPY backend/src ./src
RUN pip install .
COPY --from=web /web/dist ./web/dist
ENV AVATAR_HOME=/data \
    AVATAR_WEB_DIST=/app/web/dist
RUN useradd --create-home --uid 10001 avatar \
    && mkdir -p /data \
    && chown -R avatar:avatar /data /app
USER avatar
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8787/api/health', timeout=3)"
CMD ["avatar", "serve", "--host", "0.0.0.0", "--port", "8787", "--web-dist", "/app/web/dist"]
