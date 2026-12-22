#!/bin/sh
set -eu
# Pass no live payment key. Pass only test keys for the connection checks.
[ "${DASHBOARD_MODE:-}" = "studio-test-data" ] && [ -z "${REVIEW_PROFILE:-}" ] || exit 1
case "${1:-}" in
  --prepare-owner-trial|--prepare-owner-receipts|--owner-trial) ;;
  *) exit 1 ;;
esac
testkey= mail_key= mail_sender=
key=${STRIPE_TEST_SECRET_KEY:-${STRIPE_SECRET_KEY:-}}
case "$key" in
  sk_test_*|rk_test_*|rkcs_test_*) testkey=$key ;;
esac
if [ -n "${RESEND_API_KEY:-}" ]; then mail_key=yes; fi
if [ -n "${RESEND_FROM:-}" ]; then mail_sender=yes; fi
draft_key=
if [ "$1" = "--owner-trial" ]; then draft_key=${OPENAI_API_KEY:-}; fi
account=${TWILIO_ACCOUNT_SID:-}
token=${TWILIO_AUTH_TOKEN:-}
cal=${GOOGLE_CALENDAR_ID:-}
service=${GOOGLE_SERVICE_ACCOUNT_KEY:-}
exec env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=production \
  "PORT=${PORT:-8080}" "DASHBOARD_MODE=$DASHBOARD_MODE" \
  "RAILWAY_PROJECT_ID=$RAILWAY_PROJECT_ID" "RAILWAY_ENVIRONMENT_ID=$RAILWAY_ENVIRONMENT_ID" \
  "RAILWAY_SERVICE_ID=$RAILWAY_SERVICE_ID" "RAILWAY_PUBLIC_DOMAIN=$RAILWAY_PUBLIC_DOMAIN" \
  "GOOGLE_CLIENT_ID=$GOOGLE_CLIENT_ID" "GOOGLE_CLIENT_SECRET=$GOOGLE_CLIENT_SECRET" \
  "OWNER_EMAIL=$OWNER_EMAIL" "JWT_SECRET=$JWT_SECRET" "PUBLIC_BASE_URL=$PUBLIC_BASE_URL" \
  "TWILIO_PHONE_NUMBER=$TWILIO_PHONE_NUMBER" "DATABASE_URL=$DATABASE_URL" \
  "TRIAL_DRAFT_KEY=$draft_key" "TRIAL_STRIPE_KEY=${testkey:-}" "TRIAL_SMS_ACCOUNT=${account:-}" "TRIAL_SMS_TOKEN=${token:-}" \
  "TRIAL_EMAIL_KEY_SET=${mail_key:-}" "TRIAL_SENDER_SET=${mail_sender:-}" \
  "TRIAL_CALENDAR=${cal:-}" "TRIAL_CALENDAR_KEY=${service:-}" \
  "DASHBOARD_ORIGINAL_DATABASE=$DASHBOARD_ORIGINAL_DATABASE" \
  /usr/local/bin/node dist/trial/start.js "$1"
