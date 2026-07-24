#!/usr/bin/env bash
set -e

# Host gcloud login is mounted read-only (e.g. systemtraderjk3@gmail.com).
# gcloud rewrites credentials.db, so copy into a writable CLOUDSDK_CONFIG.
if [[ -n "${GCLOUD_CONFIG_RO:-}" && -d "$GCLOUD_CONFIG_RO" ]]; then
  export CLOUDSDK_CONFIG="${CLOUDSDK_CONFIG:-/tmp/gcloud-config}"
  rm -rf "$CLOUDSDK_CONFIG"
  mkdir -p "$CLOUDSDK_CONFIG/logs"
  cp -a "$GCLOUD_CONFIG_RO"/. "$CLOUDSDK_CONFIG"/
  mkdir -p "$CLOUDSDK_CONFIG/logs"
  echo "[app] gcloud config copied from $GCLOUD_CONFIG_RO -> $CLOUDSDK_CONFIG"
  if command -v gcloud >/dev/null 2>&1; then
    gcloud auth list 2>/dev/null | head -20 || true
  fi
fi

export CLOUDSDK_CORE_DISABLE_PROMPTS=1

npx prisma migrate deploy

npm start &
WEB_PID=$!
npm run transcription-worker &
TW_PID=$!

trap 'echo "[app] shutting down"; kill -TERM "$WEB_PID" "$TW_PID" 2>/dev/null' TERM INT

wait -n "$WEB_PID" "$TW_PID"
EXIT_CODE=$?
echo "[app] a process exited (code $EXIT_CODE), stopping the others"
kill -TERM "$WEB_PID" "$TW_PID" 2>/dev/null
exit "$EXIT_CODE"
