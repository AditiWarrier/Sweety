# Report cache

## Windows development

Start Docker Desktop (Linux containers). Reuse the existing container from PowerShell.

```powershell
docker start sweety-redis
docker port sweety-redis 6379/tcp
docker exec sweety-redis redis-cli ping
```

Expect 127.0.0.1:6379 and PONG. Add these settings to server/.env without replacing
the PostgreSQL, JWT or other settings. Omit REDIS_URL to disable caching.

```dotenv
REDIS_URL=redis://127.0.0.1:6379
REPORT_CACHE_TTL=300
REPORT_CACHE_DEBUG=false
```

The TTL is in seconds. Integers from 1 through 3600 are accepted, otherwise 300 is used.
From the project root, after approving the migration and verifying the target database:

```powershell
Set-Location server
npm ci
npm run db:init
npm start
```

The idempotent schema update is required even when caching is disabled. Deploy it
before the new API. Existing installations need no reseed. On shutdown use Ctrl+C
in the API terminal. To stop the development cache separately:

```powershell
docker stop sweety-redis
```

## Verify

Temporarily set REPORT_CACHE_DEBUG=true and REPORT_CACHE_TTL=15 and restart the
API. In the browser Network panel inspect an authenticated GET report on a fresh
synthetic date. Repeat the identical request within 15 seconds. X-Report-Cache
should show MISS then HIT. After 15 seconds expect MISS. Add or edit a synthetic
reading and verify the next report is a MISS with updated values. Doctor and
patient requests can share the same entry. With the local Redis container stopped
expect BYPASS. Restart it, wait for reconnection and verify the latest values.
A valid unexpired entry can be reused after reconnect if no mutation occurred.
Restore the normal settings and restart. NODE_ENV=production suppresses the header.
All reports retain Cache-Control: no-store.

Run npm test from server with PostgreSQL tools, Docker and redis:7.4-alpine available.
Tests override the application Redis URL. The cache suite uses a disposable container
on a separate loopback port, stops and restarts it and removes it by its own ID.

## Consistency and operations

Every report goes through JWT, database account/role and (for doctors) relationship
checks plus date validation. Those queries also read the patient's report_version.
The key is sweety:reports:v1:<patient ID>:<version UUID>:<report type>:<selected date>.
Dates determine the range. Bump v1 if the response format or calculation changes.
Only successful reports are stored, including empty ones. A keyed integrity tag
derived from the server secret binds the serialized JSON to that key. Rotation
of the signing secret makes old values unreadable by the cache adapter.

The PostgreSQL trigger changes the patient UUID in the same transaction as each
reading insert, update or delete, including seed inserts. Rollbacks preserve the
old version. All date ranges for that patient become cold on commit. An overlapping
request can finish with the pre-commit snapshot, but can only write its original
key. Subsequent requests see the new UUID even after Redis downtime. Old entries
expire by TTL. Leave triggers enabled. Use separate caches for separate databases
and rotate the namespace before restoring a database backup into a shared environment.

The API uses one ioredis client per process, no offline queue or command replay,
800 ms connection and 300 ms command timeouts, and background reconnect backoff
up to 10 seconds. It bypasses on unavailability and rebuilds invalid values.
PostgreSQL availability remains required. Future job processing needs separate
connections with independent retry settings.

## Sensitive data

The integrity tag does not encrypt report contents. Use synthetic data locally.
Keep Redis private. In production use a dedicated private instance, firewall,
TLS (rediss:// with certificate validation), restricted ACL credentials from a
secret manager, and separate environments. Limit access to the report key prefix
and required client setup, GET and SET operations. Disable persistence for a
dedicated ephemeral cache or secure and limit the retention of snapshots, logs
and backups. Never publish port 6379 publicly or log URLs, keys or report bodies.
