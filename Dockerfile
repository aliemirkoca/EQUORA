# =============================================================================
# EQUORA Backend — Production Dockerfile (FastAPI + LightGBM + CPU-only PyTorch)
# =============================================================================
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/app

WORKDIR /app

# LightGBM OpenMP çalışma zamanı (libgomp1) ve healthcheck için curl
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 curl \
    && rm -rf /var/lib/apt/lists/*

# Önce CPU-only PyTorch kurularak ~3 GB CUDA imaj şişmesi engellenir
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir "torch>=2.2.0" --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r /app/requirements.txt

# Uygulama kodu, şemalar, hazır Parquet çıktıları, modeller ve raporlar
COPY db/ /app/db/
COPY src/ /app/src/
COPY data/ /app/data/
COPY models/ /app/models/
COPY reports/ /app/reports/
COPY scripts/docker_entrypoint.sh /app/scripts/docker_entrypoint.sh

# Windows CRLF satır sonu koruması ve non-root equora kullanıcısı
RUN sed -i 's/\r$//' /app/scripts/docker_entrypoint.sh \
    && chmod +x /app/scripts/docker_entrypoint.sh \
    && useradd --create-home --shell /bin/sh equora \
    && mkdir -p /app/data/ui /app/data/donations /app/reports /app/models \
    && chown -R equora:equora /app/data /app/reports /app/models /app/scripts/docker_entrypoint.sh

USER equora

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=35s --retries=5 \
    CMD curl -fsS http://127.0.0.1:8000/api/health || exit 1

ENTRYPOINT ["/app/scripts/docker_entrypoint.sh"]
