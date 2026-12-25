import bcrypt from 'bcrypt'
import { pool } from './pool.js'
import { validEmail } from '../controllers/auth.js'

// Operator-only provisioning. Never accept a password on the command line.
try {
  const name = process.argv[2]?.trim()
  const email = process.argv[3]?.trim().toLowerCase()
  const password = process.env.DOCTOR_PASSWORD
  if (!name || !email || !validEmail(email) || !password ||
      [...password].length < 8 || Buffer.byteLength(password) > 72) {
    console.error('Provide a name, valid email and DOCTOR_PASSWORD (8+ characters, up to 72 bytes).')
    process.exitCode = 1
  } else {
    const result = await pool.query(
      `INSERT INTO public.users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'doctor') ON CONFLICT (email) DO NOTHING`,
      [name, email, await bcrypt.hash(password, 12)],
    )
    if (!result.rowCount) {
      console.error('Email already exists. No changes made.')
      process.exitCode = 1
    } else console.log('Doctor created.')
  }
} catch {
  console.error('Could not provision doctor. Check the database configuration and schema.')
  process.exitCode = 1
} finally {
  await pool.end()
}
