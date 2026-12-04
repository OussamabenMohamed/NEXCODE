# MongoDB Schema & Indexing Design

Database name (configurable via `MONGODB_DB_NAME`): `nexcode`

All timestamps are stored in UTC (`datetime`). Hidden test cases are stored on `problems` and stripped by projection/serializer for any non-admin/non-organizer endpoint.

## Collections

### 1. `users`
Stores authentication credentials, role, profile, and account status.
- **Key fields**: `_id`, `full_name`, `username`, `email`, `password_hash`, `role` (`ADMIN` | `ORGANIZER` | `PARTICIPANT`), `university`, `class_name`, `is_active`, `created_at`, `updated_at`, `last_login_at`
- **Indexes**:
  - `{ email: 1 }` (`unique: true`)
  - `{ username: 1 }` (`unique: true`)
  - `{ role: 1, is_active: 1 }`

### 2. `competitions`
Stores competition metadata, schedule, duration, and publication/lifecycle state.
- **Key fields**: `_id`, `title`, `slug`, `description`, `rules`, `start_time`, `duration_minutes` (default `90`), `problem_duration_seconds` (default `300`), `status` (`DRAFT` | `PUBLISHED` | `LIVE` | `ENDED`), `is_published`, `created_by`, `created_at`, `updated_at`
- **Indexes**:
  - `{ slug: 1 }` (`unique: true`)
  - `{ status: 1, start_time: 1 }`

### 3. `problems`
Stores ordered problems belonging to a competition.
- **Key fields**: `_id`, `competition_id`, `order_index` (`0, 1, 2, ...`), `title`, `difficulty` (`EASY` | `MEDIUM` | `HARD`), `statement`, `input_format`, `output_format`, `constraints`, `sample_tests` (`[{ input, expected_output, explanation }]`), `hidden_tests` (`[{ input, expected_output }]`), `time_limit_ms`, `memory_limit_kb`, `max_points` (default `500`), `is_published`, `created_at`, `updated_at`
- **Indexes**:
  - `{ competition_id: 1, order_index: 1 }` (`unique: true`)
  - `{ competition_id: 1, is_published: 1, order_index: 1 }`
- **Security**: Participant endpoints must project `{ hidden_tests: 0 }`.

### 4. `registrations`
Tracks individual participant enrollment and their independent 90-minute contest timer.
- **Key fields**: `_id`, `competition_id`, `user_id`, `status` (`REGISTERED` | `IN_PROGRESS` | `COMPLETED`), `started_at`, `ends_at`, `current_problem_index` (default `0`), `registered_at`
- **Indexes**:
  - `{ competition_id: 1, user_id: 1 }` (`unique: true`)
  - `{ user_id: 1, status: 1 }`

### 5. `participant_progress`
Stores server-authoritative per-problem timing and atomic award state for every `(competition_id, user_id, problem_id)` pair.
- **Key fields**: `_id`, `competition_id`, `user_id`, `problem_id`, `order_index`, `first_opened_at`, `expires_at`, `status` (`UNLOCKED` | `SOLVED` | `EXPIRED`), `solved_at`, `awarded_points` (default `0`), `scoring_locked` (boolean guard)
- **Indexes**:
  - `{ competition_id: 1, user_id: 1, problem_id: 1 }` (`unique: true`)
  - `{ competition_id: 1, user_id: 1, order_index: 1 }` (`unique: true`)
- **Atomic Concurrency Guard**:
  - Opening a problem uses `find_one_and_update` with `upsert=True` and `$setOnInsert` so `first_opened_at` is written once and never reset.
  - Awarding points uses `find_one_and_update` matching `{ competition_id, user_id, problem_id, awarded_points: 0, status: "UNLOCKED" }` so concurrent accepted submissions cannot award duplicate points.

### 6. `submissions`
Stores all code submissions and judge outcomes.
- **Key fields**: `_id`, `competition_id`, `user_id`, `problem_id`, `language` (`python` | `c` | `cpp` | `csharp` | `java` | `javascript` | `rust`), `source_code`, `source_hash`, `status` (`PENDING` | `JUDGING` | `ACCEPTED` | `WRONG ANSWER` | `TIME LIMIT EXCEEDED` | `MEMORY LIMIT EXCEEDED` | `RUNTIME ERROR` | `COMPILATION ERROR`), `passed_tests`, `total_tests`, `execution_time_ms`, `memory_kb`, `compiler_output`, `error_summary`, `points_awarded`, `submitted_at`, `judged_at`
- **Indexes**:
  - `{ competition_id: 1, user_id: 1, submitted_at: -1 }`
  - `{ competition_id: 1, problem_id: 1, status: 1 }`
  - `{ source_hash: 1, problem_id: 1 }`

### 7. `leaderboard`
Materialized per-competition standings for fast reads and deterministic tie-breaking.
- **Key fields**: `_id`, `competition_id`, `user_id`, `username`, `total_score`, `solved_count`, `last_score_at` (server timestamp when `total_score` last increased), `updated_at`
- **Indexes**:
  - `{ competition_id: 1, user_id: 1 }` (`unique: true`)
  - `{ competition_id: 1, total_score: -1, last_score_at: 1, user_id: 1 }`
- **Tie-breaking rule**: Higher `total_score` first; on ties, earlier `last_score_at` ranks higher.

### 8. `anti_cheat_events`
Stores advisory integrity telemetry and organizer review state.
- **Key fields**: `_id`, `competition_id`, `user_id`, `problem_id`, `event_type` (`TAB_HIDDEN` | `WINDOW_BLUR` | `FULLSCREEN_EXIT` | `PASTE` | `BURST_SUBMIT` | `CODE_SIMILARITY` | `MULTI_ACCOUNT`), `severity` (`LOW` | `MEDIUM` | `HIGH`), `metadata`, `reviewed_by`, `review_status` (`OPEN` | `DISMISSED` | `FLAGGED`), `review_notes`, `created_at`
- **Indexes**:
  - `{ competition_id: 1, user_id: 1, created_at: -1 }`
  - `{ competition_id: 1, review_status: 1, severity: 1 }`

### 9. `audit_logs`
Immutable operational trail for security and administrative actions.
- **Key fields**: `_id`, `actor_id`, `actor_role`, `action`, `target_type`, `target_id`, `details`, `ip_address`, `created_at`
- **Indexes**:
  - `{ created_at: -1 }`
  - `{ actor_id: 1, created_at: -1 }`
  - `{ target_type: 1, target_id: 1 }`

### 10. `revoked_tokens`
Stores invalidated JWT IDs (`jti`) on logout until their natural token expiration (TTL-indexed).
- **Key fields**: `_id`, `jti`, `user_id`, `expires_at`, `revoked_at`
- **Indexes**:
  - `{ jti: 1 }` (`unique: true`)
  - `{ expires_at: 1 }` (`expireAfterSeconds: 0` TTL index)
