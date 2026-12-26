# Security policy

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private reporting instead:
*Security* tab → *Report a vulnerability*. I will answer as soon as I can.

This is a student project with no production deployment: the Azure resources used for the course
demonstration have been deleted.

## Threat model in short

| Asset | Threat | Mitigation |
|---|---|---|
| Student card photos | Public access, long retention | Private container, 1-hour SAS links for the admin only, deletion when the block ends |
| Names and student codes | Enumeration from the public site | Public data limited to taken slots; name never returned for a code lookup |
| Booking rules | Bypass from the browser | All rules in `sp_Reserver`, inside a serialized transaction |
| Admin page | Brute force | Basic auth over HTTPS, constant-time comparison, rate limit |
| Secrets | Leak in the repository | Environment variables only, `.env` git-ignored, gitleaks in CI and pre-commit |
| Database | Compromised app credentials | Separate least-privilege SQL users (`sql/utilisateur_app.sql`) |

## Known limitations

- No real identity check: the student code is self-declared (see README, *Known limitations*).
- Basic auth has no logout and no account lockout; the rate limit is per worker and in memory.
- The connection strings use account keys. Managed identities would remove these secrets entirely.
