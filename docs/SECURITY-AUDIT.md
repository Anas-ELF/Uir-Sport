# Security audit of UIR Sport

I wrote the first version of this app for a cloud course. Before publishing it, I audited it the way
I would audit someone else's code: read everything, list what an attacker could reach, write a test
that reproduces each problem, fix it, and keep the test so the problem cannot come back.

This document lists what I found, how I fixed it, and what is still open.

## Scope and method

- **Code reviewed:** the Flask site (`app.py`), the SQL access layer (`sql_azure.py`), the Azure
  Function (`function/function_app.py`), the stored procedure `sp_Reserver` and the front-end JavaScript.
- **References:** OWASP Top 10 (2021), CWE, and the OWASP ASVS chapters on input validation,
  data protection and configuration.
- **Tools:** manual review, pytest, ruff with the flake8-bandit security rules, pip-audit, gitleaks,
  and GitHub CodeQL once the repository was public.
- **Rule I followed:** no finding is called fixed without a test or a measurement that shows it.

## Attack surface

| Entry point | Who can reach it | What it touches |
|---|---|---|
| `GET /donnees.js` | Anyone | Bookings and blocks of the day |
| `GET /<page>.html` | Anyone | Files on disk |
| `POST /reserver` | Anyone | SQL procedure, Blob upload, Function call |
| `GET /admin.html`, `/admin/donnees.js` | Admin (Basic auth) | Emails, SAS links to student cards |
| Function `envoyer_confirmation` (HTTP) | Holder of the function key | Emails, queue messages |
| Queue messages | Storage account only | Block lifting, card deletion |

## Findings

| # | Severity | Finding | Reference | Fix | Proof |
|---|---|---|---|---|---|
| 1 | High | The public `donnees.js` returned the name and student code of every player and every blocked student of the day: anyone could collect them. | OWASP A01, CWE-359 | Public data reduced to taken slots. Names only for the booking whose code is in the URL; a code lookup returns a status without the name. | `test_donnees_publiques_sans_donnees_personnelles` |
| 2 | Medium | The SQL refusal message for a blocked player contained the player's name, so a code could be turned into a name. | CWE-203 | Message without the name. | Code review (needs SQL Server to run) |
| 3 | Medium | If the Function call failed, players stayed blocked forever, and the next booking hit a primary-key error. | Availability | `sp_Reserver` ignores and purges expired blocks itself. | Code review (needs SQL Server to run) |
| 4 | Medium | In the Function, a failed email stopped the unblock from being scheduled. | Availability | Unblock scheduled first, email sent after, in its own `try`. | `test_echec_email_n_empeche_pas_la_levee_du_blocage` |
| 5 | Medium | The booking owner's name was inserted raw into the HTML email. | CWE-79 / CWE-80 | `html.escape`. | `test_email_echappe_le_html` |
| 6 | Medium | Open redirect in the 413 handler: the redirect path came from the `Referer` header (`//evil.example`). | CWE-601 | Always redirects to `/reserver.html`, keeping only two validated parameters. | `test_redirection_ouverte_impossible_apres_413` |
| 7 | Medium | Uploads were checked by extension only. | CWE-434 | File signature checked (JPEG/PNG magic bytes); stored name and content type rebuilt server-side. | `test_reservation_fichier_qui_n_est_pas_une_image` |
| 8 | Medium | Student-card photos (identity documents) were kept forever. | Data minimization | Deleted by the Function when the 48-hour block ends; notice added to the form. | `test_lever_blocage_supprime_blocages_et_cartes` |
| 9 | Medium | No security headers. | OWASP A05 | Strict CSP (`default-src 'self'`, no inline script), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, HSTS. | `test_entetes_de_securite` |
| 10 | Medium | No rate limiting on bookings or on the admin page. | OWASP A04, CWE-307 | Per-IP limits with Flask-Limiter, real client IP read through `ProxyFix`. | `test_limitation_des_reservations` |
| 11 | Low | Owner name, email and player names validated only in the browser; more than 14 players silently ignored. | Input validation | Server-side length and format checks; explicit refusal. | `test_reservation_saisie_invalide`, `test_reservation_trop_de_joueurs` |
| 12 | Low | The site and the Function used the SQL server admin account. | Least privilege | `sql/utilisateur_app.sql` creates two users with only the rights each one needs. | Not run (needs SQL Server) |
| 13 | Low | `app.run(debug=True)` would expose the Werkzeug debugger if started that way. | CWE-489 | Debug only with `FLASK_DEBUG=1`. | Code review |
| 14 | Low | `.env.exemple` contained the real SQL server name and admin login. | Information disclosure | `.env.example` with placeholders only. | gitleaks, manual grep |

**Regression check:** I ran the new tests against the original code. 31 of them failed (23 for the
site, 8 for the Function), which shows that they really detect the problems above.

## Findings from CodeQL, after publication

CodeQL ran on the public repository and raised two High alerts. Both are worth reading, because
they show two different outcomes of a scanner alert.

| Alert | Verdict | What I did |
|---|---|---|
| `py/path-injection`: the page name from the URL reached `send_from_directory` and `open`. | **Fixed.** It was already filtered by an allow-list, so not exploitable, but the analyzer could not prove it. | The file name now comes from a fixed dictionary, never from the URL. CodeQL closed the alert on its next run. |
| `py/polynomial-redos` on the email regular expression. | **False positive for this code, dismissed with a written reason.** | The old pattern did backtrack: about 0.9 s on a 16,000-character input. I rewrote it without ambiguity anyway. CodeQL still flagged the new one because it assumes an unanchored search. I measured its own inputs: 179 s with `re.search`, 0.003 s with `re.fullmatch`, which is what the code uses, after a 150-character limit. A test (`test_email_pas_de_redos`) keeps this guarantee. |

## Supply chain and CI

- Dependencies pinned to exact versions; `pip-audit` runs on every push (no known vulnerability at
  publication).
- Dependabot opens weekly updates. Two incidents taught me something:
  - a pinned package (`azure-functions` 2.x) required Python 3.13 while the runtime is 3.12, so it broke
    the install. I pinned a compatible version and added an `ignore` rule so Dependabot does not
    propose it again;
  - three packages are pinned in both requirements files, so Dependabot updated them separately and
    created conflicts. One Dependabot group now covers both directories.
- Branch ruleset on `main`: the `tests` and `secrets` checks must pass before a merge; deletion and
  force push are blocked.
- gitleaks scans the full history in CI and as a pre-commit hook; GitHub secret scanning with push
  protection is on. No secret was found.

## What is still open

- Student identity is self-declared: anyone who knows a student's code can book with it and block
  that student for 48 hours. A real deployment needs university sign-in (Microsoft Entra ID).
- The rate limiter keeps its counters in memory, per worker.
- Connection strings use storage and ACS account keys; managed identities and Key Vault would remove them.
- Booking data (names, codes) has no retention period; only card photos are deleted automatically.
- After deployment, Google Safe Browsing flagged the site as phishing: a form collecting
  identity-card photos on a shared `azurewebsites.net` subdomain matches phishing patterns.
  A university domain and sign-in would avoid it. I reported the false positive to Google.
