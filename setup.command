#!/bin/bash
set -e
cd "$(dirname "$0")"
echo "==> Installing dependencies"
npm install
echo "==> Building app"
npm run build
echo "==> Done. Double-click start.command to launch."
read -n 1 -s -r -p "Press any key to close..."
