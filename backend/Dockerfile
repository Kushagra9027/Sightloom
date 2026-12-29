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

# Install runtime libpq for PostgreSQL connectivity
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Create dedicated non-root user and persistent directories
RUN groupadd -r datavyn && useradd -r -g datavyn -d /home/datavyn -s /bin/bash datavyn && \
    mkdir -p /app/storage/datasets /home/datavyn && \
    chown -R datavyn:datavyn /app /home/datavyn

# Copy Python packages from builder
COPY --from=builder /root/.local /home/datavyn/.local
ENV PATH=/home/datavyn/.local/bin:$PATH
ENV PYTHONPATH=/app
ENV PYTHONUNBUFFERED=1

# Copy backend application source
COPY --chown=datavyn:datavyn . /app

USER datavyn

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:8000/docs || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
