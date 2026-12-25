# Daily reminder jobs

The API does not start the queue or worker. Run the worker as a separate Node process.
It upserts the BullMQ Job Scheduler named `sweety-daily-reminders`, closes the
registration queue and consumes the configured queue. Keep it running for scheduled work.

## PowerShell

After authorizing the additive database migration, confirm server/.env points at the
intended database. From the project root:

```powershell
Set-Location server
docker exec sweety-redis redis-cli ping
npm run db:init
npm run worker
```

For a fresh checkout run `npm ci --ignore-scripts` in server first.
Use Ctrl+C in the worker terminal to stop it. SIGINT and SIGTERM request shutdown
after active work, closing BullMQ connections and the PostgreSQL pool. Allow
time for pending database operations and connectivity to recover.

From another terminal in server, run `npm run remind` to enqueue today's job.
This writes real reminder records when consumed. It does not send messages.
Observe the worker console for JSON lines containing event, patient_id, date,
recorded_readings and remaining_readings. No lines are expected when there are
no newly eligible patients. To check durable counts without displaying identifiers:

```sql
SELECT reminder_date, count(*) FROM public.reminder_logs
GROUP BY reminder_date ORDER BY reminder_date DESC;
```

## Configuration

- REDIS_URL is required for the worker and trigger. Local default in .env.example is redis://127.0.0.1:6379.
- APP_TIMEZONE defaults to Asia/Kolkata. Use an IANA time zone supported by Node.
- REMINDER_TIME defaults to 21:00. Use local 24-hour HH:mm with leading zeros.
- REMINDER_QUEUE defaults to sweety-reminders. Use the same queue name for all workers
  and triggers sharing a database and a distinct name for each environment. Changing
  the name leaves the old schedule in the previous queue. Do not change it to reschedule.
- Restart workers together after changing the time or zone. The scheduler ID remains stable.

The five-field cron pattern runs once per local day subject to the time zone's
clock changes. Each job carries its original zone. Scheduled jobs use BullMQ's
occurrence timestamp (prevMillis), manual jobs use the enqueue timestamp.
The worker counts readings for that calendar date at processing time, including
for delayed jobs. It does not reconstruct how many existed at the scheduled instant.

## Reliability and privacy

One PostgreSQL statement inserts all eligible patients and returns only new rows.
The primary key prevents duplicate durable entries for a patient and day even
across manual runs, restarts and concurrent workers. Counts reflect the first
successful insert and are not edited by later runs. An earlier manual trigger
can consume that day's reminder. The statement rolls back on database errors.
A crash after commit may lose console lines. A retry does not replay committed
rows. The database record is authoritative. Console delivery is best effort.

Jobs have three total attempts with exponential backoff starting at one second.
Keep the latest 30 completed and 50 failed jobs (cleanup on subsequent finishes).
Database records persist until account deletion or an operator's retention policy.
The registration and manual producers bound retries. Worker connections reconnect
independently with unlimited per-request retries for blocking commands. If startup
fails, restore Redis and restart the worker. If Redis is unavailable during work,
jobs can stall or run again. A retained due job may run late, but there is no
guaranteed backfill of missed days. Restart the worker to restore a lost scheduler.
Monitor failures, worker availability and queue depth. API report fallback is independent.

Use a private, authenticated Redis instance with TLS, least-privilege access,
noeviction, adequate memory and durable persistence (for example AOF with a
documented fsync policy and persistent storage). Protect backups. A disposable
container alone is not a durability guarantee. Restrict queue writers to trusted
operators. Protect and limit retention of logs because even IDs and reading counts
are sensitive. Use separate Redis instances for cache and jobs in production if
their eviction, retention or availability requirements differ.

Run `npm test` in server for isolated integration tests. These require Docker,
the redis:7.4-alpine image and PostgreSQL tools. Tests accelerate only the test
scheduler and never need a running application worker.
