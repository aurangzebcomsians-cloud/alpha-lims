# Alpha LIMS - Security

## What is in place (v8 hardening)
| Area | Control |
|---|---|
| Sign-in | Per-account lockout (5 failures: 5 min standard / 30 min strict), per-address failure limit, identical error for unknown user and wrong password, constant-time password check, scrypt hashing |
| Two-factor | TOTP (RFC 6238, works with Google/Microsoft Authenticator, Authy, 1Password), 8 one-time recovery codes, replay protection, secrets encrypted at rest (AES-256-GCM), enforceable per role |
| Sessions | Random 256-bit token in an HttpOnly, SameSite, Secure (behind HTTPS) cookie; only the SHA-256 is stored; rotated at sign-in; idle timeout (4 h standard / 30 min strict) and 12 h absolute; other devices signed out on password change; administrators can sign users out |
| Passwords | Minimum length and character-class rules by profile, common-password and user-name checks (strict), forced change for admin-set passwords (strict) |
| Browser protection | Strict Content-Security-Policy (no inline scripts), HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP/CORP, `Cache-Control: no-store` on API/print/file responses, CSRF header required on every state-changing call |
| Uploads | Served as downloads unless the file really is a PDF/PNG/JPEG/GIF/WebP (magic-number check); sandbox CSP on every file response |
| Audit | Every login, failure, lockout, MFA change, password change, policy change and administrative action is recorded; Security centre shows health score, users and events |
| Backups | `deploy/backup.js`: AES-256-GCM encrypted database + uploads, retention, optional copy to Supabase Storage, verify and restore commands |
| Runtime | Docker image runs as non-root, read-only filesystem, no Linux capabilities, private network; TLS terminated by Caddy |

## Security profiles
*Standard* keeps the demo easy to use. *Strict* (Security centre > Policy, or automatically when `server/create-admin.js` creates the first admin) enforces 12-character mixed passwords, 30-minute idle timeout, 30-minute lockouts, two-factor for administrators, managers and finance, hides the demo hint and forces new passwords to be changed at first sign-in.

## Before real use - checklist
1. Run behind HTTPS (Caddy in `docker-compose.yml`, or any TLS reverse proxy / Cloudflare). Set `ALPHA_TRUST_PROXY` so client addresses are correct.
2. Apply the **Strict** profile and enrol two-factor for every privileged account.
3. Change or delete every demo account (`demo`, `manager.demo`, ...). Password `Alpha@2026` is public.
4. Set `ALPHA_SECRET_KEY` and `ALPHA_BACKUP_KEY` (see `.env.example`). Keep them out of git and out of chat.
5. Schedule `deploy/backup.js create` (the compose `backup` service does it daily) and **test a restore**.
6. Put a WAF / DDoS layer in front (Cloudflare) and restrict the origin to it.
7. Arrange an independent penetration test before go-live and after major changes.

## Known limits (honest)
- Alpha has not been independently penetration-tested or certified (ISO 27001, SOC 2).
- SQLite is a single-node database: fine for one laboratory, not for horizontal scaling (see the roadmap in `docs/Alpha-Security-Scaling-Plan.pdf`).
- Authentication is built in; for enterprise single sign-on use an identity provider (roadmap phase 2).
- No virus scanning of uploads yet (roadmap).

## Reporting a vulnerability
Email the system owner privately; do not open a public issue. Include steps to reproduce.
