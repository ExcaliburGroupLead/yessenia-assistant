#!/bin/sh
# Clear inherited variables before Node can interpret NODE_OPTIONS/preloads.
# Never trace this script: positional arguments include independent review secrets.
set -eu
set -- \
  'PATH=/usr/local/bin:/usr/bin:/bin' \
  "PORT=${PORT:-3000}" \
  "REVIEW_PROFILE=${REVIEW_PROFILE:-}" \
  "REVIEW_DATABASE_ACK=${REVIEW_DATABASE_ACK:-}" \
  "REVIEW_DATABASE_URL=${REVIEW_DATABASE_URL:-}" \
  "REVIEW_OWNER_PASSWORD=${REVIEW_OWNER_PASSWORD:-}" \
  "REVIEW_CUSTOMER_PASSWORD=${REVIEW_CUSTOMER_PASSWORD:-}" \
  "REVIEW_JWT_SECRET=${REVIEW_JWT_SECRET:-}" \
  "REVIEW_PUBLIC_URL=${REVIEW_PUBLIC_URL:-}" \
  "RAILWAY_PROJECT_ID=${RAILWAY_PROJECT_ID:-}" \
  "RAILWAY_ENVIRONMENT_ID=${RAILWAY_ENVIRONMENT_ID:-}" \
  "RAILWAY_SERVICE_ID=${RAILWAY_SERVICE_ID:-}" \
  "RAILWAY_ENVIRONMENT_NAME=${RAILWAY_ENVIRONMENT_NAME:-}" \
  "RAILWAY_GIT_COMMIT_SHA=${RAILWAY_GIT_COMMIT_SHA:-}"
if [ "${REVIEW_EXISTING_TEST_SITE+x}" = x ]; then
  set -- "$@" "REVIEW_EXISTING_TEST_SITE=$REVIEW_EXISTING_TEST_SITE"
fi
exec env -i "$@" /usr/local/bin/node dist/review.js
