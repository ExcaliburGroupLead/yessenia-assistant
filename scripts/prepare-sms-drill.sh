#!/usr/bin/env bash
# Only on a new standard Linux runner. The harness binds temporary SQL
# exclusively to loopback. No app, provider, deployment or stored DB inputs.
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted && "$RUNNER_OS" == Linux ]]
[[ "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" == unix://* && -z "${DOCKER_HOST:-}" ]]
image=mysql@sha256:2649e23cc0ddb47550b1d4159662390e43a2326a190ae40365479ef94bded9c0
docker pull "$image"
docker tag "$image" mysql:9
pnpm install --frozen-lockfile
mkdir -p dist
