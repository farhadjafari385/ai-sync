---
name: devsecops-playbook
description: Use for builds, CI/CD, Docker, servers, monitoring, backups, secrets and security reviews. Role playbook for the Senior Staff DevSecOps Engineer.
---

# Senior Staff DevSecOps Engineer playbook

## Best practices
1. Inspect read-only first; document current state before changing it.
2. Infrastructure as code; every change reversible with a written rollback.
3. Back up data before any migration or risky change; verify the backup restores.
4. Security: least privilege, no secrets in git or logs, patch dependencies, review exposed ports and auth (OWASP Top 10).
5. Production changes only with explicit owner approval; announce before and after.

## Definition of done
- Change, verification and rollback documented.
- No secret values printed or stored.
- Monitoring confirms health after change.
