import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import bcrypt from 'bcrypt'
import { alice, check, pool } from './fixture.js'
import { calendarDate, slots } from '../validation/readings.js'
import { reportRange } from '../utils/reportRange.js'

const email = 'sweety.demo@example.com'
const password = 'SweetyDemo123!'

function runSeed(expectedStatus = 0) {
  // Only run the CLI after the fixture has verified its temporary cluster.
  assert(pool && /^test_[0-9a-f]{16}$/.test(process.env.PGUSER))
  assert.equal(process.env.PGHOST, '127.0.0.1')
  assert.equal(process.env.PGDATABASE, 'postgres')
  assert.notEqual(process.env.PGPORT, '5432')
  const result = spawnSync(process.execPath, ['db/seed.js'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    encoding: 'utf8',
    timeout: 30000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, expectedStatus, result.stderr)
  return result
}

async function snapshot() {
  const users = await pool.query('SELECT id, xmin::text AS revision FROM public.users ORDER BY id')
  const readings = await pool.query('SELECT id, xmin::text AS revision FROM public.glucose_readings ORDER BY id')
  return { users: users.rows, readings: readings.rows }
}

test('demo seed lifecycle on an isolated database', async t => {
  const today = calendarDate()
  const previous = reportRange('monthly', today)
  await check('POST', '/readings', alice.token, {
    reading_date: today, slot: 'morning_fasting', glucose_value: 99,
  }, 201)
  const before = await snapshot()

  await t.test('a failed reading insert rolls back the new account', async () => {
    // This constraint exists only in the disposable test cluster.
    await pool.query('ALTER TABLE public.glucose_readings ADD CONSTRAINT seed_failure CHECK (false) NOT VALID')
    try {
      assert.match(runSeed(1).stderr, /Demo seed failed/)
      assert.deepEqual(await snapshot(), before)
    } finally {
      await pool.query('ALTER TABLE public.glucose_readings DROP CONSTRAINT seed_failure')
    }
  })

  const first = runSeed()
  const { user, token } = await check('POST', '/auth/login', null, { email, password }, 200)
  const doctorEmail = 'sweety.doctor@example.com'
  const doctor = await check('POST', '/auth/login', null, { email: doctorEmail, password: 'SweetyDoctor123!' }, 200)
  await t.test('demo doctor hash and initial consent', async () => {
    assert.equal(doctor.user.role, 'doctor')
    const hash = (await pool.query('SELECT password_hash FROM public.users WHERE id=$1', [doctor.user.id])).rows[0].password_hash
    assert.equal(bcrypt.getRounds(hash), 12)
    assert(await bcrypt.compare('SweetyDoctor123!', hash))
    assert.deepEqual(await check('GET', '/doctor/patients', doctor.token, null, 200), [{ id: user.id, name: user.name }])
  })
  const readings = await check('GET', '/readings', token, null, 200)

  await t.test('demo login, bcrypt cost and preservation of other users and readings', async () => {
    assert.equal(user.name, 'Sweety Demo')
    assert.equal(user.email, email)
    const { rows: [row] } = await pool.query('SELECT password_hash FROM public.users WHERE id = $1', [user.id])
    assert.equal(bcrypt.getRounds(row.password_hash), 12)
    assert(await bcrypt.compare(password, row.password_hash))
    const after = await snapshot()
    assert.deepEqual(after.users.filter(u => u.id !== user.id && u.id !== doctor.user.id), before.users)
    assert.deepEqual(after.readings.slice(0, before.readings.length), before.readings)
    assert.equal(after.readings.length, before.readings.length + readings.length)
    assert(!first.stdout.includes(password))
  })

  await t.test('date range, slots, values, uniqueness, gaps and available slot today', () => {
    const keys = new Set()
    const counts = new Map()
    for (const { user_id, reading_date, slot, glucose_value } of readings) {
      assert.equal(user_id, user.id)
      assert(reading_date >= previous.start_date && reading_date <= today)
      assert(Object.hasOwn(slots, slot))
      assert(Number.isInteger(glucose_value) && glucose_value >= 80 && glucose_value <= 180)
      keys.add(reading_date + slot)
      counts.set(reading_date, (counts.get(reading_date) ?? 0) + 1)
    }
    assert.equal(keys.size, readings.length)
    assert.equal(counts.get(today), 3)
    assert.equal(counts.get(previous.start_date), 4)
    assert(counts.has(previous.end_date))
    assert.deepEqual(new Set(counts.values()), new Set([1, 2, 3, 4]))
    assert(!counts.has(previous.start_date.slice(0, 8) + '07'))
    assert(new Set(readings.map(row => row.glucose_value)).size > 10)
  })

  await t.test('daily, month-to-date and previous month reports match seeded readings', async () => {
    for (const [path, type] of [['daily', 'daily'], ['month-to-date', 'month_to_date'], ['monthly', 'monthly']]) {
      const report = await check('GET', '/reports/' + path + '?date=' + today, token, null, 200)
      const { start_date, end_date } = reportRange(type, today)
      const values = readings.filter(r => r.reading_date >= start_date && r.reading_date <= end_date)
        .map(r => r.glucose_value)
      assert(values.length > 0)
      assert.equal(report.count, values.length)
      assert.equal(report.highest, Math.max(...values))
      assert.equal(report.lowest, Math.min(...values))
      assert.equal(report.average, Math.round(values.reduce((a, b) => a + b, 0) * 10 / values.length) / 10)
      t.diagnostic(`${type} ${start_date} to ${end_date}: count ${report.count}, high ${report.highest}, low ${report.lowest}, average ${report.average}`)
    }
  })

  await t.test('repeat run preserves account, password hash and edited readings', async () => {
    const historical = readings.at(-1)
    await check('PUT', '/readings/' + historical.id, token, {
      reading_date: historical.reading_date, slot: historical.slot, glucose_value: 181,
    }, 200)
    const edited = await snapshot()
    assert.match(runSeed().stdout, /added 0 readings/)
    assert.deepEqual(await snapshot(), edited)
  })

  await t.test('repeat seed respects revocation and refuses a patient at the doctor email', async () => {
    await check('DELETE', '/doctors/' + doctor.user.id, token, null, 200)
    runSeed()
    assert.deepEqual(await check('GET', '/doctor/patients', doctor.token, null, 200), [])
    await pool.query("UPDATE public.users SET role='patient' WHERE id=$1", [doctor.user.id])
    const original = await snapshot()
    assert.match(runSeed(1).stderr, /Demo email already exists/)
    assert.deepEqual(await snapshot(), original)
    await pool.query("UPDATE public.users SET role='doctor' WHERE id=$1", [doctor.user.id])
  })

  await t.test('conflicting credentials stop the command without changing any rows', async () => {
    // Move the synthetic fixture account to the demo email without changing either password.
    await pool.query('UPDATE public.users SET email = $1 WHERE id = $2', ['original@example.invalid', user.id])
    await pool.query('UPDATE public.users SET email = $1 WHERE id = $2', [email, alice.id])
    const conflict = await snapshot()
    assert.match(runSeed(1).stderr, /Demo email already exists with a different password/)
    assert.deepEqual(await snapshot(), conflict)
  })
})
