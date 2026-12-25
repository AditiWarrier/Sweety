import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { after, before } from 'node:test'
import { startDatabase } from './database.js'

let stop, server
export let pool, base, alice, bob
export const password = randomBytes(16).toString('hex')

export async function request(method, path, token, body) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(base + path, {
    method, headers, body: typeof body === 'string' ? body : JSON.stringify(body ?? undefined),
  })
  return { headers: response.headers, status: response.status, data: await response.json() }
}

export async function check(method, path, token, body, status, message) {
  const result = await request(method, path, token, body)
  assert.equal(result.status, status, `${method} ${path} expected ${status}, got ${result.status}`)
  if (message) assert.deepEqual(result.data, { error: message })
  return result.data
}

export async function account(name) {
  const credentials = { email: name + '@example.invalid', password }
  const { user } = await check('POST', '/auth/register', null, { name, ...credentials }, 201)
  const login = await check('POST', '/auth/login', null, credentials, 200)
  assert.deepEqual(login.user, user)
  return { ...user, token: login.token }
}

before(async () => {
  stop = await startDatabase()
  const db = await import('../db/pool.js')
  pool = db.pool
  const { rows: [info] } = await pool.query('SELECT inet_server_port() AS port, current_user AS role')
  assert.equal(info.port, Number(process.env.PGPORT))
  assert.equal(info.role, process.env.PGUSER)
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'))
  const { app } = await import('../app.js')
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port + '/api'
  alice = await account('Alice')
  bob = await account('Bob')
})

after(async () => {
  server?.close()
  await pool?.end()
  stop?.()
})
