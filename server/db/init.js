import { readFile } from 'node:fs/promises'
import { pool } from './pool.js'

try {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  await pool.query(schema)
  console.log('Database schema initialized.')
} catch (error) {
  console.error('Database schema initialization failed:', error.code || error.name)
  process.exitCode = 1
} finally {
  await pool.end()
}
