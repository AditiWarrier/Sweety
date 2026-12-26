# Running Sweety with Docker Compose

Use Docker Desktop with Linux containers (WSL 2 on Windows), Docker Engine 25+ and Compose 2.24+ with `docker compose`. Run these PowerShell commands from the repository root. Docker needs access to Docker Hub and the npm registry for the first build. Host Node, PostgreSQL and Redis installations are unnecessary.

## First start

Generate two independent 32-byte random secrets without printing them. This creates a private, Git-ignored file and refuses to replace an existing one.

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

Use a consistent project name on every command. Shell variables override the file, so check for conflicting exports. To change the loopback port, edit `FRONTEND_PORT` before starting. Use a free port distinct from any local development services.

```powershell
docker compose -p sweety-stack --env-file .env.compose config --quiet
docker compose -p sweety-stack --env-file .env.compose up -d --build --wait
docker compose -p sweety-stack --env-file .env.compose ps -a
```

Open [Sweety](http://127.0.0.1:8080) or use your configured port. Register a patient or optionally load the demo below. The initial database has no accounts.

Nginx serves the compiled React app and routes SPA reloads to index.html. It proxies same-origin `/api/` requests to `api:3000` with their original path, query and Authorization header. Only Nginx publishes a port. The API and independent worker share the server image built by `init`. PostgreSQL and Redis have private DNS names `postgres:5432` and `redis:6379`. The API and worker require healthy dependencies and a successful one-shot schema initializer.

## Configuration

| Variable | Meaning |
| --- | --- |
| POSTGRES_DB, POSTGRES_USER | Required. Both default to sweety in the example. Use dedicated values for this stack. |
| POSTGRES_PASSWORD | Required. Generate a unique random value. Startup requires at least 24 characters. |
| JWT_SECRET | Required. Generate separately. Use at least 32 random bytes encoded as hex. Rotation invalidates sessions. |
| FRONTEND_PORT | 8080 on 127.0.0.1 |
| APP_TIMEZONE | Asia/Kolkata. Use a valid IANA name. Rebuild the frontend when changing this public build setting. |
| REDIS_URL | Fixed inside Compose at `redis://redis:6379` for API and worker to keep them off host Redis. |
| REPORT_CACHE_TTL | 300 seconds, valid range 1–3600 |
| API_NODE_ENV, REPORT_CACHE_DEBUG | production and false. Only for local diagnostics set development and true, recreate the API and inspect X-Report-Cache in browser network tools. Restore both defaults afterwards. |
| REMINDER_TIME, REMINDER_QUEUE | 21:00 local time and sweety-reminders. Keep the queue name stable to avoid leaving an old schedule. |

Keep `.env.compose` private. Plain `docker compose config` and Docker inspection can reveal runtime secrets. The host workflows still use `client/.env`, `server/.env`, Vite and separate Node processes. The container build ignores those files. No host source directories are mounted. Rebuild with the first-start command after code or build-setting changes.

## Operations

```powershell
docker compose -p sweety-stack --env-file .env.compose logs --tail 40 init api worker
docker compose -p sweety-stack --env-file .env.compose exec redis redis-cli ping
docker compose -p sweety-stack --env-file .env.compose exec api node -e "fetch('http://127.0.0.1:3000/health').then(r=>r.json()).then(console.log)"
```

Expect `init` to exit with code 0. It runs the existing additive `node db/init.js` after PostgreSQL becomes ready. To reapply the schema while the database is running, use the following command.

```powershell
docker compose -p sweety-stack --env-file .env.compose run --rm --no-deps init
```

**Optional demo for isolated synthetic data only.** These passwords are public. Never authorize the demo doctor for real records.

```powershell
docker compose -p sweety-stack --env-file .env.compose exec api npm run db:seed
```

- Patient `sweety.demo@example.com` / `SweetyDemo123!`
- Doctor `sweety.doctor@example.com` / `SweetyDoctor123!`

Repeat seeding fills missing demo slots without replacing existing readings or passwords. It does not restore revoked access. For a manual job using the worker's queue settings, run the commands below.

```powershell
docker compose -p sweety-stack --env-file .env.compose exec worker npm run remind
docker compose -p sweety-stack --env-file .env.compose logs --tail 20 worker
```

This creates durable reminder records for all eligible patients. The worker logs only new reminders. Repeating the job the same day can legitimately produce no new lines. See [reminder behavior](server/REMINDERS.md).

## Lifecycle and recovery

```powershell
docker compose -p sweety-stack --env-file .env.compose restart worker
docker compose -p sweety-stack --env-file .env.compose stop
docker compose -p sweety-stack --env-file .env.compose up -d --wait
docker compose -p sweety-stack --env-file .env.compose down
```

A restart reuses the container and its existing environment. Use `up -d --build --wait` to recreate changed services. Stop keeps containers. Down removes containers and networks while retaining the project's named volumes. Use the same project name and credentials to reconnect.

**Do not append `-v` or `--volumes` to down unless you intend to permanently delete the stack's PostgreSQL and Redis data.** Back up both volumes before maintenance. PostgreSQL 18 mounts /var/lib/postgresql. Redis stores append-only data in /data, syncs every second and uses noeviction. Abrupt power loss can lose recent writes. Monitor memory and disk usage.

- Port occupied — change FRONTEND_PORT and run up again.
- Missing or short secret — check the private file and shell overrides. PostgreSQL initializes credentials only on an empty volume. Changing its password in the file alone cannot rotate an existing database password. Restore matching credentials or rotate the role securely.
- Failed startup — inspect ps and the affected service logs. Resolve the cause and run up again. A short proxy failure can occur during API recreation while Docker DNS refreshes.
- Redis outage — running reports can fall back to PostgreSQL. New stack startup waits for Redis. Check the worker after recovery. Its health probe checks queue workers and the scheduler, not job delivery. See [cache operations](server/REDIS.md).

This stack targets local evaluation. It uses HTTP loopback, a trusted private Redis network and the PostgreSQL bootstrap role. For deployment use TLS, restricted runtime database roles, Redis access controls, managed secrets, tested backups and restricted logs. Reminder logs contain sensitive identifiers. Never use public demo credentials with private data.
