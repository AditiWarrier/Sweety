# Sweety — Blood Glucose Tracker

Sweety is a full-stack blood glucose tracker built for the Kenpath Junior Full Stack Developer assessment. Patients can manage their readings, visualize historical trends and securely share their glucose history with authorized doctors through read-only access. Sweety also supports scheduled reminder logs and deployment with Docker Compose.

[Native setup](#1-installation-and-setup) · [Docker Compose](#4-docker-compose-setup) · [Demo accounts](#5-demo-data-and-accounts) · [Tests](#6-running-tests) · [API](#10-api-reference) · [Notes](#12-notes)

## 1. Installation and Setup

Clone the [public repository](https://github.com/AditiWarrier/Sweety) using Git. Commands use PowerShell and start at the repository root unless a different directory is specified.

```powershell
git clone https://github.com/AditiWarrier/Sweety.git
Set-Location Sweety
```

**For the complete stack in Docker**, go directly to [Section 4](#4-docker-compose-setup). For native development, install Node.js 24.15+ in the 24.x line with npm (verified on 24.24.0) and PostgreSQL 18 with command-line tools (verified on 18.7). Redis 7.4 is needed for reminders and optional for reports. The commands below use Docker Desktop with Linux containers for Redis.

Install both locked dependency trees, including the frontend build and test tools.

```powershell
npm ci --prefix server --ignore-scripts
npm ci --prefix client --include=dev --ignore-scripts
```

## 2. Database Setup and Environment Configuration

Install PostgreSQL with its command-line tools on `PATH`. On Windows, run `Get-Service *postgres*` to find the service name. Start it if needed in elevated PowerShell. On other systems, use your service manager instead.

Run `Start-Service postgresql-x64-18` for the default Windows installation. Check the default `postgres` database first. Once the server accepts connections, create the application login and database as an administrator. Skip the creation commands if both already exist. Keep the new role password for `server/.env`.

```powershell
pg_isready -h localhost -p 5432 -U postgres -d postgres
createuser -h localhost -U postgres --login --pwprompt sweety_app
createdb -h localhost -U postgres --owner=sweety_app sweety
```

Copy the [server template](server/.env.example) and [client template](client/.env.example) once. Generate a random JWT signing secret directly in the new server file.

```powershell
if ((Test-Path server/.env) -or (Test-Path client/.env)) { throw 'Preserve existing configuration and edit it manually.' }
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
$secret = node -p "require('node:crypto').randomBytes(32).toString('hex')"
if ($LASTEXITCODE -ne 0 -or $secret.Length -ne 64) { throw 'Secret generation failed' }
(Get-Content server/.env -Raw).Replace('replace_with_random_secret', $secret) | Set-Content server/.env -Encoding ascii
Remove-Variable secret
```

Edit `server/.env` and set `PGUSER=sweety_app` and `PGPASSWORD` to the role password. Put `VITE_*` settings in `client/.env` and other runtime settings in `server/.env`. Restart affected processes after edits. Keep quotes around values containing spaces or `#`. Confirm the database target before initializing. **Never commit private environment files.** Vite exposes `VITE_*` values to the browser, so keep all secrets on the server.

| Variable | Required | Purpose and example or default |
| --- | --- | --- |
| `PGHOST`, `PGPORT` | Yes | PostgreSQL host and port, `localhost` and `5432` |
| `PGDATABASE`, `PGUSER` | Yes | Database and owning role, `sweety` and `sweety_app` |
| `PGPASSWORD` | Yes | Private password for that role |
| `JWT_SECRET` | Yes | Independent signing key, at least 32 bytes. Use the generated value above. |
| `FRONTEND_ORIGIN` | Native browser | Allowed origin, `http://localhost:5173` |
| `PORT` | No | Express port, default `3000` |
| `APP_TIMEZONE` | No | Calendar and worker time zone, default `Asia/Kolkata` |
| `REDIS_URL` | Worker and trigger | `redis://127.0.0.1:6379`. Omit to disable API caching. |
| `REPORT_CACHE_TTL` | No | Cache lifetime in seconds, 1–3600, default 300 |
| `REPORT_CACHE_DEBUG` | No | `true` enables `X-Report-Cache` outside production. Default `false`. |
| `NODE_ENV` | No | `production` suppresses cache diagnostics |
| `REMINDER_TIME` | No | Local 24-hour `HH:mm`, default `21:00` |
| `REMINDER_QUEUE` | No | Shared worker and trigger queue, default `sweety-reminders` |
| `VITE_API_BASE_URL` | Native client | API prefix, `http://localhost:3000/api` |
| `VITE_APP_TIMEZONE` | No | Match `APP_TIMEZONE`, default `Asia/Kolkata` |

| Operator or test variable | Required | Purpose |
| --- | --- | --- |
| `DOCTOR_PASSWORD` | Only for `db:doctor` | Temporary password input for a new doctor. See Section 5. |
| `PG_BIN` | Only for nonstandard test installations | Directory containing `initdb` and `pg_ctl`. See Section 6. |

Confirm the target database, then run `npm run db:init --prefix server` from the root. The additive [schema](server/db/schema.sql) can be reapplied without resetting records.

## 3. Running the Application

Keep PostgreSQL running. For a new Redis container, start Docker Desktop and run once.

```powershell
docker run -d --name sweety-redis -p 127.0.0.1:6379:6379 redis:7.4-alpine
```

If the container already exists and is stopped, run `docker start sweety-redis` instead. Verify with `docker exec sweety-redis redis-cli ping` and expect `PONG`.

Open three separate terminals at the repository root. Keep each process running.

| Terminal | Directory | Command inside that directory |
| --- | --- | --- |
| 1 · Express | `Set-Location server` | `npm start` |
| 2 · Vite | `Set-Location client` | `npm run dev` |
| 3 · BullMQ | `Set-Location server` | `npm run worker` |

Open [Sweety](http://localhost:5173), register a patient or [seed demo accounts](#5-demo-data-and-accounts). The [API server](http://localhost:3000) serves requests under `/api`. Its [health check](http://localhost:3000/health) returns `{"status":"ok"}`. If Vite uses another port, update `FRONTEND_ORIGIN` accordingly.

The API can serve reports from PostgreSQL while Redis is unavailable. Jobs require Redis and a running worker to process them. From a fourth terminal in `server`, run `npm run remind` to enqueue today's reminders for **all eligible patients**. Watch the worker console. A manual run can consume that day's reminder. Use Ctrl+C to stop each process. See [Redis operations](server/REDIS.md) and [reminder scheduling](server/REMINDERS.md).

## 4. Docker Compose Setup

Compose needs Docker Desktop with Linux containers (WSL 2 on Windows), Engine 25+ and Compose 2.24+. Its PostgreSQL and Redis volumes are separate from native development. No host Node.js, PostgreSQL or Redis installation is needed.

From the repository root, copy the [Compose template](.env.compose.example) and generate two independent random secrets. The following PowerShell block stops if a private file already exists.

```powershell
if (Test-Path .env.compose) { throw 'Keep the existing .env.compose file.' }
function New-SweetySecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-', '')
}
$config = Get-Content .env.compose.example -Raw
$config = $config.Replace('POSTGRES_PASSWORD=', 'POSTGRES_PASSWORD=' + (New-SweetySecret))
$config = $config.Replace('JWT_SECRET=', 'JWT_SECRET=' + (New-SweetySecret))
Set-Content -LiteralPath .env.compose -Value $config -Encoding ascii
Remove-Variable config
```

| Compose variable | Required | Purpose and example or default |
| --- | --- | --- |
| `POSTGRES_DB`, `POSTGRES_USER` | Yes | Initial database and role, both `sweety` in the template |
| `POSTGRES_PASSWORD` | Yes | Private database password, minimum 24 characters |
| `JWT_SECRET` | Yes | Independent JWT key generated above |
| `FRONTEND_PORT` | No | Loopback port, default `8080` |
| `API_NODE_ENV` | No | API runtime mode, default `production` |
| `APP_TIMEZONE` | No | Shared server and frontend build setting, `Asia/Kolkata` |
| `REPORT_CACHE_TTL`, `REPORT_CACHE_DEBUG` | No | `300` seconds and `false` |
| `REMINDER_TIME`, `REMINDER_QUEUE` | No | `21:00` and `sweety-reminders` |

Compose connects to `postgres:5432` and `redis:6379` internally. Keep the project name consistent and check for shell overrides.

```powershell
docker compose -p sweety-stack --env-file .env.compose config --quiet
docker compose -p sweety-stack --env-file .env.compose up -d --build --wait
docker compose -p sweety-stack --env-file .env.compose ps -a
```

Open [Sweety](http://127.0.0.1:8080). Expect five healthy services (Nginx frontend, Express API, PostgreSQL, Redis and BullMQ worker) and a successful `init` exit (code 0). The initializer applies the schema before the API and worker start.

Optional demo and reminder commands follow. The trigger queues reminders for all eligible patients.

```powershell
docker compose -p sweety-stack --env-file .env.compose exec api npm run db:seed
docker compose -p sweety-stack --env-file .env.compose exec worker npm run remind
docker compose -p sweety-stack --env-file .env.compose logs --tail 20 worker
```

To stop and later restart with the same data, run these commands separately.

```powershell
docker compose -p sweety-stack --env-file .env.compose down
docker compose -p sweety-stack --env-file .env.compose up -d --wait
```

**Adding `-v` or `--volumes` to `down` deletes the stack's PostgreSQL and Redis volumes.** Keep the original credentials for existing volumes. Rebuild after code or timezone changes. See [DOCKER.md](DOCKER.md) for logs, manual jobs and troubleshooting.

## 5. Demo Data and Accounts

Run the [seed script](server/db/seed.js) from the root after initialization.

- Native — `npm run db:seed --prefix server`
- Compose — `docker compose -p sweety-stack --env-file .env.compose exec api npm run db:seed`

| Account | Email | Password |
| --- | --- | --- |
| Sweety Demo · patient | `sweety.demo@example.com` | `SweetyDemo123!` |
| Sweety Doctor · doctor | `sweety.doctor@example.com` | `SweetyDoctor123!` |

**These credentials are public. Use only synthetic data and never grant the demo doctor access to private records.**

The seed covers the entire previous calendar month and the current month through today. Some days have four readings, others have fewer or none. A fresh seed leaves a slot open today. Repeat runs fill missing sample slots without duplicating records or replacing passwords or readings. Conflicting accounts stop the transaction. Only initial creation of the demo doctor grants access to Sweety Demo. Repeating the seed respects revocation.

Public registration creates patients. A trusted operator can provision a verified doctor using a new email, a temporary `DOCTOR_PASSWORD` environment variable and `npm run db:doctor -- "Doctor Name" "doctor@example.org"` from `server`. Follow the [secure provisioning instructions](server/db/DOCTORS.md) to prompt for the password and clear it afterward. Existing patients cannot be promoted by this command. Patients manage consent in **Doctor Access**.

## 6. Running Tests

Install both dependency trees as in Section 1, even if you usually run Sweety in Compose. From the repository root, run the following commands individually.

| Task | Command |
| --- | --- |
| Backend suite | `npm test --prefix server` |
| Frontend suite | `npm test --prefix client` |
| Watch frontend tests | `npm run test:watch --prefix client` |
| One frontend file | `npm test --prefix client -- test/diary.test.jsx` |
| Production build | `npm run build --prefix client` |

**Backend prerequisites.** Run as a regular user with PostgreSQL 18 tools, Docker running in Linux container mode and access to the Docker CLI. Preload the test image with `docker pull redis:7.4-alpine`. The database helper looks in the standard PostgreSQL 18 Windows installation or on `PATH` elsewhere. For a custom installation with the tools on `PATH`, set `$env:PG_BIN = Split-Path (Get-Command initdb).Source` in PowerShell.

Backend tests use disposable PostgreSQL clusters and Redis containers on separate loopback ports. They override application connections and clean up after testing authentication, reading validation and CRUD, reports, pagination, doctor access, seeding, caching and jobs.

[Frontend tests](client/TESTING.md) exercise real routes and interactions in jsdom with mocked HTTP responses. No services are needed.

**Verified baseline** — 55 backend and 21 frontend tests passed (76 total). Separate browser checks covered integration, charts, responsive layouts and scroll stability. The temporary browser scripts are outside the committed suites.

## 7. Features

### Core Features

- **Patient data isolation.** Authenticated patients can view, create, update and delete only their own readings. Express checks the role and scopes database operations to the verified user ID. Doctors have read-only access only to patients who grant it.
- **Accounts.** Patients register and sign in with bcrypt-protected passwords and JWT sessions.
- **Diary.** Record one integer reading of 40–600 mg/dL per slot each day. The slots are Morning (fasting), After breakfast, After lunch and After dinner. Future dates and duplicate entries are rejected.
- **Reports.** Daily, Month-to-date and Monthly views show the highest, lowest, average and count. Daily reports also list recorded slots.
- **Responsive interface.** Loading indicators, empty states, confirmation dialogs and retry actions guide users through each workflow.

### Additional Features

1. **Recharts** plots daily averages for both monthly views, with counts in tooltips and gaps for missing days.
2. **Server-side pagination** provides reading history in pages of 10, 20 or 50, independent of the diary date.
3. **Doctor access** lets patients grant and revoke read-only access to their history and reports.
4. **Redis caching** reuses authorized reports and invalidates affected patient results on reading changes.
5. **BullMQ reminders** record and log patients with zero to three readings for the scheduled day.
6. **React Testing Library** exercises authentication, diary workflows, reports, pagination and doctor access.
7. **Docker Compose** runs the frontend, API, database, cache and worker with automatic schema initialization.

## 8. Technology Stack

| Area | Technologies |
| --- | --- |
| Frontend | JavaScript, React, Vite, React Router, Axios, Tailwind CSS, Recharts |
| Backend | Node.js, Express |
| Database | PostgreSQL, node-postgres (`pg`) |
| Authentication | bcrypt, jsonwebtoken (HS256) |
| Caching | Redis, ioredis |
| Background processing | BullMQ Job Scheduler and worker |
| Testing | Node.js test runner, Vitest, React Testing Library, jest-dom, user-event, jsdom |
| Containerization | Docker Compose, Linux containers, Nginx |

## 9. Application Architecture

```mermaid
flowchart TD
    V[Vite] -->|Native assets| UI[React frontend]
    P[Patient] --> UI
    D[Doctor] --> UI
    UI -->|Native direct API calls| API[Express REST API]
    UI -->|Compose requests| N[Nginx]
    N -->|Serves React assets| UI
    N -->|Proxies /api| API
    API -->|Protected routes| Auth[JWT and role checks]
    Auth -->|Patient owns readings and manages grants| DB[(PostgreSQL)]
    Auth -->|Doctor reads require a current grant| DB
    Auth -->|Reports after authorization| R[(Redis cache and job queue)]
    W[Independent BullMQ worker] <-->|Scheduled jobs| R
    W -->|Count readings and persist reminders| DB
```

Vite serves React in development. The browser calls Express directly. In Compose, Nginx serves the app and proxies same-origin API requests. Only Nginx publishes a loopback port. PostgreSQL and Redis use private networking and named volumes.

Express hashes passwords with bcrypt at cost 12. The client stores the 24-hour JWT in `sessionStorage` and restores sessions through `/api/auth/me`. The API verifies the token and current account role. Every doctor request for patient data checks the grant in PostgreSQL before any cache lookup.

PostgreSQL is authoritative. Each reading change rotates the patient's `report_version` in the same transaction. New requests use the new version in cache keys, even after Redis downtime. Reports fall back to PostgreSQL when Redis is unavailable.

The worker uses separate Redis connections and processes the scheduled calendar date even after delays. A unique patient/date key prevents duplicate durable reminders. Console output is best effort.

## 10. API Reference

Paths below are relative to the server origin. Use JSON request bodies and `Authorization: Bearer <token>` for protected endpoints. Errors use `{"error":"message"}`.

### Authentication

| Method | Endpoint | Purpose | Access |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Create patient with `name`, `email`, `password` | Public |
| POST | `/api/auth/login` | Exchange `email` and `password` for token and user | Public |
| GET | `/api/auth/me` | Restore current profile and role | Signed in |

Registration requires a nonblank name, valid email and password of at least 8 characters and at most 72 UTF-8 bytes. Emails are trimmed and lowercased.

### Glucose Reading CRUD and Pagination

| Method | Endpoint | Purpose | Access |
| --- | --- | --- | --- |
| GET | `/api/readings` | List or filter readings | Patient, own data |
| POST | `/api/readings` | Create a reading | Patient, own data |
| GET | `/api/readings/:id` | Retrieve one reading | Patient, own data |
| PUT | `/api/readings/:id` | Replace date, slot and value | Patient, own data |
| DELETE | `/api/readings/:id` | Delete one reading | Patient, own data |

POST and PUT require `reading_date` (valid `YYYY-MM-DD`, no future dates), `slot` and `glucose_value` (JSON integer, 40–600 mg/dL inclusive). The four slots are `morning_fasting`, `after_breakfast`, `after_lunch` and `after_dinner`. A patient can use each slot once per date. Conflicts return 409.

**Reading history and pagination.** `GET /api/readings` returns the patient's own readings as an array. Add `?date=YYYY-MM-DD` to filter. Supplying `page` or `limit` returns `{ readings, pagination }` with totals and navigation flags. For example, `GET /api/readings?page=1&limit=10` uses the defaults. Both parameters must be positive integers. Limit is capped at 50 and offset at 1,000,000. Filters combine with pagination. Results sort by newest date, then slot order.

### Reports

| Method | Endpoint | Purpose | Access |
| --- | --- | --- | --- |
| GET | `/api/reports/daily` | Selected date and recorded slots | Patient |
| GET | `/api/reports/month-to-date` | Month start through selected date | Patient |
| GET | `/api/reports/monthly` | Entire preceding calendar month | Patient |

All patient and doctor reports require `?date=YYYY-MM-DD` with a valid, non-future date. For 15 October 2026, Month-to-date covers 1–15 October and Monthly covers 1–30 September. Empty periods return HTTP 200, null statistics and count 0. Monthly views include a daily `trend` array.

### Patient-managed doctor access

| Method | Endpoint | Purpose | Access |
| --- | --- | --- | --- |
| GET | `/api/doctors` | List authorized doctors | Patient |
| POST | `/api/doctors` | Grant access using the doctor's `email` | Patient |
| DELETE | `/api/doctors/:doctorId` | Revoke the grant | Patient |

### Doctor read-only access

| Method | Endpoint | Purpose | Access |
| --- | --- | --- | --- |
| GET | `/api/doctor/patients` | List patients who granted access | Doctor |
| GET | `/api/doctor/patients/:patientId/readings` | Always paginated history, optional `date` | Authorized doctor |
| GET | `/api/doctor/patients/:patientId/reports/daily` | Daily report | Authorized doctor |
| GET | `/api/doctor/patients/:patientId/reports/month-to-date` | Month-to-date report | Authorized doctor |
| GET | `/api/doctor/patients/:patientId/reports/monthly` | Previous calendar month | Authorized doctor |

**Health check.** `GET /health` is public on the Express server and internal in Compose.

## 11. Project Structure

```text
Sweety/
├── compose.yaml, .env.compose.example, DOCKER.md
├── client/
│   ├── src/          # main.jsx, api, components, context, hooks, layouts, pages, routes
│   ├── test/         # Frontend suites and shared setup
│   ├── .env.example, vite.config.js, vitest.config.js, TESTING.md
│   └── Dockerfile, .dockerignore, nginx.conf
└── server/
    ├── index.js, app.js, .env.example
    ├── controllers/, middleware/, routes/, validation/, utils/
    ├── db/           # schema.sql, init.js, seed.js, doctor.js, DOCTORS.md
    ├── test/         # Backend integration suites and isolated infrastructure
    ├── worker.js, remind.js, REMINDERS.md, REDIS.md
    └── Dockerfile, .dockerignore
```

## 12. Notes

### Assumptions and Implementation Decisions

- PostgreSQL follows the assignment's explicit database requirement. Each patient can record up to four readings per day, one per predefined slot.
- Dates and reminders use a configurable timezone, defaulting to Asia/Kolkata. Monthly covers the previous calendar month. Month-to-date includes the selected date.
- Missing readings are excluded from statistics and appear as gaps in charts.
- An authorized operator provisions doctors. Patients grant or revoke access explicitly. Demo data is synthetic and seeded only on request.
- The worker persists and logs reminders. External email and push delivery are outside this implementation.

### What I Would Improve with More Time

These are future directions for a collaborative diabetes management platform.

1. **Proactive care and appointment management.** Let clinicians define alerts for concerning readings and recurring patterns to support follow-up. Alerts would neither provide continuous monitoring nor replace emergency care. Add scheduling for routine consultations, including in-person visits, with a shared healthcare calendar and consultation history.
2. **Downloadable and shareable reports.** Let patients export comprehensive glucose histories for custom date ranges as PDF or CSV files and share them with healthcare professionals, including those outside Sweety.
3. **Recording consistency and personalized reminders.** Show complete, incomplete and missed days on a recording calendar. Let patients configure email and push reminders for glucose recording and upcoming appointments.
4. **Comprehensive health diary and advanced analytics.** Record meals, carbohydrates, medication, insulin, physical activity, sleep and personal notes alongside glucose readings. Compare this context with trends by time slot to help patients and doctors explore possible associations without inferring causation.
5. **Medical device integration and expanded testing.** Automatically synchronize readings from compatible glucose meters and continuous glucose monitors. Expand integration and end-to-end tests to verify reliable collection and synchronization.
