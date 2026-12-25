# NEXCODE — University Coding Competition Platform

NEXCODE is an individual, beginner-friendly university coding competition platform built with **Next.js**, **FastAPI**, **MongoDB**, **WebSockets**, and an isolated **Docker-based code execution judge** supporting **Python, C, C++, C#, Java, JavaScript, and Rust**.

## Key Competition Mechanics

- **Individual-only format**: 90-minute server-controlled competition timer per participant.
- **Strict sequential progression**: Problems unlock strictly in organizer-defined order; participants cannot skip ahead or return to previous problems.
- **5-minute decaying scoring**:
  - Each problem starts at **500 points** and drops by **100 points** every completed minute (`score = max(0, 500 - 100 * floor(elapsed_seconds / 60))`).
  - First-open timestamps are persisted in MongoDB on the server so refreshing, logging out, or reconnecting never resets the timer.
  - Only the first `ACCEPTED` submission awards points; once the 5-minute window expires, available points become `0` and the next problem unlocks.
- **Real-time leaderboard**: Powered by WebSockets with a polling fallback and deterministic tie-breaking (earlier achievement of final score ranks higher).
- **Isolated judge (NEXJUDGE)**: participant code runs in a separate, locked-down container under a throwaway user ID with CPU, memory, process and output limits, and no network. Hidden tests never reach participants.
- **AI watermark detection**: the participant editor disables copy/paste, and every submission is scanned for invisible Unicode characters (typical of text copied from AI chat tools). The exact line and column are highlighted and fixable in one click. The first detection is warning 1 of 2; a second detection bans the participant from that competition.
- **Human-reviewed anti-cheat signals**: Tab switches, focus loss, fullscreen exits, code similarity (MOSS-style fingerprints), unusually fast solves, and shared browsers are logged for organizer review — never for automated disqualification. Only the two-strike AI watermark policy automatically changes access.

## Technology Stack

- **Frontend**: Next.js, React, TypeScript, Tailwind CSS, Monaco Editor, Recharts, WebSockets
- **Backend**: Python 3.12, FastAPI, Pydantic, PyMongo, JWT + RBAC (`ADMIN`, `ORGANIZER`, `PARTICIPANT`)
- **Database**: MongoDB with unique/compound indexes and atomic updates
- **Judge**: NEXJUDGE (own sandbox service, `judge/`) or a self-hosted Judge0 CE through an adapter

## Project Structure

```text
NEXCODE/
├── .env.example
├── .gitignore
├── README.md
├── docker-compose.yml       # whole stack: mongo + judge + backend + frontend
├── .github/workflows/ci.yml # tests on every push (real MongoDB, judge in Docker)
├── docs/                    # architecture, schema, API, setup, deployment, security
├── scripts/
│   ├── e2e_smoke.py         # full-stack test: 7 languages through the real judge
│   └── verify_phase1.sh
├── backend/                 # FastAPI + PyMongo (API, scoring, leaderboard, anti-cheat)
├── frontend/                # Next.js + TypeScript + Tailwind + Monaco + Recharts
└── judge/                   # NEXJUDGE sandbox service + 7-language tests
```

## Documentation

- [System Architecture](docs/architecture.md)
- [MongoDB Schema & Indexing](docs/mongodb-schema.md)
- [Ubuntu 24.04 Setup Guide](docs/ubuntu-setup.md)
- [REST API](docs/api.md)
- [Deployment Guide (free options)](docs/deployment.md)
- [Security Review](docs/security.md)

## Quick Start (Docker)

```bash
cp .env.example .env        # then replace every CHANGE_ME value
docker compose up -d --build
docker compose exec backend python -m app.scripts.create_admin \
  --email you@univ.edu --username admin --full-name "Your Name"
# open http://localhost:3000
```

## Running the Tests

```bash
cd backend && python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python -m pytest -q                          # real MongoDB if reachable, else in-memory mongomock
NEXCODE_TEST_BACKEND=mongo python -m pytest  # require real MongoDB (recommended before a contest)

cd ../judge && pip install -r requirements.txt && sudo -E python -m pytest -q   # root enables uid isolation tests
cd ../frontend && npm ci && npm run typecheck && npm run lint && npm run build

# Against a running stack:
NEXCODE_ORG_USER=admin NEXCODE_ORG_PASS='...' python3 scripts/e2e_smoke.py
```

## Development Roadmap Status

- [x] **Phase 1**: Workspace inspection, GitHub setup, architecture, MongoDB schema docs, environment template
- [x] **Phase 2**: Backend foundation (FastAPI, MongoDB, auth, RBAC)
- [x] **Phase 3**: Frontend foundation (Next.js, design system, auth, participant dashboard)
- [x] **Phase 4**: Competition management
- [x] **Phase 5**: Problems and persistent timers (admin problem editor, ordered workspace, 5-minute timers)
- [x] **Phase 6**: Dynamic scoring & concurrency guards (exactly-once awards, tie-break ranking)
- [x] **Phase 7**: Isolated code judge (7 languages, every verdict tested) + Submit UI
- [x] **Phase 8**: Live leaderboard (WebSockets + polling fallback)
- [x] **Phase 9**: Anti-cheat signals, AI watermark blocking, organizer review
- [x] **Phase 10**: Analytics & CSV, Docker Compose, CI, E2E smoke test, security review, deployment guide
