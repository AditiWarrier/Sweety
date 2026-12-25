import { pool } from '../db/pool.js'
import { dateError, slots } from '../validation/readings.js'
import { reportRange } from '../utils/reportRange.js'

// Aggregate the daily list in the same statement as the statistics so both
// see the same rows even when another request changes a reading.
const dailyReadings = `,
  COALESCE(json_agg(json_build_object(
    'id', id,
    'reading_date', to_char(reading_date, 'YYYY-MM-DD'),
    'slot', slot,
    'glucose_value', glucose_value
  ) ORDER BY array_position($4::text[], slot)), '[]'::json) AS readings`

export function report(type) {
  return async (req, res) => {
    const { date } = req.query
    const error = dateError(date)
    if (error) return res.status(400).json({ error })

    const range = reportRange(type, date)
    if (range.start_date.startsWith('0000-')) {
      return res.status(400).json({ error: 'The previous month is outside the supported date range.' })
    }
    const daily = type === 'daily'
    const params = [req.user.id, range.start_date, range.end_date]
    if (daily) params.push(Object.keys(slots))

    const { rows: [summary] } = await pool.query(
      `SELECT MAX(glucose_value) AS highest,
              MIN(glucose_value) AS lowest,
              ROUND(AVG(glucose_value), 1)::float8 AS average,
              COUNT(*)::integer AS count
              ${daily ? dailyReadings : ''}
       FROM public.glucose_readings
       WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3`,
      params,
    )
    res.json({ report_type: type, selected_date: date, ...range, ...summary })
  }
}
