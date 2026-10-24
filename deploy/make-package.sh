#!/bin/zsh
# Builds a self-contained package: the software (with a freshly seeded demo database), the guides and start scripts.
# usage: deploy/make-package.sh   -> /Volumes/New Volume/Alpha-LIMS-Package.zip
cd "$(dirname "$0")/.." || exit 1
SRC="$PWD"; OUT="${ALPHA_PACKAGE_DIR:-/Volumes/New Volume/Alpha-LIMS-Package}"
rm -rf "$OUT" "$OUT.zip"; mkdir -p "$OUT/Alpha"
rsync -a --exclude data --exclude backups --exclude docs/guide/img --exclude docs/guide/imgj --exclude .git --exclude '*.log' --exclude scratchpad "$SRC/" "$OUT/Alpha/"
T=$(mktemp -d); ALPHA_DATA="$T" /usr/local/bin/node server/seed.js >/dev/null 2>&1
mkdir -p "$OUT/Alpha/data/uploads"; cp -R "$T/uploads/." "$OUT/Alpha/data/uploads/"
/usr/local/bin/node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('$T/alpha.db');d.exec(\"VACUUM INTO '$OUT/Alpha/data/alpha.db'\")"
rm -rf "$T"
cp docs/guide/Alpha-LIMS-User-Guide.pdf docs/guide/Alpha-LIMS-Quick-Start.pdf docs/guide/Alpha-Security-Scaling-Plan.pdf docs/guide/Alpha-Product-Engineering-Handbook.pdf "$OUT/"
cat > "$OUT/START-ALPHA.command" <<'EOS'
#!/bin/bash
cd "$(dirname "$0")/Alpha" || exit 1
if ! command -v node >/dev/null 2>&1; then echo "Node.js 24 or newer is required. Opening the download page..."; open https://nodejs.org; exit 1; fi
echo "Starting Alpha on http://localhost:4300  (sign in: demo / Alpha@2026)  - close this window to stop it."
(sleep 3; open http://localhost:4300) &
exec node server/index.js
EOS
chmod +x "$OUT/START-ALPHA.command"
cat > "$OUT/start-alpha.bat" <<'EOS'
@echo off
cd /d "%~dp0Alpha"
where node >nul 2>nul || (echo Node.js 24 or newer is required. & start https://nodejs.org & pause & exit /b 1)
echo Starting Alpha on http://localhost:4300  (sign in: demo / Alpha@2026)
start "" http://localhost:4300
node server\index.js
pause
EOS
cat > "$OUT/README-FIRST.txt" <<'EOS'
ALPHA LIMS - package contents
=============================
Alpha-LIMS-User-Guide.pdf   Complete user guide (all modules, with screenshots)
Alpha-LIMS-Quick-Start.pdf  Two-page quick-start card
Alpha-Security-Scaling-Plan.pdf  Security controls, scaling roadmap and secure deployment guide
Alpha-Product-Engineering-Handbook.pdf  Requirements, roadmap, backlog, architecture, decisions, quality, operations
START-ALPHA.command         Mac: double-click to start Alpha and open it in your browser
start-alpha.bat             Windows: double-click to start Alpha and open it in your browser
Alpha/                      The software (Node.js application, demo database included in Alpha/data)

Requirements: Node.js 24 or newer (https://nodejs.org). Nothing else to install - dependencies are included.

Sign in:  user name  demo   password  Alpha@2026
Other demo users: manager.demo, checker.demo, engineer.demo, finance.demo, viewer.demo (same password).

Other computers on the network can open  http://<this computer's address>:4300
To start with fresh demo data:  cd Alpha ; npm run reseed      (WIPES the data folder contents)
Your data lives in Alpha/data (alpha.db + uploads). Copy that folder to back it up.
EOS
cd "$(dirname "$OUT")" && zip -qr "$OUT.zip" "$(basename "$OUT")" && ls -la "$OUT.zip"
