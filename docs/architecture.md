# NEXCODE System Architecture

## 1. High-Level Overview

NEXCODE uses a clean 4-tier architecture designed for security, deterministic competition enforcement, and real-time updates:

```text
+-----------------------+        HTTPS / WSS         +------------------------+
|   Next.js Frontend    | <------------------------> |    FastAPI Backend     |
|  (React, TS, Monaco,  |                            |  (REST, JWT, RBAC,     |
|   Tailwind, Recharts) |                            |   Timers, Scoring, WS) |
+-----------------------+                            +-----------+------------+
                                                                 |
                                        +------------------------+------------------------+
                                        |                                                 |
                                        v                                                 v
                         +------------------------------+                 +-------------------------------+
                         |           MongoDB            |                 |     Isolated Code Judge       |
                         |  (9 Collections, Indexes,    |                 |  (Docker / Judge0 CE, no net, |
                         |   Atomic Score Updates)      |                 |   CPU/MEM/Time limits, 7 lang)|
                         +------------------------------+                 +-------------------------------+
```

## 2. Core Components

### 2.1 Frontend (`frontend/`)
- **Framework**: Next.js (App Router) with React and TypeScript.
- **Styling**: Tailwind CSS design system with dark and light themes and accessible contrast.
- **Code Editor**: Monaco Editor configured with language templates and selectors for Python, C, C++, C#, Java, JavaScript, and Rust.
- **Real-Time Transport**: WebSocket client for live leaderboard and submission updates with automatic polling fallback when WebSockets drop.
- **Admin Analytics**: Recharts visualizations, CSV export, competition/problem management, and anti-cheat signal review.

### 2.2 Backend (`backend/`)
- **Framework**: FastAPI with Pydantic v2 request/response validation.
- **Authentication & RBAC**: Secure password hashing (Argon2/bcrypt), signed JWT tokens, and strict role checks (`ADMIN`, `ORGANIZER`, `PARTICIPANT`).
- **Authoritative Competition Engine**:
  - **Global 90-minute timer**: Server-recorded `started_at` timestamp per participant registration.
  - **Sequential problem unlocking**: Only `current_problem_index` is accessible; skipping or revisiting locked problems is rejected with HTTP `403`.
  - **5-minute problem timer**: Persists `first_opened_at` in MongoDB on first validated open. Refreshing, logging out, or reconnecting never resets it.
  - **Dynamic scoring**:
    ```text
    score = max(0, 500 - 100 * floor(elapsed_seconds / 60))
    ```
  - **Concurrency safety**: Atomic MongoDB `find_one_and_update` checks ensure points are awarded at most once per `(participant, problem)` even under simultaneous submissions.
- **Security Controls**: Rate limiting, strict CORS, input size limits, audit logging, and strict exclusion of hidden test cases from participant responses.

### 2.3 Database (`MongoDB`)
- Stores users, competitions, ordered problems (with public samples and protected hidden test cases), submissions, registrations, per-problem timestamps/progress, leaderboard snapshots, anti-cheat signals, and audit logs.
- See [MongoDB Schema Design](mongodb-schema.md) for collection structures and indexes.

### 2.4 Isolated Code Execution Judge (`judge/`)
- Participant code is **never** executed inside FastAPI.
- Submissions are queued/dispatched to an isolated Docker-based judge (Judge0 Community Edition or hardened per-language sandbox) enforcing:
  - CPU, memory, and wall-clock execution limits
  - Restricted filesystem and disabled outbound network access
  - Standard input/output evaluation against hidden test cases
  - Granular verdict mapping: `PENDING`, `JUDGING`, `ACCEPTED`, `WRONG ANSWER`, `TIME LIMIT EXCEEDED`, `MEMORY LIMIT EXCEEDED`, `RUNTIME ERROR`, `COMPILATION ERROR`
- Supported languages (each tested independently before release):
  1. Python
  2. C
  3. C++
  4. C#
  5. Java
  6. JavaScript
  7. Rust

## 3. Submission & Scoring Pipeline

1. Authenticated participant submits code for their currently unlocked problem.
2. Backend validates JWT, active registration, global 90-minute deadline, problem access, and submission size/rate limits.
3. Submission is persisted with status `PENDING` -> `JUDGING`.
4. Backend sends code and hidden test cases to the isolated judge.
5. Judge returns per-test results (compilation error, runtime error, TLE, MLE, WA, or AC).
6. Backend computes points from the server-recorded `first_opened_at` timestamp (`0` if non-accepted or elapsed >= 300s).
7. Atomic update records solved state, awards points once, advances `current_problem_index` on `ACCEPTED` (or on timer expiry), and updates `leaderboard`.
8. Backend broadcasts leaderboard update over WebSockets and returns sanitized feedback (never exposing hidden test inputs/outputs).

## 4. Anti-Cheat Philosophy

- Browser telemetry (tab visibility changes, window blur, fullscreen exits, copy/paste events) and backend signals (submission bursts, token/AST similarity, multi-account indicators) are logged with timestamps to `anti_cheat_events`.
- Signals are advisory indicators for **human organizer review only**. The system never automatically disqualifies a participant based solely on client events or automated scores.
