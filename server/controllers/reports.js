import { cachedReport } from '../reportCache.js'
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

// Integer offsets keep the calendar in PostgreSQL DATE arithmetic.
const trend = `,
  (SELECT json_agg(json_build_object(
     'date', to_char(day, 'YYYY-MM-DD'),
     'average', average,
     'count', COALESCE(count, 0)
   ) ORDER BY day)
   FROM (
     SELECT $2::date + n AS day
     FROM generate_series(0, $3::date - $2::date) AS dates(n)
   ) calendar
   LEFT JOIN (
     SELECT reading_date, ROUND(AVG(glucose_value), 1) AS average, COUNT(*) AS count
     FROM period GROUP BY reading_date
   ) totals ON reading_date = day) AS trend`

export function report(type) {
  return async (req, res) => {
    const { date } = req.query
    const error = dateError(date)
    if (error) return res.status(400).json({ error })

    const range = reportRange(type, date)
    if (range.start_date.startsWith('0000-')) {
      return res.status(400).json({ error: 'The previous month is outside the supported date range.' })
    }
    const patientId = req.patientId ?? req.user.id
    const result = await cachedReport(patientId, req.reportVersion, type, date,
      () => calculateReport(patientId, type, date, range))
    if (process.env.NODE_ENV !== 'production' && process.env.REPORT_CACHE_DEBUG === 'true') {
      res.set('X-Report-Cache', result.status)
    }
    res.json(result.data)
  }
}

async function calculateReport(patientId, type, date, range) {
  const daily = type === 'daily'
  const params = [patientId, range.start_date, range.end_date]
  if (daily) params.push(Object.keys(slots))

  const { rows: [summary] } = await pool.query(
    `WITH period AS (
       SELECT id, reading_date, slot, glucose_value
       FROM public.glucose_readings
       WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3
     )
     SELECT MAX(glucose_value) AS highest,
            MIN(glucose_value) AS lowest,
            ROUND(AVG(glucose_value), 1)::float8 AS average,
            COUNT(*)::integer AS count
            ${daily ? dailyReadings : trend}
     FROM period`,
    params,
  )
  return { report_type: type, selected_date: date, ...range, ...summary }
}
