#!/bin/bash
# Usage: SERVICE=<senatus|web|executioner|lsp-proxy> IMAGE=<image with tag> check.sh
set -euo pipefail

export COMPOSE_PROJECT_NAME="colosseum-check-$SERVICE"
export IMAGE_TAG="${IMAGE##*:}"
export DATABASE_CLIENT=postgres DATABASE_HOST=db DATABASE_PORT=5432
export DATABASE_NAME=strapi DATABASE_USERNAME=strapi DATABASE_PASSWORD=strapi
export LANGUAGES=python
for name in APP_KEYS API_TOKEN_SALT ADMIN_JWT_SECRET JWT_SECRET TRANSFER_TOKEN_SALT; do
  export "$name=$(openssl rand -hex 16)"
done

finish() {
  local status=$?
  [ $status -eq 0 ] || docker compose logs --tail 100 || true
  docker compose down --volumes --timeout 5 >/dev/null 2>&1 || true
  exit $status
}
trap finish EXIT

# usage: wait_for <seconds> <what> <command...>
wait_for() {
  local end=$((SECONDS + $1)) what=$2
  shift 2
  until "$@" >/dev/null 2>&1; do
    if [ $SECONDS -ge $end ]; then
      echo "Not ready in time: $what"
      return 1
    fi
    sleep 1
  done
  echo "Ready: $what"
}

# usage: page <url> <text that must be in it>
page() {
  curl -fsS --max-time 10 "$1" | grep -F -- "$2" >/dev/null || { echo "$1 does not contain $2"; return 1; }
  echo "Works: $1"
}

# usage: logged <service> <text>
logged() { docker compose logs "$1" | grep -F -- "$2" >/dev/null; }

start_rabbitmq() {
  docker compose up -d --quiet-pull rabbitmq
  wait_for 90 RabbitMQ logged rabbitmq 'Server startup complete'
}

# Never pulls: the published image would be tested instead
start_service() { docker compose up -d --no-deps --pull never "$SERVICE"; }

# usage: consumed <queue...>
consumed() {
  local queues queue
  queues=$(docker compose exec -T rabbitmq rabbitmqctl -q list_queues name consumers)
  for queue in "$@"; do
    grep -qE "^$queue[[:space:]]+[1-9]" <<< "$queues" || return 1
  done
}

built=$(docker image inspect --format '{{.Id}}' "$IMAGE")

case "$SERVICE" in
  senatus)
    docker compose up -d --quiet-pull db
    start_rabbitmq
    wait_for 60 database docker compose exec -T db pg_isready -h 127.0.0.1 -U strapi
    start_service
    wait_for 120 Senatus curl -fsS --max-time 5 http://localhost:1337/_health
    wait_for 20 'Senatus on the queue' consumed results
    page http://localhost:1337/admin '<div id="strapi"'
    page http://localhost:1337/api/tutorials "What's Colosseum"
    ;;
  web)
    start_service
    wait_for 30 web curl -fsS --max-time 5 http://localhost:3333/
    page http://localhost:3333/events/any '<div id="root"'
    script=$(curl -fsS http://localhost:3333/ | grep -oE '/assets/[^"]+\.js' | sed -n 1p)
    [ -n "$script" ]
    curl -fsSI "http://localhost:3333$script" | grep -i '^content-type:.*javascript'
    ;;
  executioner)
    # Built from this checkout: the published one may be of another runtime version
    python=ghcr.io/42dotmk/colosseum-executioner-python:latest
    docker buildx build --quiet --load --cache-from "type=registry,ref=$python" --tag "$python" \
      --file executioner/runtimes/languages/python/Dockerfile executioner/runtimes
    start_rabbitmq
    start_service
    wait_for 60 'executioner on the queue' consumed execution executioner.python
    ;;
  lsp-proxy)
    start_service
    wait_for 30 'LSP proxy' logged lsp-proxy 'Listening on'
    logged lsp-proxy 'Using C++ stdlib'
    # clangd answers a request for suggestions after "v." on a vector
    docker compose exec -T lsp-proxy node --input-type=module < lsp-proxy/check.js
    ;;
  *)
    echo "Unknown service: $SERVICE"
    exit 1
    ;;
esac

container=$(docker compose ps --quiet "$SERVICE")
[ "$(docker inspect --format '{{.Image}} {{.State.Running}} {{.RestartCount}}' "$container")" = "$built true 0" ]
