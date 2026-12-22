#!/usr/bin/env bash
set -euo pipefail

COMPOSE_FILE="${COMPOSE_FILE:-infra/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env}"
STATE_DIR="${STATE_DIR:-.deploy}"
BOOT_ATTEMPTS="${BOOT_ATTEMPTS:-12}"
BOOT_INTERVAL="${BOOT_INTERVAL:-10}"
COMMAND_TIMEOUT="${COMMAND_TIMEOUT:-60}"
BOOT_DEADLINE="${BOOT_DEADLINE:-400}"
ESSENTIAL=(caddy api web postgres redis)

RELEASE_ENV="$STATE_DIR/release.env"

compose() {
  local env_files=(--env-file "$ENV_FILE")
  if [ -f "$RELEASE_ENV" ]; then
    env_files+=(--env-file "$RELEASE_ENV")
  fi
  timeout "$COMMAND_TIMEOUT" docker compose "${env_files[@]}" -f "$COMPOSE_FILE" "$@"
}

notify_discord() {
  local webhook
  webhook="$(sed -n 's/^DISCORD_WEBHOOK_URL=//p' "$ENV_FILE" | tail -n 1 | tr -d "\"'\r")"
  if [ -z "$webhook" ]; then
    return 0
  fi
  curl -fsS --max-time 10 -H "Content-Type: application/json" \
    -d "{\"content\": \"$1\"}" "$webhook" > /dev/null || true
}

stopped_services() {
  local running missing=()
  running="$(compose ps --status running --services 2> /dev/null || true)"
  for service in "${ESSENTIAL[@]}"; do
    if ! grep -qx "$service" <<< "$running"; then
      missing+=("$service")
    fi
  done
  echo "${missing[*]}"
}

api_ready() {
  compose exec -T api wget -qO /dev/null http://127.0.0.1:3001/health/ready 2> /dev/null
}

stopped=""
for attempt in $(seq 1 "$BOOT_ATTEMPTS"); do
  compose up -d --no-build || echo "compose up failed (attempt $attempt)"
  stopped="$(stopped_services)"
  if [ -z "$stopped" ] && api_ready; then
    echo "Stack up after boot (attempt $attempt)"
    exit 0
  fi
  echo "Waiting for: ${stopped:-api /health/ready} (attempt $attempt)"
  if [ "$SECONDS" -ge "$BOOT_DEADLINE" ]; then
    break
  fi
  sleep "$BOOT_INTERVAL"
done

notify_discord "🔴 Margem: a VPS reiniciou e a stack não subiu sozinha. Parados: ${stopped:-nenhum, mas a api não respondeu /health/ready}. Na VPS: docker ps -a e journalctl -u margem-boot."
exit 1
