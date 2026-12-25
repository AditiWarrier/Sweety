import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, vi } from 'vitest'
import { api, tokenKey } from '../src/api/client'
import { AuthProvider } from '../src/context/AuthContext'
import AppRoutes from '../src/routes/AppRoutes'

export const patient = { id: 1, name: 'Pat', email: 'pat@example.invalid', role: 'patient' }
export const doctor = { id: 2, name: 'Lee', email: 'lee@example.invalid', role: 'doctor' }
export const date = '2026-03-03'
export const row = { id: 7, reading_date: date, slot: 'after_lunch', glucose_value: 120 }
export const empty = {
  report_type: 'daily', selected_date: date, start_date: date, end_date: date,
  highest: null, lowest: null, average: null, count: 0, readings: [],
}

export function historyPage(rows, { page, limit }) {
  const total = rows.length
  const totalPages = Math.ceil(total / limit)
  return {
    readings: rows.slice((page - 1) * limit, page * limit),
    pagination: { page, limit, total, totalPages, hasPreviousPage: page > 1, hasNextPage: page < totalPages },
  }
}

export function token() {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))
  return 'test.' + payload + '.unsigned'
}

export function fail(status, error) {
  throw { response: { status, data: { error } } }
}

const original = api.defaults.adapter
const unexpected = []
afterEach(() => {
  api.defaults.adapter = original
  expect(unexpected.splice(0)).toEqual([])
})

// Override only the HTTP transport. Keep the real API modules and interceptors.
export function openApp(path, handlers = {}, account = patient) {
  if (account && !sessionStorage.getItem(tokenKey)) sessionStorage.setItem(tokenKey, token())
  const routes = {
    'get /auth/me': account,
    'get /readings': ({ params }) => params.page ? historyPage([], params) : [],
    'get /reports/daily': empty,
    ...handlers,
  }
  api.defaults.adapter = vi.fn(async config => {
    const key = config.method + ' ' + config.url
    const handler = routes[key]
    if (!handler) {
      unexpected.push(key)
      throw new Error(key)
    }
    try {
      const data = typeof handler === 'function'
        ? await handler({ ...config, body: config.data && JSON.parse(config.data) })
        : handler
      return { data, status: config.method === 'post' && config.url !== '/auth/login' ? 201 : 200, config }
    } catch (error) {
      throw Object.assign(error, { config })
    }
  })
  const user = userEvent.setup()
  const { unmount } = render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider><AppRoutes /></AuthProvider>
    </MemoryRouter>,
  )
  return { user, unmount }
}

export const button = name => screen.getByRole('button', { name })
export const field = label => screen.getByLabelText(label)
