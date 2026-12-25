import { pool } from './db/pool.js'
import { calendarDate } from './validation/readings.js'

export function reminderDate(job) {
  // BullMQ stores the scheduled occurrence in prevMillis. Manual jobs
  // use their original enqueue timestamp. Neither depends on retry time.
  const instant = job.repeatJobKey ? job.opts.prevMillis : job.timestamp
  if (!Number.isSafeInteger(instant)) throw new Error('Invalid reminder timestamp')
  return calendarDate(new Date(instant), job.data.timeZone)
}

export async function processReminders(job, log = console.log) {
  const date = reminderDate(job)
  let result
  try {
    result = await pool.query(
      `INSERT INTO public.reminder_logs (patient_id, reminder_date, recorded_readings)
       SELECT u.id, $1::date, COUNT(r.id)
       FROM public.users u
       LEFT JOIN public.glucose_readings r ON r.user_id = u.id AND r.reading_date = $1::date
       WHERE u.role = 'patient'
       GROUP BY u.id HAVING COUNT(r.id) < 4
       ORDER BY u.id
       ON CONFLICT (patient_id, reminder_date) DO NOTHING
       RETURNING patient_id, recorded_readings`,
      [date],
    )
  } catch {
    // BullMQ persists failed reasons and traces in Redis.
    throw new Error('Reminder database operation failed')
  }
  for (const { patient_id, recorded_readings } of result.rows) {
    log(JSON.stringify({
      event: 'reminder_generated', patient_id, date, recorded_readings,
      remaining_readings: 4 - recorded_readings,
    }))
  }
  return result.rowCount
}
