# Operations
## Service level objectives (target)
| SLI | SLO |
|---|---|
| Availability (`/api/health/ready` 200) | 99.5% monthly (single node), 99.9% after phase 1 |
| Latency (p95, API) | < 300 ms |
| Error rate (5xx) | < 0.5% of requests |
| Backup freshness | newest encrypted backup < 26 h old; restore drill each quarter |

## Monitoring
- Probes: `GET /api/health/live` (process), `GET /api/health/ready` (database + storage). Use these in the load balancer and an external uptime monitor.
- Metrics: `GET /api/metrics` (administrators) or `?format=prometheus` for Prometheus/Grafana: uptime, requests by class, average latency, slow requests, in-flight, memory, database size, sessions.
- Logs: errors, 4xx/5xx and slow (> 1.5 s) requests as JSON lines with request id (`ALPHA_LOG=json`); `ALPHA_LOG_ALL=1` logs every request. The id is returned to the user as the error reference.
- Security: Security centre health score and events; alert on repeated `login-locked` events.

## Runbooks
| Situation | Action |
|---|---|
| Site down | check container/process; `curl /api/health/live`; read last log lines; restart; if the database is corrupt restore the newest backup |
| Slow | `/api/metrics` top routes; check database size and disk; look for long reports; restart if memory grows |
| Suspected breach | Security centre: sign out and reset 2FA for affected users, rotate `ALPHA_SECRET_KEY` (users re-enrol MFA), review audit, restore from a known-good backup if needed, notify per policy |
| Disk almost full | prune old backups (`ALPHA_BACKUP_KEEP`), archive uploads, grow the volume |
| Restore drill | `deploy/backup.js restore`, start on a spare port, sign in, compare record counts |

## Capacity guide (single node)
Comfortable: tens of concurrent users, hundreds of thousands of records, tens of GB of uploads. Revisit when sustained concurrent users exceed ~100, database > 5 GB, or you need more than one server (phase 1).
