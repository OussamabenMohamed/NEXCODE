#!/usr/bin/env bash
# NEXCODE launcher — starts the judge, backend and frontend in the background.
# Safe to double-click, and safe to run again if NEXCODE is already running.

set -u

PROJECT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
RUN_DIR="$PROJECT_DIR/.run"
LOG_DIR="$RUN_DIR/logs"
ENV_FILE="$PROJECT_DIR/.env"
URL="http://localhost:3000"

mkdir -p "$LOG_DIR"

# Desktop launches use a minimal PATH, so locate npm (often installed via nvm).
if ! command -v npm >/dev/null 2>&1 && [ -d "$HOME/.nvm/versions/node" ]; then
  nvm_bin="$(find "$HOME/.nvm/versions/node" -maxdepth 1 -mindepth 1 -type d -exec test -x '{}/bin/npm' \; -print 2>/dev/null | sort -V | tail -n1)"
  if [ -n "$nvm_bin" ]; then
    PATH="$nvm_bin/bin:$PATH"
    export PATH
  fi
fi

say() { printf '%s\n' "$*"; }

fail() {
  say "ERROR: $*"
  if [ ! -t 1 ] && command -v zenity >/dev/null 2>&1; then
    zenity --error --title="NEXCODE" --text="$*" 2>/dev/null || true
  fi
  exit 1
}

healthy() { curl -sf -o /dev/null --max-time 2 "$1" 2>/dev/null; }

port_in_use() { ss -ltnH 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]$1\$"; }

open_browser() {
  if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 &
  fi
}

notify() {
  if command -v notify-send >/dev/null 2>&1; then
    notify-send -a "NEXCODE" "NEXCODE" "$1" >/dev/null 2>&1 || true
  fi
}

# --- Preconditions -----------------------------------------------------------
[ -f "$ENV_FILE" ] || fail "Missing .env file at $ENV_FILE"
[ -x "$PROJECT_DIR/backend/.venv/bin/uvicorn" ] || fail "Backend virtualenv is missing. See README.md for setup."
[ -x "$PROJECT_DIR/judge/.venv/bin/uvicorn" ] || fail "Judge virtualenv is missing. See README.md for setup."
[ -d "$PROJECT_DIR/frontend/node_modules" ] || fail "Frontend node_modules is missing. Run: cd frontend && npm ci"
command -v npm >/dev/null 2>&1 || fail "npm was not found. Install Node.js so the frontend can start."

JUDGE_AUTH_TOKEN="$(sed -n 's/^JUDGE_AUTH_TOKEN=//p' "$ENV_FILE" | head -n1 | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
[ -n "$JUDGE_AUTH_TOKEN" ] || fail "JUDGE_AUTH_TOKEN is missing in .env"

# --- Already running? --------------------------------------------------------
if healthy "http://127.0.0.1:8080/health" \
   && healthy "http://localhost:8000/api/v1/health" \
   && healthy "$URL"; then
  say "NEXCODE is already running at $URL"
  open_browser
  exit 0
fi

# --- MongoDB -----------------------------------------------------------------
if ! port_in_use 27017; then
  say "Starting MongoDB..."
  if command -v systemctl >/dev/null 2>&1; then
    sudo -n systemctl start mongod >/dev/null 2>&1 || systemctl --user start mongod >/dev/null 2>&1 || true
  fi
  for _ in $(seq 1 15); do
    port_in_use 27017 && break
    sleep 1
  done
  port_in_use 27017 || fail "MongoDB is not running on port 27017. Start it with: sudo systemctl start mongod"
fi

# --- Judge -------------------------------------------------------------------
if healthy "http://127.0.0.1:8080/health"; then
  say "Judge already running."
else
  port_in_use 8080 && fail "Port 8080 is already in use by another process."
  say "Starting judge on :8080..."
  (
    cd "$PROJECT_DIR/judge" || exit 1
    exec setsid env JUDGE_AUTH_TOKEN="$JUDGE_AUTH_TOKEN" JUDGE_WORKERS="${JUDGE_WORKERS:-4}" \
      .venv/bin/uvicorn nexjudge.main:app --host 127.0.0.1 --port 8080
  ) >"$LOG_DIR/judge.log" 2>&1 </dev/null &
  echo $! >"$RUN_DIR/judge.pid"
fi

# --- Backend -----------------------------------------------------------------
if healthy "http://localhost:8000/api/v1/health"; then
  say "Backend already running."
else
  port_in_use 8000 && fail "Port 8000 is already in use by another process."
  say "Starting backend on :8000..."
  (
    cd "$PROJECT_DIR/backend" || exit 1
    exec setsid .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
  ) >"$LOG_DIR/backend.log" 2>&1 </dev/null &
  echo $! >"$RUN_DIR/backend.pid"
fi

# --- Frontend ----------------------------------------------------------------
if healthy "$URL"; then
  say "Frontend already running."
else
  port_in_use 3000 && fail "Port 3000 is already in use by another process."
  say "Starting frontend on :3000..."
  (
    cd "$PROJECT_DIR/frontend" || exit 1
    exec setsid npm run dev
  ) >"$LOG_DIR/frontend.log" 2>&1 </dev/null &
  echo $! >"$RUN_DIR/frontend.pid"
fi

# --- Wait for health ---------------------------------------------------------
wait_for() {
  local name="$1" url="$2" tries="$3"
  for _ in $(seq 1 "$tries"); do
    healthy "$url" && return 0
    sleep 1
  done
  return 1
}

wait_for "judge" "http://127.0.0.1:8080/health" 30 \
  || fail "Judge failed to start. Check $LOG_DIR/judge.log"
wait_for "backend" "http://localhost:8000/api/v1/health" 30 \
  || fail "Backend failed to start. Check $LOG_DIR/backend.log"
wait_for "frontend" "$URL" 60 \
  || fail "Frontend failed to start. Check $LOG_DIR/frontend.log"

say "NEXCODE is running at $URL"
say "Logs: $LOG_DIR"
say "To stop it: $PROJECT_DIR/stop.sh"
notify "Platform is running at $URL"
open_browser
