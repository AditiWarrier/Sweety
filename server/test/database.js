import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'

// Run only in a test process, before importing the app or its pool.
export async function startDatabase() {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address()
  await new Promise(resolve => probe.close(resolve))
  if (port === 5432) throw new Error('Refusing to use the local database port')

  const bin = process.env.PG_BIN || (process.platform === 'win32'
    ? 'C:/Program Files/PostgreSQL/18/bin' : '')
  const dir = mkdtempSync(join(tmpdir(), 'sweety-test-'))
  const data = join(dir, 'data')
  const role = 'test_' + randomBytes(8).toString('hex')
  const password = randomBytes(32).toString('hex')
  function run(tool, ...args) {
    execFileSync(join(bin, tool), ['-D', data, ...args], { stdio: 'ignore' })
  }

  let running = false
  function stop() {
    if (running) run('pg_ctl', '-w', 'stop')
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }

  try {
    const pwFile = join(dir, 'password')
    writeFileSync(pwFile, password, { mode: 0o600 })
    run('initdb', '-U', role, '-A', 'scram-sha-256', '--pwfile=' + pwFile,
      '--no-sync', '--locale=C', '-E', 'UTF8')
    run('pg_ctl', '-l', join(dir, 'test.log'), '-o', `-h 127.0.0.1 -p ${port}`, '-w', 'start')
    running = true
    if (Number(readFileSync(join(data, 'postmaster.pid'), 'utf8').split('\n')[3]) !== port) {
      throw new Error('Temporary database port mismatch')
    }
    Object.assign(process.env, {
      REDIS_URL: '', REPORT_CACHE_DEBUG: 'false', NODE_ENV: 'test',
      PGHOST: '127.0.0.1', PGPORT: String(port), PGDATABASE: 'postgres',
      PGUSER: role, PGPASSWORD: password, PGSSLMODE: 'disable',
      JWT_SECRET: randomBytes(32).toString('hex'), APP_TIMEZONE: 'Asia/Kolkata',
    })
    return stop
  } catch (error) {
    stop()
    throw error
  }
}
