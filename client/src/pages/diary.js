export const slots = {
  morning_fasting: 'Morning (fasting)',
  after_breakfast: 'After breakfast',
  after_lunch: 'After lunch',
  after_dinner: 'After dinner',
}

const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: import.meta.env.VITE_APP_TIMEZONE || 'Asia/Kolkata',
  year: 'numeric', month: '2-digit', day: '2-digit',
})

export function today() {
  return calendar.format(new Date())
}

export const diaryDateKey = 'sweety.diaryDate'
export const reportKey = 'sweety.report'
export const doctorReportKey = 'sweety.doctorReport'

export function restoreSelection(key, userId, currentDay) {
  const fallback = { date: currentDay }
  let saved
  try {
    saved = JSON.parse(sessionStorage.getItem(key))
  } catch {
    return fallback
  }
  if (saved?.userId !== userId) return fallback
  const { date } = saved
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      date < '0001-01-01' || date > currentDay) return fallback

  // Round-trip to reject dates the browser would normalize, such as February 30.
  const parsed = new Date(date + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date) ? saved : fallback
}

// Calendar arithmetic stays in UTC throughout, independent of the browser's zone.
export function shiftDay(date, offset) {
  const day = new Date(date + 'T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + offset)
  return day.toISOString().slice(0, 10)
}

export function displayDate(date) {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })
}

export function validateReading({ reading_date, slot, glucose_value }) {
  const errors = {}
  if (!reading_date) errors.reading_date = 'Please select a date.'
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(reading_date)) errors.reading_date = 'Please enter a valid date.'
  else if (reading_date > today()) errors.reading_date = 'Date cannot be in the future.'
  if (!Object.hasOwn(slots, slot)) errors.slot = 'Please select a time slot.'
  const value = glucose_value.trim()
  if (!value) errors.glucose_value = 'Please enter a glucose value.'
  else if (!/^\d+$/.test(value) || Number(value) < 40 || Number(value) > 600) {
    errors.glucose_value = 'Value must be a whole number between 40 and 600 mg/dL.'
  }
  return errors
}
