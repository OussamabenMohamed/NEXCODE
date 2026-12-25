#!/usr/bin/env bash
# Stops the NEXCODE services started by start.sh (MongoDB is left running).

set -u

PROJECT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
RUN_DIR="$PROJECT_DIR/.run"

say() { printf '%s\n' "$*"; }

kill_group() {
  local pid="$1"
  kill -0 "$pid" 2>/dev/null || return 0
  # Try the process group first (start.sh launches each service with setsid).
  kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
}

stopped_any=0
for name in frontend backend judge; do
  pf="$RUN_DIR/$name.pid"
  [ -f "$pf" ] || continue
  pid="$(cat "$pf" 2>/dev/null || true)"
  rm -f "$pf"
  if [ -n "$pid" ]; then
    say "Stopping $name (pid $pid)..."
    kill_group "$pid"
    stopped_any=1
  fi
done

# Fallback: stop any leftover NEXCODE processes (e.g. started manually).
if command -v pkill >/dev/null 2>&1; then
  pkill -f 'uvicorn app\.main:app' 2>/dev/null && stopped_any=1
  pkill -f 'uvicorn nexjudge\.main:app' 2>/dev/null && stopped_any=1
  pkill -f "$PROJECT_DIR/frontend/node_modules/\.bin/next dev" 2>/dev/null && stopped_any=1
  pkill -f "$PROJECT_DIR/frontend/node_modules/next/dist/bin/next" 2>/dev/null && stopped_any=1
fi

# Wait for the ports to be released (up to 10s), then force-kill if needed.
for _ in $(seq 1 10); do
  if ! ss -ltnH 2>/dev/null | awk '{print $4}' | grep -Eq '[:.](3000|8000|8080)$'; then
    break
  fi
  sleep 1
done

for port in 3000 8000 8080; do
  if ss -ltnH 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]$port\$"; then
    pids="$(ss -ltnpH 2>/dev/null | awk -v p=":$port" '$4 ~ p"$" {print $NF}' | grep -o 'pid=[0-9]*' | cut -d= -f2)"
    for pid in $pids; do
      say "Force-stopping process $pid still holding port $port..."
      kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
    done
  fi
done

if [ "$stopped_any" -eq 1 ]; then
  say "NEXCODE stopped."
else
  say "Nothing to stop (NEXCODE is not running)."
fi
