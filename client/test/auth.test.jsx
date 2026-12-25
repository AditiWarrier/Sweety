import { expect, test, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { button, doctor, fail, field, openApp, patient, token } from './app'

const password = 'Sample words 4'
async function credentials(user) {
  await user.type(field('Email address'), 'Pat@Example.invalid')
  await user.type(field('Password'), password)
}

test('protected routes require login and invalid fields block submission', async () => {
  const { user } = openApp('/reports', {}, null)
  await user.click(await screen.findByRole('button', { name: 'Sign in' }))
  expect(field('Email address')).toHaveFocus()
  expect(field('Password')).toHaveAccessibleDescription('Enter your password.')
  await user.type(field('Email address'), 'broken')
  await user.type(field('Password'), 'short')
  expect(field('Email address')).toHaveAccessibleDescription(/valid email/)
  expect(field('Password')).toHaveAccessibleDescription(/at least 8/)
  await user.click(button('Show password'))
  expect(field('Password')).toHaveAttribute('type', 'text')
  await user.click(button('Hide password'))
  expect(field('Password')).toHaveAttribute('type', 'password')
})

test('registration validates name and confirmation, handles duplicates and redirects on success', async () => {
  const register = vi.fn().mockImplementationOnce(() => fail(409)).mockReturnValue({ user: patient })
  const { user } = openApp('/register', { 'post /auth/register': register }, null)
  await credentials(user)
  await user.type(field('Confirm password'), 'wrong')
  await user.click(button('Create account'))
  expect(field('Full name')).toHaveFocus()
  expect(field('Confirm password')).toHaveAccessibleDescription('Passwords do not match.')
  expect(register).not.toHaveBeenCalled()
  await user.type(field('Full name'), ' Pat ')
  await user.clear(field('Confirm password'))
  await user.type(field('Confirm password'), password)
  await user.click(button('Create account'))
  expect(await screen.findByRole('alert')).toHaveTextContent(/already registered/)
  await user.click(button('Create account'))
  expect(await screen.findByRole('status')).toHaveTextContent('Account created')
  expect(button('Sign in')).toBeEnabled()
  expect(register.mock.lastCall[0].body).toEqual({ name: 'Pat', email: patient.email, password })
})

test('invalid credentials allow retry, patient reaches diary and logs out', async () => {
  const login = vi.fn().mockImplementationOnce(() => fail(401)).mockReturnValue({ token: token(), user: patient })
  const { user } = openApp('/login', { 'post /auth/login': login }, null)
  await credentials(user)
  await user.click(button('Sign in'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.')
  await user.click(button('Sign in'))
  expect(await screen.findByText('Welcome, Pat')).toBeVisible()
  await user.click(button('Log out'))
  expect(await screen.findByText('Welcome back')).toBeVisible()
  expect(sessionStorage.length).toBe(0)
})

test('doctor login opens the patient selector without diary navigation', async () => {
  const { user } = openApp('/login', {
    'post /auth/login': { token: token(), user: doctor },
    'get /doctor/patients': [],
  }, null)
  await user.type(field('Email address'), doctor.email)
  await user.type(field('Password'), password)
  await user.click(button('Sign in'))
  expect(await screen.findByText('Doctor dashboard')).toBeVisible()
  expect(screen.queryByRole('link', { name: 'Diary' })).not.toBeInTheDocument()
})

test('session verification gates content and retries a network failure with the same token', async () => {
  const pending = Promise.withResolvers()
  const me = vi.fn().mockReturnValueOnce(pending.promise).mockReturnValue(patient)
  const { user } = openApp('/dashboard', { 'get /auth/me': me })
  expect(screen.getByRole('status')).toHaveTextContent(/Checking/)
  expect(screen.queryByText('Glucose diary')).toBeNull()
  pending.reject(new Error('offline'))
  await user.click(await screen.findByText('Try again'))
  expect(await screen.findByText('Glucose diary')).toBeVisible()
  for (const [request] of me.mock.calls) expect(request.headers.Authorization).toBe('Bearer ' + token())
})

test('an expired session clears the stored credentials and redirects to login', async () => {
  openApp('/dashboard', { 'get /auth/me': () => fail(401) })
  expect(await screen.findByText('Welcome back')).toBeVisible()
  expect(sessionStorage.length).toBe(0)
})
