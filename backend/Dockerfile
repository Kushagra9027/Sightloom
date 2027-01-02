# =============================================================================
# Sightloom FastAPI Backend Production Dockerfile (Multi-Stage Build)
# =============================================================================

# Stage 1: Build Dependencies
FROM python:3.11-slim AS builder

WORKDIR /build

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    gcc \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# Stage 2: Production Runtime
FROM python:3.11-slim AS runner

WORKDIR /app

# Install runtime libpq for PostgreSQL connectivity and libgomp1 for LightGBM
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Create dedicated non-root user and persistent directories
RUN groupadd -r sightloom && useradd -r -g sightloom -d /home/sightloom -s /bin/bash sightloom && \
    mkdir -p /app/storage/datasets /app/storage/analytics_cache /home/sightloom && \
    chown -R sightloom:sightloom /app /home/sightloom

# Copy Python packages from builder
COPY --from=builder /root/.local /home/sightloom/.local
ENV PATH=/home/sightloom/.local/bin:$PATH
ENV PYTHONPATH=/app
ENV PYTHONUNBUFFERED=1

# Copy backend application source
COPY --chown=sightloom:sightloom . /app

USER sightloom

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
    CMD curl -f http://localhost:8000/health/ready || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
