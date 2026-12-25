import { expect, test, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { button, date, field, historyPage, openApp, row } from './app'

const rows = Array.from({ length: 21 }, (_, i) => ({
  ...row, id: i + 1, glucose_value: 100 + i,
  reading_date: new Date(Date.parse(date) - i * 86400000).toISOString().slice(0, 10),
}))

test('history pages, boundaries, focus and page-size reset use server metadata', async () => {
  const { user } = openApp('/dashboard', {
    'get /readings': ({ params }) => params.page ? historyPage(rows, params) : rows.slice(0, 1),
  })
  await screen.findByText('21 readings in total')
  expect(button('Previous')).toHaveAttribute('aria-disabled', 'true')
  const next = button('Next')
  await user.click(next)
  await screen.findByText('Page 2 of 3')
  expect(next).toHaveFocus()
  expect(screen.getByRole('cell', { name: '110' })).toBeVisible()
  await user.keyboard('{Enter}')
  await screen.findByText('Page 3 of 3')
  expect(next).toHaveAttribute('aria-disabled', 'true')
  expect(screen.getAllByRole('row')).toHaveLength(2)
  await user.click(button('Previous'))
  await screen.findByText('Page 2 of 3')
  for (const [limit, pages, count] of [[20, 2, 20], [50, 1, 21], [10, 3, 10]]) {
    await user.selectOptions(field(/Rows per page/), String(limit))
    await screen.findByText('Page 1 of ' + pages)
    expect(screen.getAllByRole('row')).toHaveLength(count + 1)
    expect(field('Diary date')).toHaveValue(date)
  }
})

test('history retries independently after failure and explains an empty list', async () => {
  const pending = Promise.withResolvers()
  const list = vi.fn().mockReturnValueOnce(pending.promise).mockReturnValue(historyPage([], { page: 1, limit: 10 }))
  const { user } = openApp('/dashboard', {
    'get /readings': ({ params }) => params.page ? list() : [],
  })
  await screen.findByText(/Loading history/)
  pending.reject(new Error('offline'))
  await user.click(await screen.findByText('Retry history'))
  await screen.findByText(/after your first reading/)
  expect(button('Next')).toHaveAttribute('aria-disabled', 'true')
})

test('deleting the only row on the final page recovers the preceding page', async () => {
  const data = rows.slice(0, 11)
  const { user } = openApp('/dashboard', {
    'get /readings': ({ params }) => params.page ? historyPage(data, params) : data.filter(r => r.reading_date === params.date),
    'delete /readings/11': () => {
      data.pop()
      return { message: 'Reading deleted successfully.' }
    },
  })
  await screen.findByText('Page 1 of 2')
  await user.click(button('Next'))
  await screen.findByText('Page 2 of 2')
  // The diary date is independent of the history page.
  fireEvent.change(field('Diary date'), { target: { value: rows[10].reading_date } })
  await user.click(await screen.findByRole('button', { name: 'Delete After lunch' }))
  await user.click(button('Delete'))
  await screen.findByText('Page 1 of 1')
  expect(screen.getByText('10 readings in total')).toBeVisible()
  expect(screen.queryByRole('cell', { name: '110' })).toBeNull()
})
