import { createHash } from 'node:crypto'
import bcrypt from 'bcrypt'
import { pool } from './pool.js'
import { calendarDate, slots } from '../validation/readings.js'
import { reportRange } from '../utils/reportRange.js'

// Public demonstration credentials, never used for other accounts.
const email = 'sweety.demo@example.com'
const password = 'SweetyDemo123!'
const conflict = 'Demo email already exists with a different password, role or name. No changes made.'

async function demoUser(client, name, email, password, role) {
  const inserted = await client.query(
    `INSERT INTO public.users (name, email, password_hash, role)
     VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING id`,
    [name, email, await bcrypt.hash(password, 12), role],
  )
  if (inserted.rowCount) return { id: inserted.rows[0].id, created: true }

  const { rows: [user] } = await client.query(
    'SELECT id, name, role, password_hash FROM public.users WHERE email = $1 FOR UPDATE', [email],
  )
  if (!user || user.role !== role || user.name !== name || !await bcrypt.compare(password, user.password_hash)) {
    throw new Error(conflict)
  }
  return { id: user.id, created: false }
}

function generateReadings(start, today, occupiedToday) {
  const names = Object.keys(slots)
  const readings = []
  const cursor = new Date(start + 'T00:00:00Z')
  const end = new Date(today + 'T00:00:00Z')
  while (cursor <= end) {
    const date = cursor.toISOString().slice(0, 10)
    // Use the date as a stable seed so overlapping months keep the same values.
    const bytes = createHash('sha256').update(date).digest()
    const day = cursor.getUTCDate()
    const count = [4, 4, 3, 2, 4, 1, 0, 4, 3, 4][(day - 1) % 10]
    const selected = date === today
      ? names.filter(slot => !occupiedToday.has(slot)).slice(0, Math.max(0, 3 - occupiedToday.size))
      : Array.from({ length: count }, (_, i) => names[(bytes[0] + i) % names.length])

    for (const slot of selected) {
      const sample = bytes[1 + names.indexOf(slot)]
      const value = slot === 'morning_fasting' ? 80 + sample % 39 : 100 + sample % 81
      readings.push({ reading_date: date, slot, glucose_value: value })
    }
    cursor.setUTCDate(day + 1)
  }
  return readings
}

async function seed() {
  const today = calendarDate()
  const { start_date } = reportRange('monthly', today)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { id: userId } = await demoUser(client, 'Sweety Demo', email, password, 'patient')
    const doctor = await demoUser(client, 'Sweety Doctor', 'sweety.doctor@example.com', 'SweetyDoctor123!', 'doctor')
    // Only the first creation of the demo doctor establishes consent.
    if (doctor.created) {
      await client.query(
        'INSERT INTO public.doctor_patients (doctor_id, patient_id) VALUES ($1, $2)',
        [doctor.id, userId],
      )
    }
    const { rows } = await client.query(
      'SELECT slot FROM public.glucose_readings WHERE user_id = $1 AND reading_date = $2',
      [userId, today],
    )
    const readings = generateReadings(start_date, today, new Set(rows.map(row => row.slot)))
    const result = await client.query(
      `INSERT INTO public.glucose_readings (user_id, reading_date, slot, glucose_value)
       SELECT $1, reading_date, slot, glucose_value
       FROM jsonb_to_recordset($2::jsonb) AS r(reading_date date, slot text, glucose_value integer)
       ON CONFLICT (user_id, reading_date, slot) DO NOTHING`,
      [userId, JSON.stringify(readings)],
    )
    await client.query('COMMIT')
    console.log(`Sweety Demo: added ${result.rowCount} readings (${start_date} through ${today}).`)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

try {
  await seed()
} catch (error) {
  console.error(error.message === conflict ? conflict : 'Demo seed failed. Check database settings and run npm run db:init.')
  process.exitCode = 1
} finally {
  await pool.end()
}
