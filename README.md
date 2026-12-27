# UIR Sport

[![CI](https://github.com/Anas-ELF/Uir-Sport/actions/workflows/ci.yml/badge.svg)](https://github.com/Anas-ELF/Uir-Sport/actions/workflows/ci.yml)

**Sports-field booking for a university campus, deployed on Microsoft Azure.**

Students book one of the eight campus fields (football, basketball, tennis, padel) for the same evening.
The app enforces the booking rules in the database, keeps student-card photos private, and uses an
event-driven Azure Function to send emails and to lift each player's 48-hour booking block on time.

> Originally built for the *Cloud Foundations* course at Université Internationale de Rabat (2026),
> then audited, secured and tested by me for this public version.
> **The full security audit is in [docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md):** 14 findings
> fixed and tested (data exposure, open redirect, HTML injection, upload validation…), plus the
> triage of the CodeQL alerts raised after publication.
> The interface is in French; the code comments are in French too.

The app ran on Azure from November to December 2026; the resources were then deleted to stop the costs.
The screenshots and the [demo video](docs/demo.mp4) (38 s) come from that live deployment, with test data;
other students' names are blurred.

![Home page](docs/images/accueil.png)

| Booking form | Confirmation | Admin page |
|---|---|---|
| ![Booking](docs/images/reservation.png) | ![Confirmation](docs/images/confirmation.png) | ![Admin](docs/images/admin.png) |

---

## Architecture

![Architecture](docs/images/architecture.png)

| Azure service | Plan | Role |
|---|---|---|
| **App Service** (Linux, Python) | B1 | Hosts the Flask site |
| **Azure SQL Database** | Free offer (serverless, auto-pause) | Data + every business rule (`sp_Reserver`) |
| **Storage: Blob** | Standard LRS | Field photos (public container), student cards (**private** container, read through 1-hour SAS links) |
| **Storage: Queue** | Standard LRS | Delayed messages that wake up the Function |
| **Azure Functions** | Flex Consumption, Python | Confirmation email, block lifting, reminder |
| **Communication Services: Email** | Azure-managed domain | Sends the emails |

**How a booking flows**

1. The student submits the form; Flask validates the input and calls the stored procedure `sp_Reserver`.
2. `sp_Reserver` checks all the rules in a single transaction (serialized with `sp_getapplock`),
   inserts the booking and blocks every player for 48 hours.
3. Flask uploads the card photos to the private container, then calls the HTTP Function in the background.
4. The Function schedules two queue messages with a **visibility timeout** (end of block, reminder 1 h
   before the match), then sends the confirmation email.
5. When a message becomes visible, `lever_blocage` lifts the block and deletes the card photos;
   `envoyer_rappel` sends the reminder.

**Why delayed queue messages instead of a timer trigger?** The free Azure SQL database pauses when idle.
A timer polling it every 5 minutes would keep it awake and burn the free monthly quota in a few days.
With delayed messages the Function only runs when there is actual work to do.

## Business rules

| Rule | Description |
|---|---|
| R1 | Matches from 16:00 to 23:00, one hour each (7 slots per field); a slot can only be booked once |
| R2 | Each player gives a 6-digit student code, a name and a photo of the student card |
| R3 | Football: 14 players, basketball: 10, tennis and padel: 2 to 4 |
| R4 | Same-day booking only |
| R5 | Every player of a booking is blocked for 48 hours, all sports included |
| R6 | Bookings open from 08:00 to 14:00 (Morocco time) |

A `mode_demo` flag in the `Parametres` table disables R4 and R6 for demonstrations.

## Security and privacy

What is in place, and why:

| Topic | Measure |
|---|---|
| **Business rules** | Enforced in SQL (`sp_Reserver`), not in the browser. The JavaScript checks are only for user comfort. |
| **SQL injection** | Parameterized queries everywhere; the player list is passed as JSON and parsed with `OPENJSON`. |
| **Data minimization** | The public data endpoint only exposes *which slots are taken*. Names appear only for the booking whose 6-character code is in the URL (confirmation page), and the eligibility check returns a block status without the student's name. The SQL refusal message no longer contains the blocked student's name. |
| **Student cards** | Private Blob container, SAS links valid 1 hour (admin page only), **deleted automatically** when the 48-hour block ends. |
| **Uploads** | Size limit (2 MB per card, 40 MB per request), type checked from the file signature (JPEG/PNG magic bytes), not from the extension. File names are rebuilt server-side. |
| **XSS** | The front end writes user data with `textContent` only; strict Content-Security-Policy (`default-src 'self'`, no inline script); names are HTML-escaped in the emails. |
| **Headers** | CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` (booking codes and SAS links never leak through the Referer), HSTS. |
| **Admin page** | HTTP Basic auth over HTTPS, constant-time password comparison, rate-limited. |
| **Abuse** | Per-IP rate limits (Flask-Limiter) on bookings, the data endpoint and the admin page. |
| **Open redirect** | The 413 handler never redirects to a path taken from the `Referer` header (CWE-601). |
| **Secrets** | Only in App Service / Function App environment variables; `.env` is git-ignored; gitleaks runs in CI and as a pre-commit hook. |
| **Least privilege** | `sql/utilisateur_app.sql` creates one SQL user for the site and one for the Function, each with only the rights it needs. |
| **Robustness** | Expired blocks are ignored and purged by `sp_Reserver` itself, so players are never stuck if the Function call fails. The Function schedules the unblock *before* sending the email. |

How each of these was found and verified is in [docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md).
See [SECURITY.md](SECURITY.md) for the known limitations and how to report a vulnerability.

## Project structure

```
app.py                  Flask site (routes, validation, security headers)
sql_azure.py            SQL connection (pyodbc, or pymssql when no ODBC driver is installed)
templates/  static/     HTML pages, CSS, JavaScript, fonts
function/               Azure Function App (function_app.py + its own copy of sql_azure.py)
sql/schema.sql          Tables, sp_Reserver, views, seed data and SQL self-tests
sql/migrations/         Changes to apply to an existing database
sql/utilisateur_app.sql Least-privilege SQL users
scripts/                Connection check for a local setup
tests/                  pytest suite (no Azure needed)
```

## Run it locally

Requirements: Python 3.12, an Azure SQL database created with `sql/schema.sql`, a storage account with
the containers `terrains` (public read) and `cartes-etudiants` (private). The ODBC Driver 18 for SQL Server
is recommended on Windows; without it, `pymssql` is used.

```bash
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                 # then fill in your own values
python scripts/test_connexion.py     # checks SQL and Blob access
python app.py                        # http://127.0.0.1:5000
```

Without `FUNCTION_URL`, bookings work but no email is sent and blocks expire on their own.

## Deploy to Azure

1. **SQL**: create the database (free offer), run `sql/schema.sql` block by block, then
   `sql/utilisateur_app.sql` with your own passwords.
2. **Storage**: create the two containers; upload the field photos to `terrains`.
3. **Web App** (Linux, Python 3.12): set the environment variables from `.env.example`,
   `SCM_DO_BUILD_DURING_DEPLOYMENT=true`, the startup command
   `gunicorn --bind=0.0.0.0 --timeout 600 app:app`, and enable **HTTPS Only**. Deploy the repository root
   (ZIP deploy from VS Code works).
4. **Communication Services**: create an Email Communication Service with an Azure-managed domain and
   link it to a Communication Services resource.
5. **Function App** (Flex Consumption, Python): set `SQL_CONN`, `QUEUE_CONN` (storage connection string),
   `ACS_CONN`, `SENDER`, then deploy the `function/` folder. Put the `envoyer_confirmation` URL
   (with its function key) in the Web App's `FUNCTION_URL`.

## Tests

```bash
pip install -r requirements-dev.txt   # Linux also needs: sudo apt install unixodbc
ruff check .                          # lint, including security rules (flake8-bandit)
ruff format --check .                 # formatting
pytest -q                             # 90 tests
pip-audit -r requirements.txt -r function/requirements.txt
```

The tests replace SQL Server, Blob Storage, the queues and the email service with in-memory fakes. They cover
page access, admin authentication, data minimization, every input validation, file-signature checks, the
rate limit, the open-redirect fix, SQL error handling, email escaping, and the Function's behaviour when the
email service or the storage fails.

**Not covered by the automated tests:** `sp_Reserver` itself (it needs SQL Server: `sql/schema.sql` ends
with SQL self-tests to run on a real database) and the JavaScript front end (tested manually in a browser).

The same checks run on every push with GitHub Actions, plus a gitleaks scan of the whole history.
Dependabot opens a weekly pull request when a pinned dependency has an update.

## Known limitations

- Student identity is **not verified**: any 6-digit code and any picture are accepted. A real deployment
  would need university sign-in (Microsoft Entra ID).
- Because of that, someone who knows another student's code could book with it and block that student
  for 48 hours.
- The rate limiter stores its counters in memory, per worker. With several instances it would need Redis.
- The eligibility page tells whether a given code is currently blocked (without the name). This is needed
  for the feature, and the endpoint is rate-limited.
- Booking data (names, codes) stays in the database; only the card photos are deleted automatically.

## Roadmap

- Sign-in with university accounts (Microsoft Entra ID) instead of free-text student codes.
- Managed identities instead of connection strings for Storage and SQL.
- Purge of old bookings after a retention period.
- Deployment from GitHub Actions.

## License

[MIT](LICENSE). The fonts in `static/fonts/` (Big Shoulders Display, IBM Plex Sans) are under the
SIL Open Font License, see `static/fonts/licence-ofl.txt`.
