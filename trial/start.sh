#!/bin/sh
set -eu
# Do not inherit NODE_OPTIONS, provider keys, review identities or migration commands.
[ "${DASHBOARD_MODE:-}" = "studio-test-data" ] && [ -z "${REVIEW_PROFILE:-}" ] || exit 1
case "${1:-}" in
  --prepare-owner-trial|--owner-trial) ;;
  *) exit 1 ;;
esac
exec env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=production \
  "PORT=${PORT:-8080}" "DASHBOARD_MODE=$DASHBOARD_MODE" \
  "RAILWAY_PROJECT_ID=$RAILWAY_PROJECT_ID" "RAILWAY_ENVIRONMENT_ID=$RAILWAY_ENVIRONMENT_ID" \
  "RAILWAY_SERVICE_ID=$RAILWAY_SERVICE_ID" "RAILWAY_PUBLIC_DOMAIN=$RAILWAY_PUBLIC_DOMAIN" \
  "GOOGLE_CLIENT_ID=$GOOGLE_CLIENT_ID" "GOOGLE_CLIENT_SECRET=$GOOGLE_CLIENT_SECRET" \
  "OWNER_EMAIL=$OWNER_EMAIL" "JWT_SECRET=$JWT_SECRET" "PUBLIC_BASE_URL=$PUBLIC_BASE_URL" \
  "TWILIO_PHONE_NUMBER=$TWILIO_PHONE_NUMBER" "DATABASE_URL=$DATABASE_URL" \
  "DASHBOARD_ORIGINAL_DATABASE=$DASHBOARD_ORIGINAL_DATABASE" \
  /usr/local/bin/node dist/trial/start.js "$1"
