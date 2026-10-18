#!/usr/bin/env bash
# Deploys Alpha to a fresh Ubuntu/Debian server in one command, with automatic HTTPS - no domain needed.
#   ./deploy/push-to-server.sh root@203.0.113.10                 # demo copy for a client (demo data, demo login)
#   ./deploy/push-to-server.sh root@203.0.113.10 --domain alpha.mycompany.com   # your own domain (point its A record to the server first)
#   ./deploy/push-to-server.sh root@203.0.113.10 --production    # empty system, strict security; prints the admin password once
set -euo pipefail
TARGET="${1:-}"; shift || true
[ -n "$TARGET" ] || { echo "usage: $0 user@server-ip [--domain host] [--production]"; exit 1; }
DOMAIN=""; MODE="demo"
while [ $# -gt 0 ]; do case "$1" in --domain) DOMAIN="$2"; shift 2;; --production) MODE="production"; shift;; *) echo "unknown option $1"; exit 1;; esac; done
HOST="${TARGET#*@}"
if [ -z "$DOMAIN" ]; then
  if [[ "$HOST" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then DOMAIN="${HOST//./-}.sslip.io"; else DOMAIN="$HOST"; fi
fi
cd "$(dirname "$0")/.."
SECRET=$(openssl rand -hex 32); BACKUP=$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-32); ADMINPW="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-20)-Aa1!"
ENVFILE=$(mktemp)
{
  echo "ALPHA_DOMAIN=$DOMAIN"; echo "ALPHA_SECRET_KEY=$SECRET"; echo "ALPHA_BACKUP_KEY=$BACKUP"
  if [ "$MODE" = demo ]; then echo "ALPHA_SEED_DEMO=1"; else echo "ALPHA_SEED_DEMO=0"; echo "ALPHA_ADMIN_USER=admin"; echo "ALPHA_ADMIN_PASSWORD=$ADMINPW"; fi
  echo "SUPABASE_URL="; echo "SUPABASE_SERVICE_KEY="; echo "SUPABASE_BUCKET=alpha-backups"
} > "$ENVFILE"
echo "==> Packing Alpha"
BUNDLE=$(mktemp -t alpha-bundle).tgz
tar czf "$BUNDLE" --exclude=node_modules --exclude=data --exclude=backups --exclude=.git --exclude=docs/guide/img --exclude=docs/guide/imgj --exclude=.env --exclude='*.log' .
echo "==> Uploading to $TARGET (you may be asked for the server password or key passphrase)"
ssh -o StrictHostKeyChecking=accept-new "$TARGET" "mkdir -p /opt/alpha"
scp -q "$BUNDLE" "$TARGET:/opt/alpha/bundle.tgz"
scp -q "$ENVFILE" "$TARGET:/opt/alpha/.env.new"
rm -f "$BUNDLE" "$ENVFILE"
echo "==> Installing and starting (first run takes a few minutes)"
ssh "$TARGET" "cd /opt/alpha && tar xzf bundle.tgz && rm bundle.tgz && bash deploy/vps-setup.sh"
echo
echo "=========================================================="
echo " Alpha is live:  https://$DOMAIN"
if [ "$MODE" = demo ]; then echo " Demo sign-in:   demo / Alpha@2026"; else echo " Administrator:  admin / $ADMINPW   (save it now - shown only once; you will be asked to set up two-factor)"; fi
echo " Keep this safe: backup passphrase  $BACKUP"
echo "=========================================================="
