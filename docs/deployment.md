# Deployment Guide

NEXCODE has four parts: **frontend** (Next.js), **backend** (FastAPI), **judge** (NEXJUDGE, runs participant code), and **MongoDB**.
The judge is the deciding factor: it needs a real Linux machine with Docker and a few container capabilities
(`SETUID`, `SETGID`, ...) to isolate submissions. Free "platform" hosts don't offer that.

> Free tiers change often. The figures below were checked in December 2026; verify them before you rely on them.

## Recommended for contest day: one machine you control

Run the whole stack with Docker Compose on a single Linux machine: a university lab server, a spare desktop,
or a strong laptop on the campus network. This is the most reliable free option because nothing depends on
the internet or a third-party free tier during the 90 minutes.

```bash
git clone https://github.com/OussamabenMohamed/NEXCODE.git && cd NEXCODE
cp .env.example .env
#   Fill in: JWT_SECRET_KEY, JUDGE_AUTH_TOKEN, MONGO_ROOT_PASSWORD  (python3 -c "import secrets; print(secrets.token_urlsafe(48))")
#   Set APP_ENV=production
#   Set CORS_ORIGINS, NEXT_PUBLIC_API_BASE_URL, NEXT_PUBLIC_WS_BASE_URL to the address students will use,
#   e.g. http://192.168.1.50:3000 and http://192.168.1.50:8000/api/v1 and ws://192.168.1.50:8000/ws
docker compose up -d --build
docker compose exec backend python -m app.scripts.create_admin --email you@univ.edu --username admin --full-name "Your Name"
```

Students open `http://<machine-ip>:3000`. With `APP_ENV=production` the backend **refuses to start** if a
secret is still a placeholder, too short, or CORS is `*`.

**Sizing.** Judging is the heavy part. Each judge worker compiles and runs one submission at a time; Java,
C# and Rust compiles take about 1-2 s. For ~100 students, 4 CPU cores / 8 GB RAM with `JUDGE_WORKERS=4` and
`JUDGE_CPUS=3` is comfortable. Raise `JUDGE_WORKERS` with the core count.

**Before the contest**
1. Run `python3 scripts/e2e_smoke.py` against the machine (all 7 languages must pass).
2. Do a dry run with a few classmates; watch `docker stats` while they submit.
3. Back up MongoDB afterwards: `docker compose exec mongo mongodump --archive -u nexcode -p ... > nexcode.dump`.

## Reaching it from outside the campus (no domain)

| Option | Cost | Good for | Watch out for |
|---|---|---|---|
| **Oracle Cloud Always Free VM** (Arm) | Free | Hosting the whole Compose stack publicly | Oracle cut the Always Free Arm allowance in 2026; plan for **2 OCPU / 12 GB**. Fine for a small class; use a lab machine for big events. Access is via the VM's public IP over plain HTTP unless you add a domain. All images build on arm64 (Ubuntu packages). |
| **Cloudflare Quick Tunnel** (`cloudflared tunnel --url http://localhost:3000`) | Free, no account or domain | Letting remote students reach a lab machine | Meant for testing; random URL that changes on restart; limit of 200 concurrent requests. Run one tunnel for the frontend and one for the backend, and put both URLs in `.env` before building. |
| **Campus LAN only** | Free | In-person contests | Nothing extra; most reliable. |

## Splitting across free platforms (not recommended for contest day)

- **Frontend on Vercel (Hobby)**: works well for a non-commercial university project. Set the two
  `NEXT_PUBLIC_*` variables in the Vercel project settings.
- **Backend on Render (free)**: free web services go to sleep after about 15 minutes without traffic and take
  around a minute to wake, can be restarted at any time, and can't run the judge (no Docker). A sleeping
  backend at 9:00 on contest morning is a real risk. If you use it, keep a paid or self-hosted machine for the
  judge, and wake the backend well before the start.
- **MongoDB Atlas free cluster**: 512 MB storage and about 100 operations per second. NEXCODE's per-request
  database work (workspace polling every 30 s, leaderboard reads, submissions) fits a small class, but 100+
  active students can hit the operations cap. Prefer the MongoDB container from Compose on contest day.

## Operational notes

- Run the backend as **one** worker (the Dockerfile does). The live-leaderboard hub and background judging run
  in-process. To scale out later, move score events to Redis pub/sub or MongoDB change streams and judging to a
  queue.
- If the backend restarts mid-contest, submissions that were being judged are finished automatically on start-up,
  and every participant's timers continue from MongoDB.
- If the judge is down, submissions end as `SYSTEM ERROR` (no penalty) and participants can resubmit.
- Without a domain there is no HTTPS on public IPs; on a campus LAN that is acceptable, but don't reuse personal
  passwords for contest accounts.
