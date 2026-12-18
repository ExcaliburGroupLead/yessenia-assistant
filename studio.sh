#!/bin/sh
# Public website, no review sessions, jobs, messaging credentials or provider workers.
set -eu
exec env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=production \
  "PORT=${PORT:-8080}" "RAILWAY_GIT_COMMIT_SHA=${RAILWAY_GIT_COMMIT_SHA:-}" \
  "GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID:-}" "GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET:-}" \
  "OWNER_EMAIL=${OWNER_EMAIL:-}" "JWT_SECRET=${JWT_SECRET:-}" \
  "PUBLIC_BASE_URL=${PUBLIC_BASE_URL:-}" "STUDIO_LINE=${TWILIO_PHONE_NUMBER:-}" \
  "STUDIO_RECORDS_URL=${DATABASE_URL:-}" /usr/local/bin/node dist/studio.js
