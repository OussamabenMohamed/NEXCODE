# NEXCODE REST API (v1)

Interactive docs are served by FastAPI at `http://localhost:8000/docs` (Swagger) and `/redoc`.
All authenticated routes take `Authorization: Bearer <JWT>`.

## Participant: competition workspace

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/v1/competitions/{id}/workspace` | The participant's single current problem, timers, available points, score, and timeline. The **first** call for a problem starts its 5-minute timer; later calls return the stored timestamps. Expired problems are closed (0 points) and the next one unlocks during this call. |
| `GET` | `/api/v1/competitions/{id}/problems/{problem_id}` | `200` only for the current problem, `403` for every other problem (no skipping, no going back). |

`WorkspaceResponse.state` is one of `NOT_STARTED`, `ACTIVE`, `FINISHED_ALL`, `TIME_UP`, `CONTEST_ENDED`.
`server_time` is included so clients can align their countdowns to the server clock.

Hidden tests are never part of any participant response: they're excluded by the MongoDB projection *and* absent from the response schema.

## Staff: competition management (ADMIN / ORGANIZER)

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/v1/admin/competitions` | Create. New competitions are published and joinable immediately. |
| `PATCH` | `/api/v1/admin/competitions/{id}` | Update title, description, rules, schedule, or timers. |
| `DELETE` | `/api/v1/admin/competitions/{id}` | Permanently deletes the competition, problems, registrations, submissions, progress, leaderboard, integrity events, and devices. `400` while LIVE; end it first. Audit logs are kept. |
| `POST` | `/api/v1/admin/competitions/{id}/publish` / `unpublish` | Show or hide a competition. |
| `POST` | `/api/v1/admin/competitions/{id}/start` / `end` | Start or end the live contest. |
| `GET` | `/api/v1/admin/competitions/{id}/registrations` | Participants with AI warning and ban state. |

## Staff: problem management (ADMIN / ORGANIZER)

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/v1/admin/competitions/{id}/problems` | All problems including drafts and hidden tests, in order. |
| `POST` | `/api/v1/admin/competitions/{id}/problems` | Create. Appended to the end unless `order_index` is given (`409` if taken). |
| `GET` | `/api/v1/admin/competitions/{id}/problems/library` | Built-in classic problems with `already_added` flags. |
| `POST` | `/api/v1/admin/competitions/{id}/problems/from-library` | Body `{"library_id": "pair-sum-indices"}`; copies a library problem in as published. `409` on duplicates or when the contest is locked. |
| `GET` | `/api/v1/admin/competitions/{id}/problems/{pid}` | One problem. |
| `PATCH` | `/api/v1/admin/competitions/{id}/problems/{pid}` | Partial update. |
| `DELETE` | `/api/v1/admin/competitions/{id}/problems/{pid}` | `409` if any participant has opened it. Remaining positions are compacted. |
| `PUT` | `/api/v1/admin/competitions/{id}/problems/order` | Body `{"problem_ids": [...]}` listing every problem exactly once. |

Once a competition is `LIVE` or `ENDED`, create / delete / reorder / publish-toggle return `409`.
Content edits (statement, tests, limits) stay allowed and are audit-logged with `while_live: true`.

## Scoring (internal service, used by the judge in Phase 7)

`app.services.scoring.award_accepted_submission(...)` applies the first `ACCEPTED` verdict for a
participant/problem pair:

- Points = `max(0, max_points - 100 * floor(elapsed / 60))`, 0 once `elapsed >= 300 s`,
  where `elapsed` is measured to the **submission** time (slow judging never costs points).
- One atomic claim on `participant_progress` (`scoring_locked: false -> true`) makes the award
  exactly-once under duplicate or concurrent verdicts.
- Leaderboard: `$inc` score/solved, `$max` on `last_score_at` (tie-break timestamp).
- `get_rankings()` orders by score desc, `last_score_at` asc, `user_id` asc, and returns only public fields.
- `recompute_leaderboard_entry()` rebuilds a row from progress data (repair tool).

## Participant: submissions

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/v1/competitions/{id}/submissions` | Body `{problem_id, language, source_code}`. `202` with status `PENDING`; judged in the background. `409` if the problem isn't the participant's current one (or its time ran out), `413` over the size limit, `429` while another submission is still judging. Invisible Unicode characters return `422` with `detail.code = "HIDDEN_CHARACTERS"`, their positions, and `warning_count`; the first detection is warning 1 of 2. A second detection returns `403` with `detail.code = "AI_BANNED"` and bans the participant from the competition. |
| `GET` | `/api/v1/competitions/{id}/submissions?problem_id=` | Own submissions, newest first (no source). |
| `GET` | `/api/v1/competitions/{id}/submissions/{sid}` | Own submission with source. Poll until status is final. |

Languages: `python`, `c`, `cpp`, `csharp`, `java`, `javascript`, `rust`.
Responses never include test inputs/outputs, other users' code, or IP addresses.

Participant clipboard access is disabled in the contest editor (copy, cut, paste, drag-and-drop,
and the browser context menu). ADMIN and ORGANIZER accounts keep clipboard access for testing.
AI watermark detections add two pieces of state to the participant's registration:
`ai_warnings` and `is_banned`/`banned_at`. Once banned, the workspace and every submission
endpoint return `403` until the competition is deleted or restarted with fresh data.

## Leaderboard

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/v1/competitions/{id}/leaderboard` | Public snapshot: `{seq, generated_at, entries: [{rank, username, total_score, solved_count}]}`. |
| `WS` | `/ws/competitions/{id}/leaderboard` | Snapshot on connect, then a new snapshot after every saved score; `{"type":"ping"}` every 25 s. Apply a snapshot only if its `seq` is not older than the last one. Close code `4404` = not public. |

## Participant: integrity telemetry

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/v1/competitions/{id}/integrity-events` | `{device_id, events: [{type, problem_id?, duration_ms?, chars?}]}`, max 50 events. Types: `TAB_HIDDEN`, `WINDOW_BLUR`, `FULLSCREEN_EXIT`, `EXTERNAL_PASTE`, `EXTERNAL_PASTE_BLOCKED`. Stored with server time; ignored outside a running session. |

## Staff: submissions, integrity, analytics

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/v1/admin/competitions/{id}/submissions?user_id=&status=` | All submissions with source. |
| `GET` | `/api/v1/admin/competitions/{id}/submissions/{sid}` | One submission (used for side-by-side comparison). |
| `GET` | `/api/v1/admin/competitions/{id}/integrity` | Participants ranked by unreviewed signal severity. |
| `GET` | `/api/v1/admin/competitions/{id}/integrity/events?user_id=` | Event timeline. |
| `PATCH` | `/api/v1/admin/integrity-events/{eid}` | `{review_status: OPEN|DISMISSED|FLAGGED, review_notes}`; audit-logged. |
| `GET`/`PUT` | `/api/v1/admin/competitions/{id}/integrity/settings` | `{block_external_paste, require_fullscreen}`. |
| `GET` | `/api/v1/admin/competitions/{id}/results` | Standings with private details and per-problem status/points. |
| `GET` | `/api/v1/admin/competitions/{id}/results.csv` | CSV export (formula-injection safe, UTF-8 BOM); audit-logged. |
| `GET` | `/api/v1/admin/competitions/{id}/stats` | Participants, verdict/language counts, per-problem statistics. |

## Judge service (internal only)

NEXJUDGE listens on the internal `sandbox` network only. `POST /run` with `Authorization: Bearer $JUDGE_AUTH_TOKEN`, body `{language, source, tests: [{input, expected_output}], time_limit_ms, memory_limit_kb}`, returns `{verdict, passed_tests, total_tests, time_ms, memory_kb, failed_test, message, compile_output}`. Runtime error messages contain only an error type, never program output.
