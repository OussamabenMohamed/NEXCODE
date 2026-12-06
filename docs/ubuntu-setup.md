# Ubuntu 24.04 Setup Guide

This guide documents the local environment prerequisites and setup steps for **NEXCODE** on Ubuntu 24.04 LTS.

## 1. Prerequisites Verified

- **OS**: Ubuntu 24.04 LTS (`x86_64`)
- **Node.js**: v24.x + npm 11.x
- **Python**: 3.12+ with `python3-venv` and `pip`
- **Git**: 2.43+
- **MongoDB**: `mongod` service running on `127.0.0.1:27017` and `mongosh`
- **Docker**: Docker Engine + Docker Compose v2/v5

## 2. Environment Configuration

Copy the template and configure local secrets (never commit `.env`):

```bash
cp .env.example .env
```

Generate a strong JWT secret:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(64))"
```

## 3. MongoDB Check

Verify the local MongoDB daemon is active and accepting connections:

```bash
systemctl is-active mongod
mongosh --quiet --eval "db.adminCommand({ ping: 1 })"
```

## 4. Docker Permission Note (Required for Phase 7 Judge)

If running `docker info` gives `permission denied while trying to connect to the docker API at unix:///var/run/docker.sock`, add your user to the `docker` group and re-login (or run `newgrp docker`):

```bash
sudo usermod -aG docker "$USER"
newgrp docker
docker info --format '{{.ServerVersion}}'
```

## 5. Phase 1 Verification

Run the Phase 1 verification script from the repository root:

```bash
bash scripts/verify_phase1.sh
```

## 6. Running the Full Stack

**With Docker (recommended):** see the Quick Start in the README and `docs/deployment.md`.

**Without Docker (development):**
```bash
# Judge (needs gcc, g++, python3, openjdk, nodejs, mono-mcs, rustc). Root enables per-run uid isolation.
sudo apt install -y gcc g++ openjdk-21-jdk-headless nodejs mono-mcs mono-runtime rustc
cd judge && python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
sudo -E JUDGE_AUTH_TOKEN=$JUDGE_AUTH_TOKEN .venv/bin/uvicorn nexjudge.main:app --port 8080

# Backend
cd backend && . .venv/bin/activate && uvicorn app.main:app --port 8000

# Frontend
cd frontend && npm ci && npm run dev
```
