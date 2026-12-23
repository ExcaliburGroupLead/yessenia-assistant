#!/usr/bin/env bash
# Requires pre-pulled pinned node image and prepared synthetic contexts.
# No credentials, published ports, persistent volumes or provider calls.
set -euo pipefail
[[ -z "${DOCKER_HOST:-}" && "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" == unix://* ]]
[[ -z "${RAILWAY_PROJECT_ID:-}" && -z "${DATABASE_URL:-}" ]]
isolate=(--rm --network=none --read-only --security-opt=no-new-privileges --cap-drop=ALL --pull=never)
for role in worker receiver probe; do
  tag="inbox-synthetic-$role:local"
  docker build --network=none --pull=false --quiet -t "$tag" "dist/inbox-services/$role"
  [[ "$(docker inspect --format '{{.Config.User}}' "$tag")" == node ]]
  rc=0
  docker run "${isolate[@]}" "$tag" || rc=$?
  [[ "$rc" == 1 ]]
  echo "PASS $role unconfigured image refused startup"
done
bootstrap=(--user 0 --cap-add=CHOWN --tmpfs /journal:rw,noexec,nosuid,mode=0755,size=1m
  -e RAILWAY_ENVIRONMENT_NAME=isolated-inbox-fixture
  -e RAILWAY_PRIVATE_DOMAIN=inbox-fixture-worker.railway.internal
  -e RAILWAY_VOLUME_MOUNT_PATH=/journal)
docker run "${isolate[@]}" "${bootstrap[@]}" inbox-synthetic-worker:local /bin/sh -ec '
  if INBOX_FIXTURE=forbidden node /app/prepare-volume.cjs; then exit 1; fi
  node /app/prepare-volume.cjs
  test "$(stat -c "%u:%g:%a" /journal/private)" = 1000:1000:700
  if node /app/prepare-volume.cjs; then exit 1; fi
  echo "PASS empty tmpfs prepared once without credentials. Reuse denied."
'
