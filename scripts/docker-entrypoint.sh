#!/usr/bin/env bash
set -e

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
