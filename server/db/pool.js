import dotenv from 'dotenv'
import { Pool } from 'pg'
import { fileURLToPath } from 'node:url'

dotenv.config({
  path: fileURLToPath(new URL('../.env', import.meta.url)),
  quiet: true,
})

// pg reads these variables directly. Avoid falling back to a different database.
for (const key of ['PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD']) {
  if (!process.env[key]) {
    throw new Error(`Missing ${key}. Check server/.env.`)
  }
}

export const pool = new Pool()

pool.on('error', (error) => {
  console.error('Idle PostgreSQL connection failed', error.code)
})
