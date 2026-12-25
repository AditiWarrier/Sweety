import jwt from 'jsonwebtoken'
import { pool } from '../db/pool.js'

export async function requireAccount(req, res, next) {
  res.set('Cache-Control', 'no-store')
  const result = await pool.query('SELECT role, report_version FROM public.users WHERE id = $1', [req.user.id])
  if (!result.rowCount) return res.status(401).json({ error: 'Unauthorized.' })
  req.reportVersion = result.rows[0].report_version
  req.user.role = result.rows[0].role
  next()
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) return res.status(403).json({ error: 'Access denied.' })
    next()
  }
}

export function authenticate(req, res, next) {
  const match = /^Bearer +([^\s,]+)$/i.exec(req.get('Authorization') ?? '')
  if (!match) {
    return res.status(401).json({ error: 'Unauthorized.' })
  }

  const secret = process.env.JWT_SECRET
  if (!secret || Buffer.byteLength(secret.trim()) < 32) {
    return res.status(500).json({ error: 'Internal server error.' })
  }

  let claims
  try {
    claims = jwt.verify(match[1], secret, { algorithms: ['HS256'] })
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({ error: 'Unauthorized.' })
    }
    throw error
  }

  // Login signs a decimal string for a positive PostgreSQL INTEGER.
  if (!Number.isFinite(claims?.exp) || typeof claims.sub !== 'string' ||
      !/^[1-9]\d{0,9}$/.test(claims.sub) || Number(claims.sub) > 2147483647) {
    return res.status(401).json({ error: 'Unauthorized.' })
  }

  req.user = { id: Number(claims.sub) }
  next()
}
