// The input is a validated calendar date in the application's timezone.
export function reportRange(type, date) {
  if (type === 'daily') return { start_date: date, end_date: date }

  const first = date.slice(0, 8) + '01'
  if (type === 'month_to_date') return { start_date: first, end_date: date }

  // Day zero is the previous month's last day. Use UTC only for arithmetic.
  const last = new Date(first + 'T00:00:00Z')
  last.setUTCDate(0)
  const end = last.toISOString().slice(0, 10)
  return { start_date: end.slice(0, 8) + '01', end_date: end }
}
