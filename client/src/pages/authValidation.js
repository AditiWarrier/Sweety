const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

export function validateAuth(values, register) {
  const name = values.name.trim()
  const email = values.email.trim().toLowerCase()
  const local = email.split('@')[0]
  const { password, confirm } = values
  const errors = {}

  if (register && (!name || name.includes('\0'))) errors.name = 'Enter your full name.'
  if (!email) errors.email = 'Enter your email address.'
  else if (email.length > 254 || local.length > 64 || local.startsWith('.') ||
    local.endsWith('.') || local.includes('..') || !emailPattern.test(email)) {
    errors.email = 'Enter a valid email address, such as name@example.com.'
  }

  if (!password) errors.password = 'Enter your password.'
  else if ([...password].length < 8) errors.password = 'Use at least 8 characters.'
  else if (new TextEncoder().encode(password).length > 72) {
    errors.password = 'This password is too long. Try a shorter one.'
  }
  if (register && !confirm) errors.confirm = 'Confirm your password.'
  else if (register && password !== confirm) errors.confirm = 'Passwords do not match.'

  return { errors, payload: register ? { name, email, password } : { email, password } }
}
