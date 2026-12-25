import assert from 'node:assert/strict'
import { test } from 'node:test'
import jwt from 'jsonwebtoken'
import { account, alice, bob, check, pool, request } from './fixture.js'

const endpoints = ['daily', 'month-to-date', 'monthly']
const empty = { highest: null, lowest: null, average: null, count: 0 }

function expectedTrend(end, recorded = {}) {
  return Array.from({ length: Number(end.slice(-2)) }, (_, index) => ({
    date: end.slice(0, 8) + String(index + 1).padStart(2, '0'),
    average: null, count: 0, ...recorded[index + 1],
  }))
}

async function add(reading_date, slot, glucose_value, user = alice) {
  const body = { reading_date, slot, glucose_value }
  const { id } = await check('POST', '/readings', user.token, body, 201)
  return { id, ...body }
}

async function get(type, date, user = alice, extra = '') {
  const path = `/reports/${type}?date=${date}${extra}`
  const { status, data, headers } = await request('GET', path, user.token)
  assert.equal(status, 200)
  assert.equal(headers.get('cache-control'), 'no-store')
  assert.equal(data.report_type, type.replaceAll('-', '_'))
  assert.equal(data.selected_date, date)
  if (type !== 'daily') assert(!Object.hasOwn(data, 'readings'))
  return data
}

test('daily: ordered actual rows, numeric statistics and decimal rounding', async () => {
  const date = '2024-10-15'
  const dinner = await add(date, 'after_dinner', 142)
  const lunch = await add(date, 'after_lunch', 125)
  const fasting = await add(date, 'morning_fasting', 100)
  const breakfast = await add(date, 'after_breakfast', 110)
  await add('2024-10-14', 'after_lunch', 40)
  await add('2024-10-16', 'after_lunch', 600)
  const daily = await get('daily', date)
  assert.deepEqual(daily, {
    report_type: 'daily', selected_date: date, start_date: date, end_date: date,
    highest: 142, lowest: 100, average: 119.3, count: 4,
    readings: [fasting, breakfast, lunch, dinner],
  })
})

test('month-to-date: both boundaries included, every reading weighted equally', async () => {
  await add('2023-09-30', 'after_dinner', 600)
  await add('2023-10-01', 'morning_fasting', 90)
  await add('2023-10-15', 'after_breakfast', 120)
  await add('2023-10-15', 'after_lunch', 130)
  await add('2023-10-16', 'morning_fasting', 40)
  assert.deepEqual(await get('month-to-date', '2023-10-15'), {
    report_type: 'month_to_date', selected_date: '2023-10-15',
    start_date: '2023-10-01', end_date: '2023-10-15',
    highest: 130, lowest: 90, average: 113.3, count: 3,
    trend: expectedTrend('2023-10-15', { 1: { average: 90, count: 1 }, 15: { average: 125, count: 2 } }),
  })
  const first = await get('month-to-date', '2023-10-01')
  assert.equal(first.start_date, first.end_date)
  assert.equal(first.count, 1)
  assert.deepEqual(first.trend, [{ date: '2023-10-01', average: 90, count: 1 }])
  const last = await get('month-to-date', '2023-10-31')
  assert.equal(last.count, 4)
  assert.equal(last.end_date, '2023-10-31')
})

test('monthly: only the entire previous calendar month', async () => {
  await add('2022-08-31', 'after_dinner', 600)
  await add('2022-09-01', 'after_breakfast', 101)
  await add('2022-09-30', 'after_dinner', 142)
  await add('2022-10-01', 'morning_fasting', 40)
  for (const selected_date of ['2022-10-01', '2022-10-15', '2022-10-31']) {
    assert.deepEqual(await get('monthly', selected_date), {
      report_type: 'monthly', selected_date, start_date: '2022-09-01', end_date: '2022-09-30',
      highest: 142, lowest: 101, average: 121.5, count: 2,
      trend: expectedTrend('2022-09-30', { 1: { average: 101, count: 1 }, 30: { average: 142, count: 1 } }),
    })
  }
})

test('empty reports, year transitions and February in leap and common years', async () => {
  for (const [date, first, last] of [
    ['2024-01-01', '2023-12-01', '2023-12-31'],
    ['2024-03-31', '2024-02-01', '2024-02-29'],
    ['2023-03-01', '2023-02-01', '2023-02-28'],
    ['1900-03-15', '1900-02-01', '1900-02-28'],
    ['2000-03-15', '2000-02-01', '2000-02-29'],
  ]) {
    assert.deepEqual(await get('monthly', date), {
      report_type: 'monthly', selected_date: date, start_date: first, end_date: last, ...empty,
      trend: expectedTrend(last),
    })
  }
  const date = '2012-02-29'
  assert.deepEqual(await get('daily', date), {
    report_type: 'daily', selected_date: date, start_date: date, end_date: date, ...empty, readings: [],
  })
  assert.deepEqual(await get('month-to-date', date), {
    report_type: 'month_to_date', selected_date: date, start_date: '2012-02-01', end_date: date, ...empty,
    trend: expectedTrend(date),
  })
})

test('all reports require one valid non-future date', async () => {
  for (const type of endpoints) {
    for (const [query, error] of [
      ['', 'Please select a date.'],
      ['?date=', 'Please select a date.'],
      ['?date=2023-02-29', 'Please enter a valid date.'],
      ['?date=2024-4-1', 'Please enter a valid date.'],
      ['?date=2024-04-31', 'Please enter a valid date.'],
      ['?date=2024-01-01&date=2024-01-02', 'Please enter a valid date.'],
      ['?date=9999-12-31', 'Date cannot be in the future.'],
    ]) {
      await check('GET', '/reports/' + type + query, alice.token, null, 400, error)
    }
  }
})

test('date validation follows configured timezone at Kolkata midnight', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2024-02-29T18:30:00Z') })
  const original = process.env.APP_TIMEZONE
  try {
    delete process.env.APP_TIMEZONE
    await get('daily', '2024-03-01')
    process.env.APP_TIMEZONE = 'UTC'
    await check('GET', '/reports/daily?date=2024-03-01', alice.token, null, 400, 'Date cannot be in the future.')
  } finally {
    process.env.APP_TIMEZONE = original
  }
})

test('missing, invalid, expired and deleted-account tokens are rejected', async () => {
  const removed = await account('Removed')
  await pool.query('DELETE FROM public.users WHERE id = $1', [removed.id])
  const expired = jwt.sign({ sub: String(alice.id) }, process.env.JWT_SECRET, { expiresIn: -60 })
  for (const type of endpoints) {
    for (const token of [null, 'invalid', expired, removed.token]) {
      await check('GET', '/reports/' + type + '?date=2021-01-01', token, null, 401, 'Unauthorized.')
    }
  }
})

test('reports ignore user overrides and isolate accounts', async () => {
  const date = '2021-05-03'
  const own = await add(date, 'after_lunch', 111)
  await add(date, 'after_lunch', 222, bob)
  for (const type of endpoints) {
    const selected = type === 'monthly' ? '2021-06-15' : date
    const result = await get(type, selected, alice, '&user_id=' + bob.id)
    assert.equal(result.count, 1)
    assert.equal(result.highest, 111)
    assert.equal(result.lowest, 111)
    assert.equal(result.average, 111)
    if (type === 'daily') assert.deepEqual(result.readings, [own])
    else assert.deepEqual(result.trend, expectedTrend(result.end_date, { 3: { average: 111, count: 1 } }))
    assert.equal((await get(type, selected, bob)).average, 222)
  }
})

test('subsequent reports reflect creates, edits, date moves and deletes', async () => {
  const date = '2018-05-01'
  const verify = async value => {
    for (const type of endpoints) {
      const result = await get(type, type === 'monthly' ? '2018-06-15' : date)
      assert.equal(result.count, value === null ? 0 : 1)
      assert.equal(result.average, value)
      if (type !== 'daily') assert.deepEqual(result.trend[0], { date, average: value, count: result.count })
    }
  }
  await verify(null)
  const row = await add(date, 'morning_fasting', 125)
  await verify(125)
  const path = '/readings/' + row.id
  const edit = { reading_date: date, slot: 'after_lunch', glucose_value: 110 }
  await check('PUT', path, alice.token, edit, 200)
  await verify(110)
  const moved = '2018-06-01'
  await check('PUT', path, alice.token, { ...edit, reading_date: moved }, 200)
  await verify(null)
  assert.equal((await get('daily', moved)).count, 1)
  await check('DELETE', path, alice.token, null, 200)
  assert.equal((await get('daily', moved)).count, 0)
})

test('daily trend rounds per day, preserves gaps and weights individual readings', async t => {
  await add('2016-03-03', 'after_dinner', 140)
  await add('2016-03-01', 'morning_fasting', 102)
  await add('2016-03-01', 'after_lunch', 120)
  await add('2016-03-01', 'after_dinner', 130)
  const result = await get('month-to-date', '2016-03-03')
  assert.deepEqual(result.trend, [
    { date: '2016-03-01', average: 117.3, count: 3 },
    { date: '2016-03-02', average: null, count: 0 },
    { date: '2016-03-03', average: 140, count: 1 },
  ])
  assert.equal(result.average, 123)
  t.diagnostic(JSON.stringify(result))
})

test('moving and deleting a leap day reading refreshes both monthly trends', async () => {
  const row = await add('2016-01-31', 'after_lunch', 112)
  const path = '/readings/' + row.id
  await check('PUT', path, alice.token, { reading_date: '2016-02-29', slot: row.slot, glucose_value: 118 }, 200)
  assert.deepEqual((await get('monthly', '2016-02-01')).trend, expectedTrend('2016-01-31'))
  assert.deepEqual((await get('monthly', '2016-03-01')).trend.at(-1), { date: '2016-02-29', average: 118, count: 1 })
  await check('DELETE', path, alice.token, null, 200)
  assert.deepEqual((await get('monthly', '2016-03-01')).trend, expectedTrend('2016-02-29'))
})

test('report database failures return a generic error', async t => {
  const query = pool.query.bind(pool)
  t.mock.method(pool, 'query', async (sql, params) => {
    if (sql.includes('glucose_readings')) throw new Error('private database details')
    return query(sql, params)
  })
  await check('GET', '/reports/daily?date=2022-01-01', alice.token, null, 500, 'Internal server error.')
})
