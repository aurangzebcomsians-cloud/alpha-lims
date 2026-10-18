#!/bin/zsh
# Public client-demo instance: separate port and separate data copy.
cd "$(dirname "$0")/.." || exit 1
export PORT=4301 ALPHA_DATA="${ALPHA_DEMO_DATA:-/Volumes/New Volume/Alpha-demo-data}"
[ -f "$ALPHA_DATA/alpha.db" ] || ./deploy/make-demo-copy.sh
exec /usr/local/bin/node server/index.js
