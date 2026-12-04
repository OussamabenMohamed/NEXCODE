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

## Staff: problem management (ADMIN / ORGANIZER)

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/v1/admin/competitions/{id}/problems` | All problems including drafts and hidden tests, in order. |
| `POST` | `/api/v1/admin/competitions/{id}/problems` | Create. Appended to the end unless `order_index` is given (`409` if taken). |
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
