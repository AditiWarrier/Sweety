import { expect, test, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { button, doctor, empty, fail, field, historyPage, openApp, patient, row } from './app'

const authorized = {
  'get /doctor/patients': [patient],
  'get /doctor/patients/1/readings': ({ params }) => historyPage([row], params),
  'get /doctor/patients/1/reports/daily': {
    ...empty, readings: [row], count: 1, average: 120, lowest: 120, highest: 120,
  },
}

test('patient grants access by email, reviews and revokes it', async () => {
  let doctors = []
  const grant = vi.fn(() => {
    doctors = [doctor]
    return { message: 'Access granted.' }
  })
  const { user } = openApp('/doctor-access', {
    'get /doctors': () => doctors,
    'post /doctors': grant,
    'delete /doctors/2': () => {
      doctors = []
      return { message: 'Access revoked.' }
    },
  })
  await screen.findByText('No doctors have access.')
  await user.type(field('Doctor email'), doctor.email)
  await user.click(button('Grant access'))
  await screen.findByText(doctor.email)
  expect(grant.mock.calls[0][0].body).toEqual({ email: doctor.email })
  await user.click(button(/Revoke access for lee/))
  await screen.findByText('Access revoked.')
  expect(await screen.findByText('No doctors have access.')).toBeVisible()
})

test('doctor retries an unavailable patient list and sees no patient data without grants', async () => {
  const { user } = openApp('/doctor', {
    'get /doctor/patients': vi.fn().mockRejectedValueOnce(new Error('offline')).mockReturnValue([]),
  }, doctor)
  await user.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findByText(/No patients have granted/)).toBeVisible()
  expect(screen.queryByRole('table')).toBeNull()
})

test('overview follows refreshed grants and disappears when a patient is selected', async () => {
  const list = vi.fn().mockReturnValueOnce([patient]).mockReturnValue([patient, { id: 3, name: 'Sam' }])
  const { user } = openApp('/doctor', { ...authorized, 'get /doctor/patients': list }, doctor)
  expect(await screen.findByText('1')).toBeVisible()
  await user.click(button('Refresh patients'))
  expect(await screen.findByText('2')).toBeVisible()
  expect(screen.getByText("Your patients' insights await")).toBeVisible()
  await user.selectOptions(field(/Authorized patient/), '1')
  await screen.findByRole('table')
  expect(screen.queryByText('Authorized patients')).toBeNull()
  expect(screen.queryByText('Select a patient')).toBeNull()
  await user.selectOptions(field(/Authorized patient/), '')
  expect(screen.getByText('2')).toBeVisible()
  expect(screen.queryByRole('table')).toBeNull()
})

test('only a confirmed empty list shows zero and explains how to grant access', async () => {
  const list = Promise.withResolvers()
  const { user } = openApp('/doctor', {
    'get /doctor/patients': vi.fn().mockReturnValueOnce(list.promise).mockReturnValue([]),
  }, doctor)
  await screen.findByText(/Loading patients/)
  expect(screen.queryByText('0')).toBeNull()
  list.reject(new Error('offline'))
  await screen.findByText('Could not load patients.')
  expect(screen.queryByText('0')).toBeNull()
  await user.click(button('Retry'))
  expect(await screen.findByText('0')).toBeVisible()
  expect(screen.getByText(/Patients must grant access/)).toBeVisible()
  expect(screen.queryByText("Your patients' insights await")).toBeNull()
})

test('read-only reports and history restore only after fresh authorization', async () => {
  const previousDay = { ...empty, selected_date: '2026-03-02', start_date: '2026-03-02', end_date: '2026-03-02' }
  const routes = {
    ...authorized,
    'get /doctor/patients/1/reports/daily': ({ params }) =>
      params.date === previousDay.selected_date ? previousDay : authorized['get /doctor/patients/1/reports/daily'],
    'get /doctor/patients/1/reports/month-to-date': {
      ...previousDay, report_type: 'month_to_date', start_date: '2026-03-01',
      trend: ['2026-03-01', '2026-03-02'].map(date => ({ date, average: null, count: 0 })),
    },
  }
  const { user, unmount } = openApp('/doctor', routes, doctor)
  await user.selectOptions(await screen.findByLabelText(/Authorized patient/), '1')
  await screen.findByText('Recorded readings')
  await screen.findByRole('cell', { name: '120' })
  expect(screen.queryByRole('button', { name: /Add reading|Edit|Delete/ })).toBeNull()
  await user.click(button('Previous day'))
  await user.click(field('Month-to-date'))
  await screen.findByText('1 Mar 2026 – 2 Mar 2026')
  unmount()
  const list = Promise.withResolvers()
  const history = vi.fn(authorized['get /doctor/patients/1/readings'])
  openApp('/doctor', { ...routes, 'get /doctor/patients': () => list.promise, 'get /doctor/patients/1/readings': history }, doctor)
  await screen.findByText(/Loading patients/)
  expect(history).not.toHaveBeenCalled()
  expect(screen.queryByText('Reports')).toBeNull()
  list.resolve([patient])
  await screen.findByText('1 Mar 2026 – 2 Mar 2026')
  expect(field(/Authorized patient/)).toHaveValue('1')
  expect(field('Report date')).toHaveValue('2026-03-02')
  expect(field('Month-to-date')).toBeChecked()
  await screen.findByRole('table')
})

test('a forbidden report clears patient details and history and reloads grants', async () => {
  const { user } = openApp('/doctor', {
    ...authorized,
    'get /doctor/patients': vi.fn().mockReturnValueOnce([patient]).mockReturnValue([]),
    'get /doctor/patients/1/reports/monthly': () => fail(403),
  }, doctor)
  await user.selectOptions(await screen.findByLabelText(/Authorized patient/), '1')
  await screen.findByRole('table')
  await user.click(field('Monthly'))
  await screen.findByText(/No patients have granted/)
  expect(screen.getByRole('alert')).toHaveTextContent(/revoked/)
  expect(screen.queryByRole('table')).toBeNull()
  expect(screen.queryByText(/Read-only access/)).toBeNull()
  await waitFor(() => expect(sessionStorage.getItem('sweety.doctorReport')).toBeNull())
})
