# NEXJUDGE: isolated code-execution service for NEXCODE.
# All seven toolchains come from Ubuntu's own package archive (no curl | sh).
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONDONTWRITEBYTECODE=1 \
    JUDGE_WORK_ROOT=/sandbox \
    JUDGE_WORKERS=4 \
    JUDGE_FIRST_UID=20001

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      gcc g++ libc6-dev \
      python3 python3-venv \
      openjdk-21-jdk-headless \
      nodejs \
      mono-mcs mono-runtime libmono-system-core4.0-cil \
      rustc \
      ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN python3 -m venv /venv && /venv/bin/pip install --no-cache-dir -r requirements.txt
COPY nexjudge ./nexjudge
COPY tests ./tests
COPY pytest.ini .

# The server runs as root *inside* the container only so it can drop each
# submission to its own unprivileged uid; docker-compose removes every other
# capability, makes the root FS read-only and mounts /sandbox as tmpfs.
RUN mkdir -p /sandbox && chmod 711 /sandbox
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s CMD python3 -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8080/health')"
CMD ["/venv/bin/uvicorn", "nexjudge.main:app", "--host", "0.0.0.0", "--port", "8080"]
