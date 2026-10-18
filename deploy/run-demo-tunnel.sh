#!/bin/zsh
# Public https address for the client demo (Cloudflare quick tunnel, no account needed).
# http2 + IPv4: this network drops Cloudflare's QUIC/UDP connection.
exec "$HOME/.local/bin/cloudflared" tunnel --no-autoupdate --protocol http2 --edge-ip-version 4 --url http://localhost:4301
