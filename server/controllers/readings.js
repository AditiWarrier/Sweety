import { pool } from '../db/pool.js'
import { dateError, readingError, slots } from '../validation/readings.js'

// Format DATE in PostgreSQL so pg never converts a calendar day to a JS timestamp.
const fields = `id, user_id, to_char(reading_date, 'YYYY-MM-DD') AS reading_date,
                slot, glucose_value, created_at, updated_at`
const notFound = { error: 'Reading not found.' }
const maxOffset = 1_000_000
const positiveInteger = value =>
  typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))

export async function listReadings(req, res) {
  const { date, page, limit } = req.query
  if (date !== undefined) {
    const error = dateError(date)
    if (error) return res.status(400).json({ error })
  }
  const params = [req.patientId ?? req.user.id, date ?? null, Object.keys(slots)]
  const matching = `FROM public.glucose_readings
                    WHERE user_id = $1 AND ($2::date IS NULL OR reading_date = $2)`
  const order = 'ORDER BY reading_date DESC, array_position($3::text[], slot), id'
  if (!req.patientId && page === undefined && limit === undefined) {
    const { rows } = await pool.query(`SELECT ${fields} ${matching} ${order}`, params)
    return res.json(rows)
  }

  if (page !== undefined && !positiveInteger(page)) {
    return res.status(400).json({ error: 'Page must be a positive integer.' })
  }
  if (limit !== undefined && (!positiveInteger(limit) || Number(limit) > 50)) {
    return res.status(400).json({ error: 'Limit must be an integer from 1 to 50.' })
  }
  const current = Number(page ?? 1)
  const size = Number(limit ?? 10)
  if (current - 1 > Math.floor(maxOffset / size)) {
    return res.status(400).json({ error: 'Page offset cannot exceed 1,000,000 readings.' })
  }

  // One snapshot. The count survives even when the requested page is empty.
  const { rows } = await pool.query(
    `SELECT totals.total, page_rows.*
     FROM (SELECT COUNT(*)::integer AS total ${matching}) totals
     LEFT JOIN (SELECT ${fields} ${matching} ${order} LIMIT $4 OFFSET $5) page_rows ON true
     ${order}`,
    [...params, size, (current - 1) * size],
  )
  const { total } = rows[0]
  const totalPages = Math.ceil(total / size)
  res.json({
    readings: rows[0].id === null ? [] : rows.map(({ total, ...reading }) => reading),
    pagination: {
      page: current, limit: size, total, totalPages,
      hasNextPage: current < totalPages, hasPreviousPage: current > 1 && total > 0,
    },
  })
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
