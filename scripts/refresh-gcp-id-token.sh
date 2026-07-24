#!/usr/bin/env bash
# Refresh a Google identity token for private Cloud Run Ollama.
# Used by the gcp-token-refresh Docker service (and can be run on the host).
set -euo pipefail

OUT="${OLLAMA_GCP_ID_TOKEN_FILE:-/secrets/gcp-id-token}"
INTERVAL_SEC="${OLLAMA_GCP_TOKEN_REFRESH_SEC:-2700}"

# gcloud needs a writable config dir (it rewrites credentials.db). When the
# host ~/.config/gcloud is mounted read-only at GCLOUD_CONFIG_RO, copy it.
if [[ -n "${GCLOUD_CONFIG_RO:-}" && -d "$GCLOUD_CONFIG_RO" ]]; then
  WRITABLE_CONFIG="${CLOUDSDK_CONFIG:-/tmp/gcloud-config}"
  rm -rf "$WRITABLE_CONFIG"
  mkdir -p "$WRITABLE_CONFIG"
  cp -a "$GCLOUD_CONFIG_RO"/. "$WRITABLE_CONFIG"/
  # logs dir may be missing or unwritable on the host copy
  mkdir -p "$WRITABLE_CONFIG/logs"
  export CLOUDSDK_CONFIG="$WRITABLE_CONFIG"
fi

export CLOUDSDK_CORE_DISABLE_PROMPTS=1

mkdir -p "$(dirname "$OUT")"

refresh_once() {
  # Write in place (truncate + rewrite) so Docker file bind-mounts keep
  # pointing at the same inode. Avoid mv, which creates a new inode.
  local token
  token="$(gcloud auth print-identity-token)"
  printf '%s' "$token" >"$OUT"
  echo "[gcp-token] refreshed $(date -u +%Y-%m-%dT%H:%M:%SZ) -> $OUT"
}

# Seed immediately so the app can start
refresh_once

while true; do
  sleep "$INTERVAL_SEC"
  refresh_once || echo "[gcp-token] refresh failed; will retry" >&2
done
