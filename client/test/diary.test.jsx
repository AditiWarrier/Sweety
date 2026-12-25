import { expect, test, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { button, date, empty, fail, field, historyPage, openApp, row } from './app'

const value = () => field(/Glucose value/)
const addLunch = () => screen.findByRole('button', { name: 'Add reading for After lunch' })

test('empty slots, historical date restoration and Today navigation', async () => {
  const first = openApp('/dashboard')
  await addLunch()
  expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent))
    .toEqual(['Morning (fasting)', 'After breakfast', 'After lunch', 'After dinner'])
  expect(screen.getAllByText('No reading yet')).toHaveLength(4)
  expect(button('Next day')).toBeDisabled()
  await first.user.click(button('Previous day'))
  await screen.findByText('2 Mar 2026')
  first.unmount()
  const { user } = openApp('/dashboard')
  expect(await screen.findByLabelText('Diary date')).toHaveValue('2026-03-02')
  await user.click(button('Today'))
  expect(field('Diary date')).toHaveValue(date)
})

test('add dialog rejects missing fields, future dates and invalid glucose without submitting', async () => {
  const { user } = openApp('/dashboard')
  await addLunch()
  await user.click(button('Add reading'))
  fireEvent.change(field('Reading date'), { target: { value: '' } })
  await user.click(button('Save'))
  expect(field('Reading date')).toHaveAccessibleDescription('Please select a date.')
  expect(field('Time slot')).toHaveAccessibleDescription('Please select a time slot.')
  expect(value()).toHaveAccessibleDescription('Please enter a glucose value.')
  fireEvent.change(field('Reading date'), { target: { value: '2026-03-04' } })
  await user.selectOptions(field('Time slot'), 'after_lunch')
  await user.type(value(), '100')
  await user.click(button('Save'))
  expect(field('Reading date')).toHaveAccessibleDescription(/future/)
  fireEvent.change(field('Reading date'), { target: { value: date } })
  for (const invalid of ['39', '601', '105.5', 'abc']) {
    await user.clear(value())
    await user.type(value(), invalid)
    await user.click(button('Save'))
    expect(value()).toHaveAccessibleDescription(/whole number between 40 and 600/)
  }
  await user.click(button('Cancel'))
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('a failed save retains input through duplicate, full-day and server errors', async () => {
  const save = vi.fn()
    .mockImplementationOnce(() => fail(409, 'You already have an After lunch reading for this date.'))
    .mockImplementationOnce(() => fail(409, 'You can add only 4 readings per day.'))
    .mockImplementationOnce(() => fail(500))
  const { user } = openApp('/dashboard', { 'post /readings': save })
  await user.click(await addLunch())
  await user.type(value(), '104')
  for (const message of [/already have/, /only 4/, /temporarily unavailable/]) {
    await user.click(button('Save'))
    expect(await screen.findByText(message)).toBeVisible()
    expect(value()).toHaveValue('104')
    expect(field('Time slot')).toHaveValue('after_lunch')
  }
})

test('create and edit accept inclusive bounds, refresh summary and history, and delete only on confirmation', async () => {
  let saved
  const write = vi.fn(({ body }) => {
    saved = { id: row.id, ...body }
    return saved
  })
  const remove = vi.fn(() => {
    saved = null
    return { message: 'Reading deleted successfully.' }
  })
  const { user } = openApp('/dashboard', {
    'post /readings': write, 'put /readings/7': write, 'delete /readings/7': remove,
    'get /readings': ({ params }) => {
      const rows = saved ? [saved] : []
      return params.page ? historyPage(rows, params) : rows
    },
    'get /reports/daily': () => saved ? {
      ...empty, count: 1, readings: [saved], highest: saved.glucose_value,
      lowest: saved.glucose_value, average: saved.glucose_value,
    } : empty,
  })
  await user.click(await addLunch())
  const summary = within(screen.getByRole('region', { name: 'Daily summary' }))
  await user.type(value(), '40')
  await user.click(button('Save'))
  await screen.findByText('1 of 4 recorded')
  expect(saved).toEqual({ ...row, glucose_value: 40 })
  expect(await summary.findAllByText('40.0')).toHaveLength(3)
  await screen.findByRole('cell', { name: '40' })
  await user.click(button('Edit After lunch'))
  expect(value()).toHaveValue('40')
  await user.click(button('Cancel'))
  expect(write).toHaveBeenCalledTimes(1)
  await user.click(button('Edit After lunch'))
  await user.clear(value())
  await user.type(value(), '600')
  await user.click(button('Save'))
  await screen.findByText('Reading updated.')
  expect(saved.glucose_value).toBe(600)
  expect(await summary.findAllByText('600.0')).toHaveLength(3)
  await screen.findByRole('cell', { name: '600' })
  await user.click(button('Delete After lunch'))
  expect(screen.getByRole('dialog')).toHaveAccessibleDescription(/600 mg/)
  await user.click(button('Cancel'))
  expect(remove).not.toHaveBeenCalled()
  await user.click(button('Delete After lunch'))
  await user.click(button('Delete'))
  await screen.findByText('Reading deleted.')
  expect(remove).toHaveBeenCalledOnce()
  await summary.findByText(/No glucose readings/)
  await screen.findByText('0 readings in total')
  expect(await addLunch()).toBeEnabled()
})
