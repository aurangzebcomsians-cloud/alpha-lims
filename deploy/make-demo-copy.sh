#!/bin/zsh
# Creates (or resets) the separate data folder used by the public client-demo instance.
# Whatever a client does there never touches the main Alpha data.
cd "$(dirname "$0")/.." || exit 1
DEST="${ALPHA_DEMO_DATA:-/Volumes/New Volume/Alpha-demo-data}"
rm -rf "$DEST"; mkdir -p "$DEST/uploads"
/usr/local/bin/node -e "
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('data/alpha.db');
db.exec(\"VACUUM INTO '$DEST/alpha.db'\");
db.close();
"
cp -R data/uploads/. "$DEST/uploads/" 2>/dev/null
echo "Demo data ready in $DEST"
