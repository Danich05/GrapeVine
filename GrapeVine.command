#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is required to run GrapeVine. Install it from https://www.python.org/downloads/ and try again."
  read -r -p "Press Enter to close..."
  exit 1
fi
exec python3 "$DIR/grapevine.py" "$@"
