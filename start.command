#!/bin/bash
set -e
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "Missing .env. Copy .env.example to .env and fill in your RingCentral credentials."
  read -n 1 -s -r -p "Press any key to close..."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Installing dependencies (first run)..."
  npm install
fi

if [ ! -d web/dist ] || [ ! -d server/dist ]; then
  echo "Building app (first run)..."
  npm run build
fi

PORT="$(grep -E '^PORT=' .env | cut -d= -f2 | tr -d '\r' | head -n1)"
PORT="${PORT:-8765}"

(sleep 2 && open "http://localhost:${PORT}") &
exec npm run start
