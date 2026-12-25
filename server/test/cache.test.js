import { test, after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { execFileSync } from 'node:child_process'
import { alice, bob, check, request, pool, password } from './fixture.js'
import { testRedis } from './redis.js'
import { cacheClient, closeRedis } from '../redis.js'

let redis
before(async () => {
  redis = await testRedis()
  process.env.REDIS_URL = redis.url
  process.env.REPORT_CACHE_DEBUG = 'true'
  process.env.REPORT_CACHE_TTL = '300'
})

after(() => {
  closeRedis()
  redis?.remove()
})

async function ready() {
  for (let i = 0; i < 150; i++) {
    if (cacheClient()) return
    await delay(100)
  }
  assert.fail('Test Redis did not become ready')
}

const date = '2023-02-04'
const daily = '/reports/daily?date=' + date
const mtd = '/reports/month-to-date?date=' + date
const monthly = '/reports/monthly?date=2023-03-15'
const reading = { reading_date: date, slot: 'after_lunch', glucose_value: 121 }

async function report(path, expected, user = alice) {
  const response = await request('GET', path, user.token)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('x-report-cache'), expected, path + ' expected ' + expected)
  return response.data
}

test('unavailable at startup, then live Redis, empty hits and patient/date/type separation', async t => {
  assert.equal((await report(daily, 'BYPASS')).count, 0)
  redis.start()
  await ready()
  assert.equal(redis.cli('PING'), 'PONG')
  for (const path of [daily, mtd, monthly, '/reports/monthly?date=2023-03-16']) {
    const empty = await report(path, 'MISS')
    assert.equal(empty.count, 0)
    assert.deepEqual(await report(path, 'HIT'), empty)
  }
  await report(daily, 'MISS', bob)
  assert.equal(redis.cli('DBSIZE'), '5')
  t.diagnostic('Isolated Redis PONG, BYPASS -> MISS -> HIT, five distinct keys')
})

test('mutations rotate only the patient version, including moves and overlapping charts', async () => {
  const row = await check('POST', '/readings', alice.token, reading, 201)
  for (const path of [daily, mtd, monthly]) {
    const data = await report(path, 'MISS')
    assert.equal(data.average, 121)
    if (data.trend) assert.equal(data.trend[3].average, 121)
    assert.deepEqual(await report(path, 'HIT'), data)
  }
  await check('POST', '/readings', alice.token, reading, 409)
  await report(daily, 'HIT')
  const next = '/reports/monthly?date=2023-04-01'
  await report(next, 'MISS')
  const path = '/readings/' + row.id
  await check('PUT', path, alice.token, { ...reading, reading_date: '2023-03-01', glucose_value: 150 }, 200)
  for (const old of [daily, mtd, monthly]) assert.equal((await report(old, 'MISS')).count, 0)
  assert.equal((await report(next, 'MISS')).trend[0].average, 150)
  await check('DELETE', path, alice.token, null, 200)
  assert.equal((await report(next, 'MISS')).count, 0)
  await report(daily, 'HIT', bob)
})

test('authorized doctor shares patient cache, denial and revocation precede hits', async () => {
  execFileSync(process.execPath, ['db/doctor.js', 'Doctor', 'doctor@example.invalid'], {
    env: { ...process.env, DOCTOR_PASSWORD: password },
  })
  const login = await check('POST','/auth/login',null,{ email: 'doctor@example.invalid', password },200)
  const root = '/doctor/patients/' + alice.id
  await report(daily, 'MISS')
  const denied = async () => {
    const response = await request('GET', root + daily, login.token)
    assert.equal(response.status, 403)
    assert.equal(response.headers.get('x-report-cache'), null)
  }
  await denied()
  await check('POST', '/doctors', alice.token, { email: login.user.email }, 201)
  await report(root + daily, 'HIT', login)
  const row = await check('POST', '/readings', alice.token, reading, 201)
  assert.equal((await report(root + monthly, 'MISS', login)).average, 121)
  assert.equal((await report(monthly, 'HIT')).trend[3].average, 121)
  await report(daily, 'MISS')
  await check('DELETE', '/doctors/' + login.user.id, alice.token, null, 200)
  await denied()
  await report(daily, 'HIT')
  await check('DELETE', '/readings/' + row.id, alice.token, null, 200)
})

test('late PostgreSQL snapshot cannot refill the current cache after concurrent create', async t => {
  const original = pool.query.bind(pool)
  const captured = Promise.withResolvers()
  const resume = Promise.withResolvers()
  t.mock.method(pool, 'query', async (sql, params) => {
    const result = await original(sql, params)
    if (sql.includes('WITH period')) {
      captured.resolve()
      await resume.promise
    }
    return result
  })
  const pending = report(daily, 'MISS')
  let row
  try {
    await Promise.race([captured.promise, pending.then(() => assert.fail('Expected PostgreSQL query'))])
    row = await check('POST', '/readings', alice.token, reading, 201)
  } finally {
    resume.resolve()
  }
  assert.equal((await pending).count, 0)
  assert.equal((await report(daily, 'MISS')).average, 121)
  await report(daily, 'HIT')
  await check('DELETE', '/readings/' + row.id, alice.token, null, 200)
})

test('malformed and misplaced entries are rebuilt, expiration triggers another miss', async () => {
  const version = (await pool.query('SELECT report_version FROM public.users WHERE id=$1',[alice.id])).rows[0].report_version
  const key = 'sweety:reports:v1:' + alice.id + ':' + version + ':daily:' + date
  const client = cacheClient()
  await report(daily, 'MISS')
  const wrong = await client.get(key)
  for (const bad of ['{invalid', '{"count":123}']) {
    await client.set(key, bad, 'EX', 5)
    assert.equal((await report(daily, 'MISS')).count, 0)
  }
  await client.set(key.replace(date,'2023-02-05'), wrong, 'EX', 5)
  await report(daily.replace(date,'2023-02-05'), 'MISS')
  process.env.REPORT_CACHE_TTL = '1'
  try {
    const path = daily.replace(date,'2023-02-06')
    await report(path, 'MISS')
    await report(path, 'HIT')
    await delay(1100)
    await report(path, 'MISS')
  } finally {
    process.env.REPORT_CACHE_TTL = '300'
  }
})

test('invalid requests and aggregation failures never populate Redis', async t => {
  const count = redis.cli('DBSIZE')
  await check('GET', daily, null, null, 401)
  await check('GET', '/reports/daily?date=bad', alice.token, null, 400)
  const original = pool.query.bind(pool)
  t.mock.method(pool, 'query', (sql, params) => {
    if (sql.includes('WITH period')) throw new Error('private')
    return original(sql, params)
  })
  await check('GET', '/reports/daily?date=2011-01-01', alice.token, null, 500)
  assert.equal(redis.cli('DBSIZE'), count)
})

test('seed inserts rotate the version, repeat seed preserves hits and production hides diagnostics', async () => {
  const seed = () => execFileSync(process.execPath, ['db/seed.js'])
  seed()
  const demo = await check('POST', '/auth/login', null, {
    email: 'sweety.demo@example.com', password: 'SweetyDemo123!',
  }, 200)
  const { calendarDate } = await import('../validation/readings.js')
  const path = '/reports/daily?date=' + calendarDate()
  const first = await report(path, 'MISS', demo)
  await check('DELETE', '/readings/' + first.readings[0].id, demo.token, null, 200)
  assert.equal((await report(path, 'MISS', demo)).count, 2)
  seed()
  assert.equal((await report(path, 'MISS', demo)).count, 3)
  seed()
  await report(path, 'HIT', demo)
  process.env.NODE_ENV = 'production'
  try {
    await report(path, null, demo)
  } finally {
    process.env.NODE_ENV = 'test'
  }
})

test('real Redis interruption, offline CRUD, restart with old snapshot and safe recovery', async t => {
  await report(daily, 'HIT')
  redis.cli('SAVE')
  redis.stop()
  const row = await check('POST', '/readings', alice.token, reading, 201)
  assert.equal((await report(daily, 'BYPASS')).average, 121)
  await check('PUT', '/readings/' + row.id, alice.token, { ...reading, glucose_value: 135 }, 200)
  assert.equal((await report(monthly, 'BYPASS')).average, 135)
  redis.start()
  await ready()
  assert(Number(redis.cli('DBSIZE')) > 0)
  assert.equal((await report(daily, 'MISS')).average, 135)
  await report(daily, 'HIT')
  t.diagnostic('Warm restart: HIT -> BYPASS during writes -> MISS (135) -> HIT')
})
