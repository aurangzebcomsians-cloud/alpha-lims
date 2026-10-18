# Deploying Alpha LIMS

## Option A - Docker Compose (recommended for a server)
Requirements: a Linux server (2 vCPU / 4 GB is plenty), Docker + Compose, a domain name pointing to it, ports 80/443 open.
```bash
git clone <your repo> alpha && cd alpha
cp .env.example .env          # edit: ALPHA_DOMAIN, ALPHA_SECRET_KEY, ALPHA_BACKUP_KEY, admin password
docker compose up -d --build
docker compose logs -f app
```
First start creates the administrator (`ALPHA_ADMIN_USER` / `ALPHA_ADMIN_PASSWORD`, strict profile). Sign in at `https://<domain>`; Alpha asks you to enrol two-factor before anything else. Use `ALPHA_SEED_DEMO=1` instead to load the demo data.
Caddy obtains and renews the HTTPS certificate automatically. Only ports 80/443 are exposed; the app and its data live on a private network and volumes.

### Backups
The `backup` service writes encrypted copies to the `alpha-backups` volume every 24 h (set `SUPABASE_*` in `.env` to also copy them to a private Supabase Storage bucket).
```bash
docker compose exec backup node deploy/backup.js verify /backups/alpha-db-<stamp>.bak.enc
docker compose run --rm backup node deploy/backup.js restore /backups/alpha-db-<stamp>.bak.enc /tmp/alpha.db   # then copy into the data volume with the app stopped
```
Practise a restore at least quarterly.

### Updating
```bash
git pull && docker compose up -d --build     # schema changes apply automatically at start
```

## Option B - plain Node.js (small office)
Node 24+, `npm ci --omit=dev`, `ALPHA_DATA=/var/lib/alpha NODE_ENV=production node server/index.js`, behind a reverse proxy with HTTPS. Create the first admin with `ALPHA_ADMIN_PASSWORD=... node server/create-admin.js`.

## Option D - always-on link that works when your computer is off (one command)
1. Rent a small server (about US$5/month, 1-2 vCPU, 2 GB RAM, **Ubuntu 24.04**) at any provider (Hetzner, DigitalOcean, Vultr, AWS Lightsail, Oracle Cloud ...). Add your SSH key or note the root password. Note its public IP address.
2. On your computer, from the Alpha folder:
```bash
./deploy/push-to-server.sh root@<server-ip>                          # client demo, free HTTPS address <ip>.sslip.io
./deploy/push-to-server.sh root@<server-ip> --domain alpha.example.com   # your own domain (add an A record to the IP first)
./deploy/push-to-server.sh root@<server-ip> --production             # empty system, strict security, one-time admin password
```
The script installs Docker, opens only ports 22/80/443, generates fresh secrets, starts Alpha behind Caddy with automatic HTTPS and prints the link. Re-run it to update; existing data and secrets are kept.

## Option E - free hosted demo link (Render, no server needed)
Push the project to a private GitHub repository, then on render.com choose **New > Blueprint**, select the repository (it reads `render.yaml`) and press Apply. After the first build Render gives a permanent `https://alpha-lims-demo.onrender.com` style link. Free instances sleep after 15 minutes without visits (the next visit takes about a minute to wake) and start from fresh demo data each time they restart, so open the link a couple of minutes before a client meeting. A free uptime monitor pinging `/api/health` every 5 minutes keeps it awake. For permanent data, use Option D (a small paid server).

## Option C - quick client demo
`cloudflared tunnel --url http://localhost:4300` gives a temporary HTTPS address (changes every time; not for production).

## Environment variables
| Variable | Purpose |
|---|---|
| `ALPHA_DOMAIN` | public host name (Caddy) |
| `ALPHA_SECRET_KEY` | encrypts MFA secrets and signs sign-in tickets - **do not lose it** (users would have to re-enrol MFA) |
| `ALPHA_BACKUP_KEY` | passphrase for encrypted backups - **without it backups cannot be restored** |
| `ALPHA_ADMIN_USER`, `ALPHA_ADMIN_PASSWORD` | first administrator (first start only) |
| `ALPHA_SEED_DEMO` | `1` loads demo data on first start |
| `ALPHA_TRUST_PROXY` | which proxies to trust for client IP / HTTPS (compose sets it) |
| `ALPHA_DATA`, `PORT`, `ALPHA_HOST` | data folder, port, bind address |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET` | optional cloud copy of backups |

## Scaling path
One container handles a laboratory comfortably. For many users or sites follow the phased plan in `docs/Alpha-Security-Scaling-Plan.pdf` (PostgreSQL, API service, managed identity, object storage, observability, multi-tenancy).
