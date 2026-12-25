import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { startDatabase } from './database.js'
import { calendarDate } from '../validation/readings.js'

let stop, pool, server, base, alice, bob
const password = randomBytes(16).toString('hex')
const slots = ['morning_fasting', 'after_breakfast', 'after_lunch', 'after_dinner']
const reading = { reading_date: '2024-02-29', slot: 'after_lunch', glucose_value: 105 }

async function request(method, path, token, body) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(base + path, {
    method, headers, body: typeof body === 'string' ? body : JSON.stringify(body ?? undefined),
  })
  return { status: response.status, data: await response.json() }
}

async function check(method, path, token, body, status, message) {
  const result = await request(method, path, token, body)
  assert.equal(result.status, status, `${method} ${path} expected ${status}, got ${result.status}`)
  if (message) assert.deepEqual(result.data, { error: message })
  return result.data
}

async function account(name) {
  const credentials = { email: name + '@example.invalid', password }
  const { user } = await check('POST', '/auth/register', null, { name, ...credentials }, 201)
  const login = await check('POST', '/auth/login', null, credentials, 200)
  assert.deepEqual(login.user, user)
  return { ...user, token: login.token }
}

before(async () => {
  stop = await startDatabase()
  const db = await import('../db/pool.js')
  pool = db.pool
  const { rows: [info] } = await pool.query('SELECT inet_server_port() AS port, current_user AS role')
  assert.equal(info.port, Number(process.env.PGPORT))
  assert.equal(info.role, process.env.PGUSER)
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'))
  const { app } = await import('../app.js')
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port + '/api'
  alice = await account('Alice')
  bob = await account('Bob')
})

after(async () => {
  server?.close()
  await pool?.end()
  stop?.()
})

test('health, registration, bcrypt, login and protected profile', async () => {
  const health = await fetch(new URL('/health', base))
  assert.deepEqual(await health.json(), { status: 'ok' })
  const { token, ...user } = alice
  assert.equal(user.email, 'alice@example.invalid')
  assert.deepEqual(Object.keys(user).sort(), ['created_at', 'email', 'id', 'name'])
  const { rows: [row] } = await pool.query('SELECT password_hash FROM public.users WHERE id=$1', [user.id])
  assert.equal(bcrypt.getRounds(row.password_hash), 12)
  assert(await bcrypt.compare(password, row.password_hash))
  const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })
  assert.equal(payload.sub, String(user.id))
  assert.equal(payload.exp - payload.iat, 86400)
  assert.deepEqual(await check('GET', '/auth/me?id=2', token, null, 200), user)
  await check('POST', '/auth/register', null, { ...user, password }, 409)
  await check('POST', '/auth/register', null, {}, 400)
  for (const email of [user.email, 'unknown@example.invalid']) {
    await check('POST', '/auth/login', null, { email, password: 'wrong' }, 401, 'Invalid email or password.')
  }
})

const api = (method, path, body, status, message, token = alice.token) =>
  check(method, '/readings' + path, token, body, status, message)
const create = (fields, token) => api('POST', '', { ...reading, ...fields }, 201, null, token)

test('Kolkata midnight and configurable calendar timezone', () => {
  assert.equal(calendarDate(new Date('2024-02-29T18:29:59Z')), '2024-02-29')
  const midnight = new Date('2024-02-29T18:30:00Z')
  assert.equal(calendarDate(midnight), '2024-03-01')
  process.env.APP_TIMEZONE = 'UTC'
  try {
    assert.equal(calendarDate(midnight), '2024-02-29')
  } finally {
    process.env.APP_TIMEZONE = 'Asia/Kolkata'
  }
})

test('invalid input, calendar dates, filters and JSON', async () => {
  const cases = [
    ['glucose_value', [null, undefined, ''], 'Please enter a glucose value.'],
    ['glucose_value', [39, 601, 40.5, '100', 'abc', true, [], {}], 'Value must be a whole number between 40 and 600 mg/dl.'],
    ['slot', [null, undefined, ''], 'Please select a time slot.'],
    ['slot', ['after_snack', 'constructor', false, 1, []], 'Please select a valid time slot.'],
    ['reading_date', [null, undefined, ''], 'Please select a date.'],
    ['reading_date', ['2023-02-29', '1900-02-29', '0000-01-01', '2024-13-01', '2024-04-31', '2024-2-01', true, 123, []], 'Please enter a valid date.'],
    ['reading_date', ['9999-01-01'], 'Date cannot be in the future.'],
  ]
  for (const [key, values, message] of cases) {
    for (const value of values) {
      await api('POST', '', { ...reading, [key]: value }, 400, message)
      if (key === 'reading_date' && typeof value === 'string') {
        await api('GET', '?date=' + value, null, 400, message)
      }
    }
  }
  await api('POST', '', '{', 400, 'Invalid JSON body.')
  await api('GET', '?date=2024-01-01&date=2024-01-02', null, 400)
})

test('boundaries, all slots, full dates, ordering, moves, timestamps and deletion', async () => {
  const day = reading.reading_date
  const path = '?date=' + day
  assert.deepEqual(await api('GET', path, null, 200), [])
  const lunch = await create({ glucose_value: 40 })
  assert.equal(lunch.glucose_value, 40)
  assert.equal(lunch.reading_date, day)
  const item = '/' + lunch.id
  assert.deepEqual(await api('GET', item, null, 200), lunch)
  const duplicate = 'You already have an After lunch reading for this date.'
  const full = 'You can add only 4 readings per day.'
  await api('POST', '', reading, 409, duplicate)
  const dinner = await create({ slot: slots[3], glucose_value: 600 })
  assert.equal(dinner.glucose_value, 600)
  await api('PUT', '/' + dinner.id, reading, 409, duplicate)
  await create({ slot: slots[1] })
  await create({ slot: slots[0] })
  await api('POST', '', reading, 409, full)
  const later = await create({ reading_date: '2024-03-01' })
  await api('PUT', '/' + later.id, reading, 409, full)
  assert.deepEqual((await api('GET', path, null, 200)).map(row => row.slot), slots)
  const all = await api('GET', '', null, 200)
  assert.deepEqual(all.filter(row => [day, later.reading_date].includes(row.reading_date)).map(row => row.reading_date),
    [later.reading_date, day, day, day, day])
  await api('PUT', item, { ...reading, glucose_value: 31 }, 400)
  const edited = await api('PUT', item, { ...reading, glucose_value: 99 }, 200)
  assert.equal(edited.glucose_value, 99)
  assert.equal(edited.created_at, lunch.created_at)
  assert(Date.parse(edited.updated_at) > Date.parse(lunch.updated_at))
  await api('PUT', item, { ...reading, slot: slots[0] }, 409,
    'You already have a Morning (fasting) reading for this date.')
  const moved = await api('PUT', item, { ...reading, reading_date: later.reading_date, slot: slots[1] }, 200)
  assert.equal(moved.reading_date, later.reading_date)
  assert.equal(moved.slot, slots[1])
  assert.deepEqual(await api('DELETE', item, null, 200), { message: 'Reading deleted successfully.' })
  await api('GET', item, null, 404)
})

test('concurrent inserts yield one success and one conflict', async () => {
  const body = { ...reading, reading_date: '2020-04-01' }
  const results = await Promise.all([1, 2].map(() => request('POST', '/readings', alice.token, body)))
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409])
  assert.equal(results.find(r => r.status === 409).data.error, 'You already have an After lunch reading for this date.')
})

test('concurrent moves leave the losing reading unchanged', async () => {
  const reading_date = '2020-04-02'
  const originals = await Promise.all(slots.slice(0, 2).map(slot => create({ reading_date, slot })))
  const moves = await Promise.all(originals.map(row =>
    request('PUT', '/readings/' + row.id, alice.token, { ...reading, reading_date })
  ))
  assert.deepEqual(moves.map(move => move.status).sort(), [200, 409])
  const unchanged = originals[moves.findIndex(move => move.status === 409)]
  assert.deepEqual(await api('GET', '/' + unchanged.id, null, 200), unchanged)
})

test('ownership, spoofed IDs, invalid IDs and missing readings', async () => {
  const reading_date = '2021-01-01'
  const a = await create({ reading_date, user_id: bob.id })
  const b = await create({ reading_date }, bob.token)
  assert.equal(a.user_id, alice.id)
  const query = '?date=' + reading_date + '&user_id=' + bob.id
  assert.deepEqual(await api('GET', query, null, 200), [a])
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const body = method === 'PUT' ? { ...reading, user_id: bob.id } : undefined
    for (const id of ['0', '-1', '1.2', '3x', '2147483648']) await api(method, '/' + id, body, 400)
    await api(method, '/2147483647', body, 404, 'Reading not found.')
    await api(method, '/' + b.id + query, body, 404, 'Reading not found.')
  }
  assert.deepEqual(await api('GET', '/' + b.id, null, 200, null, bob.token), b)
  const updated = await api('PUT', '/' + a.id, { ...reading, reading_date, user_id: bob.id }, 200)
  assert.equal(updated.user_id, alice.id)
})

test('all routes require a valid JWT and an existing account', async () => {
  const removed = await account('Removed')
  await pool.query('DELETE FROM public.users WHERE id=$1', [removed.id])
  const sign = (sub, expiresIn = 60) => jwt.sign({ sub }, process.env.JWT_SECRET, { expiresIn })
  const tokens = [null, 'invalid', sign(String(alice.id), -10), sign('999999'), removed.token,
    sign('0'), sign(1), jwt.sign({ sub: String(alice.id) }, randomBytes(32), { expiresIn: 60 })]
  for (const token of tokens) {
    await check('GET', '/auth/me', token, null, 401)
    for (const [method, path] of [['POST',''], ['GET',''], ['GET','/1'], ['PUT','/1'], ['DELETE','/1']]) {
      await api(method, path, method === 'POST' || method === 'PUT' ? reading : undefined, 401, 'Unauthorized.', token)
    }
  }
})

test('unexpected database errors are sanitized', async t => {
  const query = pool.query.bind(pool)
  t.mock.method(pool, 'query', async (sql, params) => {
    if (sql.includes('glucose_readings')) throw new Error('private database details')
    return query(sql, params)
  })
  await api('GET', '', null, 500, 'Internal server error.')
  await api('POST', '', reading, 500, 'Internal server error.')
})
