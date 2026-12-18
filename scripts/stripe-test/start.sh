#!/bin/sh
# Clear preloads/provider/profile variables before any Node process starts.
set -eu
exec env -i PATH="$PATH" HOME=/tmp \
  STRIPE_LOCAL_TEST="${STRIPE_LOCAL_TEST:-}" \
  STRIPE_LOCAL_MODE="${STRIPE_LOCAL_MODE:-}" \
  STRIPE_LOCAL_ORIGIN="${STRIPE_LOCAL_ORIGIN:-}" \
  STRIPE_LOCAL_DATABASE_URL="${STRIPE_LOCAL_DATABASE_URL:-}" \
  STRIPE_LOCAL_KEY="${STRIPE_LOCAL_KEY:-}" \
  STRIPE_LOCAL_ACCOUNT="${STRIPE_LOCAL_ACCOUNT:-}" \
  STRIPE_LOCAL_WEBHOOK_SECRET="${STRIPE_LOCAL_WEBHOOK_SECRET:-}" \
  RAILWAY_PROJECT_ID="${RAILWAY_PROJECT_ID:-}" \
  NODE_ENV="${NODE_ENV:-}" \
  node node_modules/tsx/dist/cli.mjs scripts/stripe-test/run.ts
