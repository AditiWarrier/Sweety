import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { pool } from '../db/pool.js'

// Keep bcrypt work comparable for known and unknown email addresses.
const dummyHash = await bcrypt.hash('unused', 12)

function normalizeEmail(email) {
  return email.trim().toLowerCase()
}

const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

export function validEmail(email) {
  const local = email.split('@')[0]
  return email.length <= 254 && local.length <= 64 &&
    !local.startsWith('.') && !local.endsWith('.') && !local.includes('..') &&
    emailPattern.test(email)
}

export async function register(req, res) {
  if (req.is('application/json') === false) {
    return res.status(415).json({ error: 'Send an application/json body.' })
  }

  if ((req.body?.role !== undefined && req.body.role !== 'patient') || req.query.role !== undefined) {
    return res.status(400).json({ error: 'Registration is for patients only.' })
  }

  for (const field of ['name', 'email', 'password']) {
    if (typeof req.body?.[field] !== 'string') {
      return res.status(400).json({ error: `${field} is required and must be a string.` })
    }
  }

  const name = req.body.name.trim()
  const email = normalizeEmail(req.body.email)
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
       RETURNING id, name, email, role, created_at`,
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

export async function login(req, res) {
  if (req.is('application/json') === false) {
    return res.status(415).json({ error: 'Send an application/json body.' })
  }

  const { email, password } = req.body ?? {}
  if (typeof email !== 'string' || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'Email and password are required strings.' })
  }

  const normalizedEmail = normalizeEmail(email)
  if (!validEmail(normalizedEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address.' })
  }

  const secret = process.env.JWT_SECRET
  if (!secret || Buffer.byteLength(secret.trim()) < 32) {
    return res.status(500).json({ error: 'Internal server error.' })
  }

  const { rows: [user] } = await pool.query(
    `SELECT id, name, email, role, created_at, password_hash
     FROM public.users WHERE email = $1`,
    [normalizedEmail],
  )
  const matches = Buffer.byteLength(password) <= 72 &&
    await bcrypt.compare(password, user?.password_hash ?? dummyHash)
  if (!user || !matches) {
    return res.status(401).json({ error: 'Invalid email or password.' })
  }

  const token = jwt.sign({}, secret, {
    algorithm: 'HS256',
    subject: String(user.id),
    expiresIn: '24h',
  })
  const { id, name, created_at } = user
  res.set('Cache-Control', 'no-store').json({
    token,
    user: { id, name, email: user.email, role: user.role, created_at },
  })
}

export async function getMe(req, res) {
  const { rows: [user] } = await pool.query(
    'SELECT id, name, email, role, created_at FROM public.users WHERE id = $1',
    [req.user.id],
  )
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized.' })
  }

  res.set('Cache-Control', 'no-store').json(user)
}
