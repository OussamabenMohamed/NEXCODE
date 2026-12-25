# Security Review (Phase 10)

Scope: backend API, judge service, frontend, data handling. Each item lists what protects it and how it is tested.

## Untrusted code execution
| Risk | Control | Verified by |
|---|---|---|
| Code runs on the API server | Backend never executes code; only the separate NEXJUDGE service does | architecture; `submission_service` only calls the judge client |
| Escape / damage to host | Judge container: read-only root, tmpfs work dir, all capabilities dropped except CHOWN/SETUID/SETGID/KILL/DAC_OVERRIDE/FOWNER, `no-new-privileges`, pids/memory/CPU caps | `docker-compose.yml`; CI runs judge tests with the same flags |
| One submission attacking another or the judge | Each run gets its own unprivileged uid from a pool; process group killed on timeout | `test_cannot_kill_the_judge`, `test_runs_as_unprivileged_uid`, `test_cannot_read_root_only_files` |
| Fork bombs, infinite loops, memory/output floods | RLIMIT_CPU/AS/NPROC/FSIZE/NOFILE, wall-clock kill, 8 MB stdout cap | fork-bomb, TLE, MLE, output-flood tests (all 7 languages) |
| Network access from submissions | Judge sits on an `internal` Docker network shared only with the backend; MongoDB is on a different network | `docker-compose.yml` (CI judge tests run with `--network none`) |
| Hidden tests leaking | Never in participant schemas; excluded by projection; judge error messages reduced to an error type | `test_hidden_tests_never_reach_participants`, `test_runtime_error_message_never_leaks_hidden_input`, `test_participant_responses_never_contain_test_data` |
| Fake judge / stolen judge access | Shared bearer token, constant-time compare; judge refuses everything if unset | `judge/tests/test_api.py` |

## Authentication & authorization
- Passwords hashed (existing Phase 2 implementation); JWT with revocation list on logout.
- Every staff endpoint uses `require_roles(ADMIN, ORGANIZER)`; tests assert `403` for participants on problems,
  submissions, integrity, analytics and settings.
- Participants can only read their own submissions (`404` for others').

## Competition integrity
- All rules are enforced on the server: current-problem checks, deadlines, compare-and-set progression,
  exactly-once scoring by submission time. Clients only display.
- Anti-cheat signals never change scores. AI watermark detections are the one access-changing policy:
  warning 1 of 2 refuses the submission, and warning 2 bans the participant from the competition.
  Other signals are advisory only (`test_signals_never_change_scores_or_access`); clients cannot forge
  server-side signal types.

## Input handling
- Pydantic validation and size limits on every body (source ≤ `MAX_SUBMISSION_BYTES`, ≤ 100 hidden tests,
  ≤ 50 telemetry events per batch); ObjectIds parsed safely.
- PyMongo with typed queries (no string-built queries); no user input reaches `$where` or operators.
- CSV export neutralizes spreadsheet formulas (`=`, `+`, `-`, `@`).

## Abuse limits
- Rate limits: auth, submissions (`RATE_LIMIT_SUBMIT`), telemetry (60/min); one submission in flight per user.

## Configuration
- `APP_ENV=production` refuses to start with placeholder/short secrets, missing judge token, wildcard CORS or DEBUG.
- `.env` is git-ignored; `.env.example` holds placeholders only.
- Security headers on API (`nosniff`, `DENY`, `no-referrer`, `no-store`) and frontend (`nosniff`, `DENY`,
  `strict-origin-when-cross-origin`, `Permissions-Policy`), `X-Powered-By` removed.

## Privacy
- Leaderboard exposes only rank, username, score and solved count.
- Paste telemetry stores sizes, never pasted text. Device IDs are random per browser.
- IP addresses are stored on submissions for staff review only.

## Known limitations / follow-ups
- No HTTPS without a domain (see deployment guide). On public IPs, consider a domain + Cloudflare Tunnel.
- No Content-Security-Policy yet (Monaco needs careful allowances); add one after testing.
- Browser telemetry can be bypassed by a determined user; it is a deterrent and a review aid, not enforcement.
- The live-leaderboard hub is in-process: run one backend instance.
- MongoDB in Compose uses a root user; create a least-privilege app user for long-running deployments.
