import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { testRedis } from './redis.js'
import { alice, bob, pool, request } from './fixture.js'
import { calendarDate, slots } from '../validation/readings.js'
import { cacheClient, closeRedis } from '../redis.js'

let redis, queue, config, jobs, worker, second
const logs = []
const log = line => logs.push(JSON.parse(line))
const query = async (sql, args) => (await pool.query(sql, args)).rows

async function until(check) {
  for (let i = 0; i < 200; i++) {
    const result = await check()
    if (result) return result
    await delay(100)
  }
  assert.fail('Timed out waiting for BullMQ')
}

async function finished(job, state = 'completed') {
  return until(async () => {
    const current = await queue.getJob(job.id)
    return await current.getState() === state && current
  })
}

before(async () => {
  redis = await testRedis()
  Object.assign(process.env, {
    REDIS_URL: redis.url, REPORT_CACHE_DEBUG: 'true',
    REMINDER_TIME: '21:00', REMINDER_QUEUE: 'test-' + randomUUID(),
  })
  jobs = await import('../reminderQueue.js')
  config = jobs.reminderConfig()
})

test('unavailable Redis at startup produces bounded sanitized failures', { timeout: 30000 }, () => {
  try {
    for (const script of ['worker.js', 'remind.js']) {
      const result = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 12000 })
      assert.ifError(result.error)
      assert.equal(result.status, 1)
      assert.match(result.stderr, /Reminder startup failed|Could not enqueue reminders/)
      assert.doesNotMatch(result.stderr, /ECONNREFUSED|Uncaught|redis:\/\//)
    }
  } finally {
    redis.start()
    queue = jobs.reminderQueue(config)
  }
})

after(async () => {
  try {
    await Promise.all([worker?.close(), second?.close(), queue?.close()])
  } finally {
    closeRedis()
    redis?.remove()
  }
})

test('daily scheduler registration is stable across producer restarts and uses Kolkata time', async () => {
  await jobs.schedule(queue, config)
  await queue.close()
  queue = jobs.reminderQueue(config)
  await jobs.schedule(queue, config)
  const schedules = await queue.getJobSchedulers()
  assert.equal(schedules.length, 1)
  const [entry] = schedules
  assert.equal(entry.pattern, '0 21 * * *')
  assert.equal(entry.tz, 'Asia/Kolkata')
  assert.equal(new Date(entry.next).toISOString().slice(11, 16), '15:30')
  const [job] = await queue.getDelayed()
  assert.equal(job.opts.prevMillis, entry.next)
  assert.equal(job.opts.attempts, 3)
  await queue.removeJobScheduler(entry.key)
})

test('invalid schedules rejected and delayed jobs retain their original calendar day', async () => {
  const { reminderDate } = await import('../reminders.js')
  try {
    for (const time of ['24:00','21:60','9pm','']) {
      process.env.REMINDER_TIME = time
      assert.throws(jobs.reminderConfig)
    }
    process.env.REMINDER_TIME = '09:45'
    assert.equal(jobs.reminderConfig().pattern, '45 9 * * *')
    process.env.APP_TIMEZONE = 'Invalid/Zone'
    assert.throws(jobs.reminderConfig)
  } finally {
    process.env.REMINDER_TIME = '21:00'
    process.env.APP_TIMEZONE = 'Asia/Kolkata'
  }
  const job = { data: { timeZone: 'Asia/Kolkata' }, timestamp: Date.parse('2024-02-29T18:29:59Z') }
  assert.equal(reminderDate(job), '2024-02-29')
  assert.equal(reminderDate({ ...job, repeatJobKey: 'daily', opts: { prevMillis: job.timestamp + 1000 } }), '2024-03-01')
})

test('real scheduled execution includes 0 through 3, excludes full patients and doctors, preserves readings', async t => {
  const date = calendarDate()
  const patients = [alice.id, bob.id]
  for (const n of [2,3,4,5]) {
    const [user] = await query(`INSERT INTO users(name,email,password_hash,role)
      SELECT $1,$2,password_hash,$3 FROM users WHERE id=$4 RETURNING id`,
    ['Synthetic', n + '@example.invalid', n === 5 ? 'doctor' : 'patient', alice.id])
    patients.push(user.id)
  }
  for (let n = 1; n <= 4; n++) {
    for (const slot of Object.keys(slots).slice(0,n)) {
      await query('INSERT INTO glucose_readings(user_id,reading_date,slot,glucose_value) VALUES($1,$2,$3,171)', [patients[n],date,slot])
    }
  }
  await query("INSERT INTO glucose_readings(user_id,reading_date,slot,glucose_value) VALUES($1,$2::date-1,'after_lunch',171)", [alice.id,date])
  const before = await query('SELECT * FROM glucose_readings ORDER BY id')
  worker = jobs.reminderWorker(config, log)
  await worker.waitUntilReady()
  // Accelerate only the test scheduler. Exercise actual delayed promotion.
  await jobs.schedule(queue, { ...config, pattern: '*/2 * * * * *' })
  await until(() => logs.length >= 4)
  const [entry] = await queue.getJobSchedulers()
  await queue.removeJobScheduler(entry.key)
  assert.deepEqual(logs, patients.slice(0,4).map((patient_id, n) => ({
    event: 'reminder_generated', patient_id, date, recorded_readings: n, remaining_readings: 4 - n,
  })))
  t.diagnostic(JSON.stringify(logs[2]))
  assert.deepEqual(await query('SELECT * FROM glucose_readings ORDER BY id'), before)
})

test('repeated manual CLI triggers and concurrent workers do not duplicate scheduled logs', async () => {
  second = jobs.reminderWorker(config, log)
  await second.waitUntilReady()
  for (let i = 0; i < 2; i++) execFileSync(process.execPath, ['remind.js'], { timeout: 12000 })
  const batch = await Promise.all(Array.from({ length: 4 }, () => jobs.trigger(queue, config)))
  for (const job of batch) assert.equal((await finished(job)).returnvalue, 0)
  await until(async () => await queue.getCompletedCount() >= 7)
  assert.equal(logs.length, 4)
  assert.equal((await query('SELECT * FROM reminder_logs')).length, 4)
})

test('concurrent first writes for a separate date are unique and fully recorded', async () => {
  const batch = await Promise.all([1,2,3].map(() => queue.add('daily-reminders', { timeZone: 'UTC' },
    { timestamp: Date.parse('2020-01-03T21:00:00Z') })))
  const results = await Promise.all(batch.map(job => finished(job)))
  assert.equal(results.reduce((sum,j) => sum + j.returnvalue, 0), 5)
  assert.equal(logs.filter(x => x.date === '2020-01-03').length, 5)
})

test('real PostgreSQL failure rolls back the batch, retries are bounded and a retry recovers', async () => {
  const newPatient = async email => query(`INSERT INTO users(name,email,password_hash)
    SELECT name,$1,password_hash FROM users WHERE id=$2 RETURNING id`, [email, alice.id])
  const [first] = await newPatient('extra@example.invalid')
  const [last] = await newPatient('last@example.invalid')
  await query(`ALTER TABLE reminder_logs ADD CONSTRAINT simulate_failure CHECK (patient_id <> ${last.id}) NOT VALID`)
  try {
    const failed = await finished(await jobs.trigger(queue, config), 'failed')
    assert.equal(failed.attemptsMade, 3)
    assert.equal(failed.failedReason, 'Reminder database operation failed')
    assert.equal((await query('SELECT * FROM reminder_logs WHERE patient_id IN ($1,$2)', [first.id, last.id])).length, 0)
    const retry = await jobs.trigger(queue, config)
    await until(async () => (await queue.getJob(retry.id)).attemptsMade === 1)
    await query('ALTER TABLE reminder_logs DROP CONSTRAINT simulate_failure')
    assert.equal((await finished(retry)).returnvalue, 2)
  } finally {
    await query('ALTER TABLE reminder_logs DROP CONSTRAINT IF EXISTS simulate_failure')
  }
})

test('Redis restart recovers workers and independent report cache, then graceful shutdown', async () => {
  const path = '/reports/daily?date=' + calendarDate()
  const report = async () => (await request('GET', path, alice.token)).headers.get('x-report-cache')
  await until(cacheClient)
  assert.equal(await report(), 'MISS')
  assert.equal(await report(), 'HIT')
  redis.stop()
  assert.equal(await report(), 'BYPASS')
  redis.start()
  await until(() => worker.isRunning() && cacheClient())
  const job = await jobs.trigger(queue, config)
  assert.equal((await finished(job)).returnvalue, 0)
  await report()
  assert.equal(await report(), 'HIT')
  await Promise.all([worker.close(), second.close()])
  assert(!worker.isRunning() && !second.isRunning())
})

test('no eligible patients when all patients have four readings', async () => {
  await query(`INSERT INTO glucose_readings(user_id,reading_date,slot,glucose_value)
    SELECT id,$1,slot,102 FROM users CROSS JOIN unnest($2::text[]) AS slot
    WHERE role='patient' ON CONFLICT DO NOTHING`, [calendarDate(),Object.keys(slots)])
  worker = jobs.reminderWorker(config, log)
  const count = logs.length
  assert.equal((await finished(await jobs.trigger(queue, config))).returnvalue, 0)
  assert.equal(logs.length, count)
})
