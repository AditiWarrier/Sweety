export const slots = {
  morning_fasting: 'Morning (fasting)',
  after_breakfast: 'After breakfast',
  after_lunch: 'After lunch',
  after_dinner: 'After dinner',
}

export function calendarDate(now = new Date(), timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata') {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

export function dateError(date) {
  if (date == null || date === '') return 'Please select a date.'
  const invalid = 'Please enter a valid date.'
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return invalid

  const [year, month, day] = date.split('-').map(Number)
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (!year || !days[month - 1] || !day || day > days[month - 1]) return invalid
  if (date > calendarDate()) return 'Date cannot be in the future.'
}

export function readingError(body) {
  const { reading_date, slot, glucose_value } = body ?? {}
  const error = dateError(reading_date)
  if (error) return error
  if (slot == null || slot === '') return 'Please select a time slot.'
  if (typeof slot !== 'string' || !Object.hasOwn(slots, slot)) {
    return 'Please select a valid time slot.'
  }
  if (glucose_value == null || glucose_value === '') return 'Please enter a glucose value.'
  if (!Number.isInteger(glucose_value) || glucose_value < 40 || glucose_value > 600) {
    return 'Value must be a whole number between 40 and 600 mg/dl.'
  }
}
