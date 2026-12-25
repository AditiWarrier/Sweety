import { expect, test, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { button, date, empty, field, openApp, row } from './app'

const daily = {
  ...empty, highest: 120, lowest: 95, average: 107.5, count: 2,
  readings: [{ ...row, id: 6, slot: 'morning_fasting', glucose_value: 95 }, row],
}
const mtd = {
  report_type: 'month_to_date', selected_date: date, start_date: '2026-03-01', end_date: date,
  highest: 120, lowest: 95, average: 105, count: 3,
  trend: [
    { date: '2026-03-01', average: 100, count: 1 },
    { date: '2026-03-02', average: null, count: 0 },
    { date, average: 107.5, count: 2 },
  ],
}
const monthly = {
  report_type: 'monthly', selected_date: date, start_date: '2026-02-01', end_date: '2026-02-28',
  highest: 119, lowest: 119, average: 119, count: 1,
  trend: Array.from({ length: 28 }, (_, i) => ({
    date: '2026-02-' + String(i + 1).padStart(2, '0'), average: i === 5 ? 119 : null, count: i === 5 ? 1 : 0,
  })),
}

test('daily values and ordered breakdown switch to a gapped trend and a single-day previous month', async () => {
  // Recharts measures the content box, which jsdom leaves at zero.
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(260)
  const { user } = openApp('/reports', {
    'get /reports/daily': daily,
    'get /reports/month-to-date': mtd,
    'get /reports/monthly': monthly,
  })
  const breakdown = await screen.findByRole('region', { name: 'Recorded readings' })
  expect(screen.getByText('3 Mar 2026')).toBeVisible()
  expect(screen.getAllByRole('definition').map(el => el.textContent)).toEqual([
    '120.0 mg/dL', '95.0 mg/dL', '107.5 mg/dL', '2', '95.0 mg/dL', '120.0 mg/dL',
  ])
  expect(within(breakdown).getAllByRole('term').map(el => el.textContent)).toEqual(['Morning (fasting)', 'After lunch'])
  expect(screen.queryByRole('figure')).toBeNull()
  await user.click(field('Month-to-date'))
  await screen.findByText('1 Mar 2026 – 3 Mar 2026')
  expect(screen.getByText('105.0')).toBeVisible()
  expect(await screen.findByRole('figure')).toHaveTextContent(/2 of 3 days.*Gaps/)
  await screen.findByLabelText(/Daily average glucose by calendar date/)
  expect(breakdown).not.toBeInTheDocument()
  await user.click(field('Monthly'))
  await screen.findByText('1 Feb 2026 – 28 Feb 2026')
  expect(screen.getByText(/entire calendar month before/)).toBeVisible()
  expect(await screen.findByRole('figure')).toHaveTextContent('1 of 28 days')
})

test('summary failure can be retried and empty periods show no numbers or chart', async () => {
  const pending = Promise.withResolvers()
  const { user } = openApp('/reports', {
    'get /reports/daily': vi.fn().mockReturnValueOnce(pending.promise).mockReturnValue(empty),
    'get /reports/month-to-date': {
      ...mtd, count: 0, average: null, highest: null, lowest: null,
      trend: mtd.trend.map(({ date }) => ({ date, average: null, count: 0 })),
    },
  })
  await screen.findByText(/Loading summary/)
  pending.reject(new Error('offline'))
  expect(await screen.findByRole('alert')).toHaveTextContent(/Could not load/)
  await user.click(button('Retry summary'))
  await screen.findByText(/No glucose readings/)
  await user.click(field('Month-to-date'))
  await screen.findByText('1 Mar 2026 – 3 Mar 2026')
  expect(screen.getByText(/No glucose readings/)).toBeVisible()
  expect(screen.queryByRole('definition')).toBeNull()
  expect(screen.queryByRole('figure')).toBeNull()
})
