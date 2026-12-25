import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import jwt from 'jsonwebtoken'
import { alice, bob, check, password, pool } from './fixture.js'

async function doctor(name) {
  const email = name + '@example.invalid'
  execFileSync(process.execPath, ['db/doctor.js', name, email], {
    env: { ...process.env, DOCTOR_PASSWORD: password },
  })
  const login = await check('POST', '/auth/login', null, { email, password }, 200)
  assert.equal(login.user.role, 'doctor')
  assert.deepEqual(await check('GET', '/auth/me', login.token, null, 200), login.user)
  return { ...login.user, token: login.token }
}

test('fresh initialization and repeat migration preserve legacy records', async () => {
  const schema = (await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')).replaceAll('public.', 'legacy.')
  await pool.query('CREATE SCHEMA legacy')
  await pool.query(schema.split('ALTER TABLE')[0])
  await pool.query(`INSERT INTO legacy.users(name,email,password_hash) SELECT name,email,password_hash FROM public.users WHERE id=$1`, [alice.id])
  await pool.query("INSERT INTO legacy.glucose_readings(user_id,reading_date,slot,glucose_value) VALUES(1,'2024-01-01','after_lunch',116)")
  const snapshot = async () => (await pool.query('SELECT u.id,u.name,u.email,u.password_hash,u.created_at,r.* FROM legacy.users u JOIN legacy.glucose_readings r ON u.id=r.user_id')).rows
  const before = await snapshot()
  await pool.query(schema)
  await pool.query(schema)
  assert.deepEqual(await snapshot(), before)
  assert.equal((await pool.query('SELECT role FROM legacy.users')).rows[0].role, 'patient')
  assert.equal(alice.role, 'patient')
  await assert.rejects(pool.query("UPDATE public.users SET role='admin'"), { code: '23514' })
})

test('registration and tokens cannot confer doctor privileges', async () => {
  const body = { name: 'Visitor', email: 'visitor@example.invalid', password }
  await check('POST', '/auth/register', null, { ...body, role: 'doctor' }, 400)
  await check('POST', '/auth/register?role=doctor', null, body, 400)
  const claims = { sub: String(alice.id), role: 'doctor' }
  for (const [key, status] of [[process.env.JWT_SECRET, 403], ['invalid', 401]]) {
    await check('GET', '/doctor/patients?role=doctor', jwt.sign(claims, key, { expiresIn: 60 }), null, status)
  }
  await check('GET', '/doctor/patients', alice.token, null, 403)
})

test('grant ownership, constraints, read-only permissions and immediate revocation', async () => {
  const doc = await doctor('first')
  const grant = (email, status) => check('POST', '/doctors', alice.token, { email, patient_id: bob.id }, status)
  await grant('bad', 400)
  await grant(bob.email, 404)
  await grant('missing@example.invalid', 404)
  await grant(' FIRST@example.invalid ', 201)
  await grant(doc.email, 409)
  for (const [a, b, code] of [[doc.id, alice.id, '23505'], [alice.id, alice.id, '23514'], [bob.id, alice.id, '23503'], [doc.id, doc.id, '23514'], [doc.id, 99999, '23503']]) {
    await assert.rejects(pool.query('INSERT INTO public.doctor_patients(doctor_id,patient_id) VALUES($1,$2)', [a,b]), { code })
  }
  assert.deepEqual(await check('GET', '/doctors', alice.token, null, 200), [{ id: doc.id, name: doc.name, email: doc.email }])
  await check('DELETE', '/doctors/' + doc.id, bob.token, null, 404)
  await check('POST', '/doctors', doc.token, { email: doc.email }, 403)
  const root = '/doctor/patients/' + alice.id
  for (const method of ['POST','PUT','DELETE']) {
    const path = '/readings' + (method === 'POST' ? '' : '/1')
    await check(method, path, doc.token, { user_id: alice.id }, 403)
    await check(method, root + path, doc.token, null, 403)
  }
  await check('GET', '/reports/daily?date=2024-01-01', doc.token, null, 403)
  await check('GET', root + '/readings', doc.token, null, 200)
  await check('DELETE', '/doctors/' + doc.id, alice.token, null, 200)
  for (const path of ['/readings','/reports/daily','/reports/month-to-date','/reports/monthly']) {
    await check('GET', root + path + '?date=2024-01-01', doc.token, null, 403)
  }
  assert.deepEqual(await check('GET', '/doctor/patients', doc.token, null, 200), [])
})

test('isolated patient lists, paginated history and identical complete reports', async () => {
  const one = await doctor('one')
  const two = await doctor('two')
  for (const [doc, patient, other] of [[one,alice,bob],[two,bob,alice]]) {
    await check('POST', '/doctors', patient.token, { email: doc.email }, 201)
    assert.deepEqual(await check('GET', '/doctor/patients', doc.token, null, 200), [{ id: patient.id, name: patient.name }])
    await check('GET', '/doctor/patients/' + other.id + '/readings', doc.token, null, 403)
    const root = '/doctor/patients/' + patient.id
    await check('GET', root + '/reports/daily?date=bad', doc.token, null, 400)
    await check('GET', root + '/readings?limit=51', doc.token, null, 400)
    if (patient === alice) {
      for (const slot of ['after_lunch','after_breakfast']) {
        await check('POST', '/readings', patient.token, { slot, reading_date: '2024-02-01', glucose_value: slot === 'after_lunch' ? 120 : 100 }, 201)
      }
    }
    for (const path of ['/readings?page=2&limit=1','/reports/daily?date=2024-02-01','/reports/month-to-date?date=2024-02-15','/reports/monthly?date=2024-03-01']) {
      const result = await check('GET', root + path + '&user_id=' + other.id, doc.token, null, 200)
      assert.deepEqual(result, await check('GET', path, patient.token, null, 200))
      if (result.trend) assert.equal(result.trend[0].average, patient === alice ? 110 : null)
    }
  }
})
