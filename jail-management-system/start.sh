#!/usr/bin/env bash
# Starts the backend and the frontend together, then prints where they run
# and the sample accounts to sign in with.
#
#   ./start.sh            # seeds the database only if it is empty
#   ./start.sh --reseed   # DELETES all data and seeds from scratch
#   ./start.sh --no-seed  # skips seeding
#
# Ctrl+C stops both servers.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"

SEED=auto
case "${1:-}" in
  --reseed) SEED=reset ;;
  --no-seed) SEED=skip ;;
  "") ;;
  *) echo "Unknown option: $1 (use --reseed or --no-seed)"; exit 1 ;;
esac

if [[ ! -f "$BACKEND/.env" ]]; then
  echo "backend/.env is missing. Copy backend/.env.example to backend/.env and fill it in."
  exit 1
fi

BACKEND_PORT="${BACKEND_PORT:-$(grep -E '^PORT=' "$BACKEND/.env" | tail -1 | cut -d= -f2 | tr -d '[:space:]"'"'" || true)}"
BACKEND_PORT="${BACKEND_PORT:-5000}"

for dir in "$BACKEND" "$FRONTEND"; do
  if [[ ! -d "$dir/node_modules" ]]; then
    echo "Installing dependencies in $(basename "$dir")..."
    (cd "$dir" && npm install)
  fi
done

SEED_NOTE=""
if [[ "$SEED" != skip ]]; then
  echo "Seeding the database..."
  args=()
  [[ "$SEED" == reset ]] && args=(-- --reset)
  if seed_out="$(cd "$BACKEND" && npm run --silent seed "${args[@]}" 2>&1)"; then
    SEED_NOTE="Database seeded just now."
  elif grep -q "already holds" <<<"$seed_out"; then
    SEED_NOTE="Database already had data, so it was not seeded again. The accounts below work if it was seeded before (./start.sh --reseed starts fresh)."
  else
    echo "$seed_out"
    echo "Seeding failed (see above). Starting the servers anyway."
    SEED_NOTE="Seeding failed; the accounts below may not exist."
  fi
fi

port_in_use() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
busy=0
for port in "$BACKEND_PORT" "$FRONTEND_PORT"; do
  if port_in_use "$port"; then
    busy=1
    echo "Port $port is already in use, probably by servers from an earlier run:"
    (ss -ltnpH "sport = :$port" 2>/dev/null || true) | grep -oP 'pid=\K[0-9]+' | sort -u |
      while read -r pid; do ps -o pid=,args= -p "$pid"; done
  fi
done
if (( busy )); then
  echo "Stop those processes (kill <pid>) and run ./start.sh again."
  exit 1
fi

LOG_DIR="$(mktemp -d)"
pids=()
cleanup() {
  trap - INT TERM HUP EXIT
  echo
  echo "Stopping servers..."
  # Each server runs in its own process group (setsid), so killing the group
  # reaches npm, sh, nodemon/vite and node alike.
  for pid in "${pids[@]}"; do
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  done
  sleep 1
  for pid in "${pids[@]}"; do
    kill -KILL -- "-$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
}
trap cleanup INT TERM HUP EXIT

PORT="$BACKEND_PORT" setsid bash -c 'cd "$1" && exec npm run dev' _ "$BACKEND" >"$LOG_DIR/backend.log" 2>&1 &
pids+=($!)
setsid bash -c 'cd "$1" && exec npm run dev -- --port "$2" --strictPort' _ "$FRONTEND" "$FRONTEND_PORT" >"$LOG_DIR/frontend.log" 2>&1 &
pids+=($!)

wait_for_port() {
  local name="$1" port="$2" log="$3"
  for _ in $(seq 1 60); do
    if port_in_use "$port"; then return 0; fi
    for pid in "${pids[@]}"; do
      if ! kill -0 "$pid" 2>/dev/null; then
        echo "The $name stopped while starting. Its log:"; cat "$log"; exit 1
      fi
    done
    sleep 1
  done
  echo "The $name did not open port $port within 60 seconds. Its log:"; cat "$log"; exit 1
}
wait_for_port backend "$BACKEND_PORT" "$LOG_DIR/backend.log"
# The backend opens its port before MongoDB connects; nodemon keeps running
# after a crash, so watch the log to know it really came up.
for _ in $(seq 1 60); do
  grep -q "MongoDB connected" "$LOG_DIR/backend.log" && break
  if grep -q "app crashed" "$LOG_DIR/backend.log"; then
    echo "The backend crashed while starting. Its log:"; cat "$LOG_DIR/backend.log"; exit 1
  fi
  sleep 1
done
grep -q "MongoDB connected" "$LOG_DIR/backend.log" || {
  echo "The backend did not connect to MongoDB within 60 seconds. Its log:"; cat "$LOG_DIR/backend.log"; exit 1
}
wait_for_port frontend "$FRONTEND_PORT" "$LOG_DIR/frontend.log"

cat <<EOF

  Jail Management System is running

  Frontend  http://localhost:$FRONTEND_PORT
  Backend   http://localhost:$BACKEND_PORT

  Sample accounts (password for all: Password123!)
    Warden   warden@jail.test
    Jailer   ali.khan@jail.test
    Jailer   sara.malik@jail.test
    Visitor  ayesha@visitor.test
    Visitor  hassan@visitor.test
    Visitor  fatima@visitor.test
${SEED_NOTE:+
  $SEED_NOTE
}
  Logs: $LOG_DIR/backend.log, $LOG_DIR/frontend.log
  Press Ctrl+C to stop both servers.

EOF

tail -n 0 -f "$LOG_DIR/backend.log" "$LOG_DIR/frontend.log" &
pids+=($!)
wait -n "${pids[@]}" || true
