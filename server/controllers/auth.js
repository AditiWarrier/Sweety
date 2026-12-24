import bcrypt from 'bcrypt'
import { pool } from '../db/pool.js'

const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

function validEmail(email) {
  const local = email.split('@')[0]
  return email.length <= 254 && local.length <= 64 &&
    !local.startsWith('.') && !local.endsWith('.') && !local.includes('..') &&
    emailPattern.test(email)
}

export async function register(req, res) {
  if (req.is('application/json') === false) {
    return res.status(415).json({ error: 'Send an application/json body.' })
  }

  for (const field of ['name', 'email', 'password']) {
    if (typeof req.body?.[field] !== 'string') {
      return res.status(400).json({ error: `${field} is required and must be a string.` })
    }
  }

  const name = req.body.name.trim()
  const email = req.body.email.trim().toLowerCase()
  const { password } = req.body

  if (!name || name.includes('\0')) {
    return res.status(400).json({ error: 'Enter a nonempty name without null characters.' })
  }
  if (!validEmail(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' })
  }
  if ([...password].length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({
      error: 'Password must be at least 8 characters and at most 72 UTF-8 bytes.',
    })
  }

  const hash = await bcrypt.hash(password, 12)
  try {
    const { rows } = await pool.query(
      `INSERT INTO public.users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [name, email, hash],
    )
    res.status(201).json({ user: rows[0] })
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'users_email_key') {
      return res.status(409).json({ error: 'Email is already registered.' })
    }
    throw error
  }
}
