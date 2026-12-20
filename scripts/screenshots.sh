#!/usr/bin/env bash
#
# Screenshots of the app with sample data, on a throwaway data folder.
#
#   bash scripts/screenshots.sh <out-folder> [page ...]
#   LOOK=calm THEME=dark bash scripts/screenshots.sh /tmp/shots /focus /projects
#
# Pages default to the main sections. LOOK is loud (default) or calm, THEME is
# light (default) or dark; WIDTH, HEIGHT and PORT can be set too. Next allows
# one dev server per folder, so stop `npm run dev` in this checkout first.
set -euo pipefail

[ $# -ge 1 ] || { echo "usage: screenshots.sh <out-folder> [page ...]" >&2; exit 2; }
mkdir -p "$1"
OUT="$(cd "$1" && pwd)"
shift
[ $# -gt 0 ] || set -- /focus /research /projects /jobs /apply /events

cd "$(dirname "${BASH_SOURCE[0]}")/.."
PORT="${PORT:-4398}"
! curl -s -o /dev/null "http://localhost:$PORT" || { echo "Port $PORT is in use; set PORT." >&2; exit 1; }

DATA="$(node -p 'require("fs").mkdtempSync(require("path").join(require("os").tmpdir(), "ts-shots-"))')"
export TOTAL_SUBMISSION_DATA_DIR="$DATA" TOTAL_SUBMISSION_DOCUMENTS_DIR="$DATA/docs"
unset TOTAL_SUBMISSION_DB
SERVER=""
cleanup() {
  [ -z "$SERVER" ] || { kill "$SERVER" 2>/dev/null; wait "$SERVER" 2>/dev/null; } || true
  rm -rf "$DATA"
}
trap cleanup EXIT

npx tsx scripts/screenshot-data.ts >/dev/null
node node_modules/next/dist/bin/next dev --port "$PORT" >"$DATA/server.log" 2>&1 &
SERVER=$!
for _ in $(seq 60); do
  curl -fs -o /dev/null "http://localhost:$PORT/api/health" && break
  kill -0 "$SERVER" 2>/dev/null || { cat "$DATA/server.log" >&2; exit 1; }
  sleep 1
done

args=()
for page in "$@"; do
  name="$(echo "${page#/}" | tr '/?=&' '----')"
  args+=("http://localhost:$PORT$page" "$OUT/${name:-home}.png")
done
swift scripts/screenshot.swift "${WIDTH:-1280}" "${HEIGHT:-900}" "${args[@]}"
