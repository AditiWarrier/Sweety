import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import FormField from '../components/FormField'
import AuthLayout from '../layouts/AuthLayout'
import { validateAuth } from './authValidation'

function submissionError(error) {
  if (!error.response) return 'Could not reach Sweety. Check your connection and try again.'
  const { status, data } = error.response
  if (status === 401) return 'Invalid email or password.'
  if (status === 409) return 'This email is already registered. Try signing in.'
  if (status === 400 && typeof data?.error === 'string') return data.error
  return 'Sweety is temporarily unavailable. Please try again later.'
}

export default function AuthPage({ register = false }) {
  const { login } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation()
  const [values, setValues] = useState({ name: '', email: '', password: '', confirm: '' })
  const [touched, setTouched] = useState({})
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const { errors, payload } = validateAuth(values, register)
  const action = register ? 'Create account' : 'Sign in'

  useEffect(() => {
    const previous = document.title
    document.title = `${action} | Sweety`
    return () => { document.title = previous }
  }, [action])

  function field(name) {
    return {
      name,
      value: values[name],
      error: touched[name] && errors[name],
      onBlur: () => setTouched(previous => ({ ...previous, [name]: true })),
      onChange: event => {
        setValues({ ...values, [name]: event.target.value })
        setMessage('')
      },
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (pending) return
    setTouched({ name: true, email: true, password: true, confirm: true })
    const firstError = Object.keys(errors)[0]
    if (firstError) {
      event.currentTarget.elements.namedItem(firstError).focus()
      return
    }
    setMessage('')
    setPending(true)
    try {
      if (register) {
        await api.post('/auth/register', payload)
        navigate('/login', { replace: true, state: { registered: true } })
      } else {
        await login(payload)
      }
    } catch (error) {
      setMessage(submissionError(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthLayout>
      <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
      <p className="intro">{register ? 'Enter your details to get started with Sweety.' : 'Sign in to your Sweety account.'}</p>
      {!register && state?.registered && !message && (
        <p role="status" className="mt-4 text-success">Account created. Sign in to continue.</p>
      )}
      <form noValidate onSubmit={handleSubmit} aria-busy={pending}>
        <fieldset disabled={pending} className="grid gap-field min-w-0">
          {register && <FormField {...field('name')} label="Full name" autoComplete="name" placeholder="Enter your full name" />}
          <FormField {...field('email')} label="Email address" type="email" autoComplete="email" placeholder="you@example.com" />
          <FormField {...field('password')} label="Password" type="password"
            autoComplete={register ? 'new-password' : 'current-password'}
            placeholder={register ? 'Create a password' : 'Enter your password'}
            hint={register ? 'Use at least 8 characters.' : undefined} />
          {register && <FormField {...field('confirm')} label="Confirm password" type="password" autoComplete="new-password" placeholder="Re-enter your password" />}
        </fieldset>
        {message && <p role="alert" className="error">{message}</p>}
        <button className="primary" type="submit" disabled={pending}>
          {pending ? 'Please wait…' : action}
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12h16m-6-6 6 6-6 6" />
          </svg>
        </button>
      </form>
      <p className="switch">
        {register ? 'Already have an account?' : 'New to Sweety?'}{' '}
        <Link to={register ? '/login' : '/register'} aria-disabled={pending}
          onClick={event => { if (pending) event.preventDefault() }}>
          {register ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </AuthLayout>
  )
}
