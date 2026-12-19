#!/data/data/com.termux/files/usr/bin/env bash
# CLAUDE AGENT BACKUP — Your Next AI.
# Builds the client if needed, then serves the app on loopback only.
# This is an INDEPENDENT backup that can run separately from the original.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$APP_DIR/.." && pwd)"
PORT="${PORT:-4402}"
CLIENT_PORT="${CLIENT_PORT:-4418}"

cd "$APP_DIR"

export PORT
export CLIENT_PORT

# --- Build the client when dist is missing or older than the sources ----------
needs_build=0
if [ ! -f "client/dist/index.html" ]; then
  needs_build=1
elif [ -d "client/src" ] && [ -n "$(find client/src -newer client/dist/index.html 2>/dev/null | head -1)" ]; then
  needs_build=1
fi

if [ "$needs_build" = "1" ]; then
  echo "==> Building client (vite)..."
  if [ -f "../node_modules/.bin/vite" ]; then
    ../node_modules/.bin/vite build --outDir client/dist
  else
    echo "ERROR: vite not found" >&2
    exit 1
  fi
  echo "==> Client built."
else
  echo "==> Client build is up to date."
fi

# --- Serve -------------------------------------------------------------------
echo ""
echo "  ┌────────────────────────────────────────────┐"
echo "  │  CLAUDE AGENT BACKUP · Your Next AI.       │"
echo "  │  http://127.0.0.1:${PORT}                    │"
echo "  └────────────────────────────────────────────┘"
echo ""

# Unset VITE_DEV_MODE to force production mode (serves client/dist statically)
exec env -u VITE_DEV_MODE -u VITE_DEV_PORT node server/index.js