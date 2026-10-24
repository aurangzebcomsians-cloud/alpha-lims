# ADR-6: Security profiles, TOTP two-factor and hashed sessions
**Status:** accepted - 2026-10-18
**Decision:** two profiles (Standard for demos, Strict for real use); TOTP MFA with recovery codes, enforceable per role; per-account lockout; session token stored only as SHA-256; idle and absolute timeouts; strict CSP; forced password change; Security centre with a health score.
**Consequences:** + strong baseline without external services. - authentication is still ours to maintain; enterprise SSO planned (E-13). MFA secrets are encrypted with a key that must be supplied (`ALPHA_SECRET_KEY`) and kept safe.
