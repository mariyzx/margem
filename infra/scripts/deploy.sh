#!/usr/bin/env bash
set -euo pipefail

TARGET_SHA="${1:?usage: infra/scripts/deploy.sh <commit-sha>}"
COMPOSE_FILE="${COMPOSE_FILE:-infra/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env}"
STATE_DIR="${STATE_DIR:-.deploy}"
HEALTH_ATTEMPTS="${HEALTH_ATTEMPTS:-30}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-5}"
BUILD_CACHE_MAX_AGE="${BUILD_CACHE_MAX_AGE:-72h}"
IMAGES=(margem-api margem-web)

RELEASE_ENV="$STATE_DIR/release.env"

compose() {
  local env_files=(--env-file "$ENV_FILE")
  if [ -f "$RELEASE_ENV" ]; then
    env_files+=(--env-file "$RELEASE_ENV")
  fi
  docker compose "${env_files[@]}" -f "$COMPOSE_FILE" "$@"
}

for_release() {
  local sha="$1"
  shift
  APP_IMAGE_TAG="$sha" APP_VERSION="$sha" "$@"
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

web_assets_ok() {
  compose exec -T web sh -c '
    page="$(wget -qO- http://127.0.0.1:3000/)" || exit 1
    refs="$(printf "%s" "$page" | grep -oE "/_next/static/[^\"]+\.(js|css)" | sort -u)"
    [ -n "$refs" ] || exit 1
    for ref in $refs; do
      wget -qO /dev/null "http://127.0.0.1:3000$ref" || { echo "Missing asset: $ref"; exit 1; }
    done
  ' 2> /dev/null
}

healthy() {
  compose exec -T api wget -qO /dev/null http://127.0.0.1:3001/health/ready 2> /dev/null \
    && compose exec -T web wget -qO /dev/null http://127.0.0.1:3000/entrar 2> /dev/null \
    && web_assets_ok
}

crashed() {
  local id
  for service in api web; do
    id="$(compose ps -q "$service")"
    if [ -z "$id" ]; then
      return 0
    fi
    if [ "$(docker inspect -f '{{.RestartCount}}' "$id")" != "0" ]; then
      return 0
    fi
  done
  return 1
}

wait_healthy() {
  for _ in $(seq 1 "$HEALTH_ATTEMPTS"); do
    if healthy; then
      return 0
    fi
    if crashed; then
      echo "A container restarted, giving up on this release"
      return 1
    fi
    sleep "$HEALTH_INTERVAL"
  done
  return 1
}

observability_changed() {
  local from="$1" to="$2"
  if [ -z "$from" ] || [ "$from" = "$to" ]; then
    return 1
  fi
  ! git diff --quiet "$from" "$to" -- infra/observability 2> /dev/null
}

start_release() {
  local sha="$1" other="$previous"
  if [ "$sha" = "$previous" ]; then
    other="$TARGET_SHA"
  fi
  git checkout --quiet --detach "$sha" || return 1
  for_release "$sha" compose up -d --no-build --remove-orphans || return 1
  if observability_changed "$other" "$sha"; then
    echo "infra/observability changed, restarting the observability stack"
    compose restart otel-collector prometheus tempo loki grafana || true
  fi
  compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile || return 1
}

adopt_running_release() {
  local sha id
  sha="${RUNNING_SHA:-$(git rev-parse HEAD)}"
  if [ -z "$sha" ] || [ "$sha" = "$TARGET_SHA" ]; then
    return 1
  fi
  for service in api web; do
    id="$(compose ps -q "$service")"
    if [ -z "$id" ]; then
      return 1
    fi
    docker tag "$(docker inspect -f '{{.Image}}' "$id")" "margem-$service:$sha" || return 1
  done
  echo "$sha"
}

release_images_exist() {
  local sha="$1"
  for image in "${IMAGES[@]}"; do
    docker image inspect "$image:$sha" > /dev/null 2>&1 || return 1
  done
}

prune_images() {
  local keep=" $* "
  for image in "${IMAGES[@]}"; do
    docker image ls "$image" --format '{{.Tag}}' | while read -r tag; do
      case "$keep" in
        *" $tag "*) ;;
        *) docker image rm "$image:$tag" > /dev/null || true ;;
      esac
    done
  done
  docker image prune -f > /dev/null || true
  prune_build_cache
}

prune_build_cache() {
  docker builder prune -af --filter "until=$BUILD_CACHE_MAX_AGE" > /dev/null || true
}

mkdir -p "$STATE_DIR"
previous="$(cat "$STATE_DIR/current" 2> /dev/null || true)"
if [ -z "$previous" ]; then
  previous="$(adopt_running_release || true)"
fi

git fetch --quiet origin
git checkout --quiet --detach "$TARGET_SHA"
prune_build_cache
if ! for_release "$TARGET_SHA" compose build api web; then
  notify_discord "🟡 Build do deploy ${TARGET_SHA:0:7} falhou. Nada foi trocado: a versão anterior continua no ar."
  if [ -n "$previous" ]; then
    git checkout --quiet --detach "$previous"
  fi
  exit 1
fi

if start_release "$TARGET_SHA" && wait_healthy; then
  echo "$TARGET_SHA" > "$STATE_DIR/current"
  printf 'APP_IMAGE_TAG=%s\nAPP_VERSION=%s\n' "$TARGET_SHA" "$TARGET_SHA" > "$RELEASE_ENV"
  prune_images "$TARGET_SHA" "$previous"
  echo "Deployed ${TARGET_SHA:0:7}"
  exit 0
fi

echo "::error::Release ${TARGET_SHA:0:7} did not become healthy"
compose logs --tail 100 api web || true

if [ -z "$previous" ] || [ "$previous" = "$TARGET_SHA" ] || ! release_images_exist "$previous"; then
  notify_discord "🔴 Deploy ${TARGET_SHA:0:7} falhou no health check e não há versão anterior pra voltar. A produção precisa de ajuda manual."
  exit 1
fi

if start_release "$previous" && wait_healthy; then
  printf 'APP_IMAGE_TAG=%s\nAPP_VERSION=%s\n' "$previous" "$previous" > "$RELEASE_ENV"
  notify_discord "🟠 Deploy ${TARGET_SHA:0:7} falhou no health check. Voltei pra ${previous:0:7}, que está saudável."
else
  notify_discord "🔴 Deploy ${TARGET_SHA:0:7} falhou e o rollback pra ${previous:0:7} também não ficou saudável. A produção precisa de ajuda manual."
fi
exit 1
