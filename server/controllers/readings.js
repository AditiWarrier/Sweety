import { pool } from '../db/pool.js'
import { dateError, readingError, slots } from '../validation/readings.js'

// Format DATE in PostgreSQL so pg never converts a calendar day to a JS timestamp.
const fields = `id, user_id, to_char(reading_date, 'YYYY-MM-DD') AS reading_date,
                slot, glucose_value, created_at, updated_at`
const notFound = { error: 'Reading not found.' }

export async function listReadings(req, res) {
  const { date } = req.query
  if (date !== undefined) {
    const error = dateError(date)
    if (error) return res.status(400).json({ error })
  }
  const { rows } = await pool.query(
    `SELECT ${fields} FROM public.glucose_readings
     WHERE user_id = $1 AND ($2::date IS NULL OR reading_date = $2)
     ORDER BY glucose_readings.reading_date DESC, array_position($3::text[], slot)`,
    [req.user.id, date ?? null, Object.keys(slots)],
  )
  res.json(rows)
}

export async function getReading(req, res) {
  const { rows: [reading] } = await pool.query(
    `SELECT ${fields} FROM public.glucose_readings WHERE user_id = $1 AND id = $2`,
    [req.user.id, req.params.id],
  )
  if (!reading) return res.status(404).json(notFound)
  res.json(reading)
}

export async function saveReading(req, res) {
  const error = readingError(req.body)
  if (error) return res.status(400).json({ error })

  const { reading_date, slot, glucose_value } = req.body
  const { id } = req.params
  const values = [req.user.id, reading_date, slot, glucose_value]
  try {
    const result = id
      ? await pool.query(
          `UPDATE public.glucose_readings
           SET reading_date = $2, slot = $3, glucose_value = $4, updated_at = CURRENT_TIMESTAMP
           WHERE user_id = $1 AND id = $5 RETURNING ${fields}`,
          [...values, id],
        )
      : await pool.query(
          `INSERT INTO public.glucose_readings (user_id, reading_date, slot, glucose_value)
           VALUES ($1, $2, $3, $4) RETURNING ${fields}`,
          values,
        )
    if (!result.rowCount) return res.status(404).json(notFound)
    res.status(id ? 200 : 201).json(result.rows[0])
  } catch (err) {
    if (err.code === '23503' && err.constraint === 'glucose_readings_user_id_fkey') {
      return res.status(401).json({ error: 'Unauthorized.' })
    }
    if (err.code !== '23505' || err.constraint !== 'glucose_readings_user_id_reading_date_slot_key') {
      throw err
    }

    // A full day always conflicts. Let the unique constraint arbitrate concurrent
    // writes first, then distinguish a full day from a single occupied slot.
    const occupied = await pool.query(
      `SELECT slot FROM public.glucose_readings
       WHERE user_id = $1 AND reading_date = $2 AND id IS DISTINCT FROM $3`,
      [req.user.id, reading_date, id ?? null],
    )
    const label = slots[slot]
    const article = label.startsWith('A') ? 'an' : 'a'
    const message = occupied.rowCount === 4
      ? 'You can add only 4 readings per day.'
      : `You already have ${article} ${label} reading for this date.`
    res.status(409).json({ error: message })
  }
}

export async function deleteReading(req, res) {
  const result = await pool.query(
    'DELETE FROM public.glucose_readings WHERE user_id = $1 AND id = $2',
    [req.user.id, req.params.id],
  )
  if (!result.rowCount) return res.status(404).json(notFound)
  res.json({ message: 'Reading deleted successfully.' })
}
