# Build from repository root so ingestion fallback docs and migrations are included:
#   docker build -f backend/Dockerfile -t signbridge-backend .
FROM python:3.11-slim AS runtime

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    ISL_ONNX_MODEL_PATH=/app/ml/exports/isl_model.onnx \
    ISL_LABEL_MAP_PATH=/app/ml/exports/label_map.json \
    SHAP_AUDITOR_PATH=/app/ml/exports/shap_auditor.joblib

RUN groupadd --system appuser && useradd --system --gid appuser --create-home appuser

COPY backend/pyproject.toml ./backend/pyproject.toml
COPY backend/alembic.ini ./backend/alembic.ini
COPY backend/migrations ./backend/migrations
COPY backend/app ./backend/app
COPY ingestion ./ingestion

RUN mkdir -p /app/ml/exports && \
    pip install --upgrade pip && \
    pip install "./backend[db]" && \
    chown -R appuser:appuser /app

WORKDIR /app/backend
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
