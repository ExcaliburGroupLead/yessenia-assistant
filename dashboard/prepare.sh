#!/bin/sh
set -eu
# Executed only as an explicit Railway pre-deploy step, never on web startup.
[ "${DASHBOARD_MODE:-}" = studio-test-data ] && [ -z "${REVIEW_PROFILE:-}" ] || exit 1
[ -n "${OWNER_EMAIL:-}" ] && [ -n "${GOOGLE_CLIENT_ID:-}" ] && [ -n "${GOOGLE_CLIENT_SECRET:-}" ] && [ -n "${JWT_SECRET:-}" ] || exit 1
exec env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=production \
  "RAILWAY_PROJECT_ID=$RAILWAY_PROJECT_ID" "RAILWAY_ENVIRONMENT_ID=$RAILWAY_ENVIRONMENT_ID" \
  "RAILWAY_SERVICE_ID=$RAILWAY_SERVICE_ID" "RAILWAY_PUBLIC_DOMAIN=$RAILWAY_PUBLIC_DOMAIN" \
  "PUBLIC_BASE_URL=$PUBLIC_BASE_URL" "DASHBOARD_MODE=$DASHBOARD_MODE" \
  "TWILIO_PHONE_NUMBER=$TWILIO_PHONE_NUMBER" "DATABASE_URL=$DATABASE_URL" \
  "DASHBOARD_ORIGINAL_DATABASE=$DASHBOARD_ORIGINAL_DATABASE" \
  /usr/local/bin/node /app/dashboard/prepare.mjs --prepare-342f270
