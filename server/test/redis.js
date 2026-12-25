import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import { once } from 'node:events'

export async function testRedis() {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address()
  await new Promise(resolve => probe.close(resolve))
  if (port === 6379) throw new Error('Refusing application Redis port')
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', timeout: 30000 }).trim()
  const name = 'sweety-test-' + randomUUID()
  const id = docker('create', '--name', name, '-p', '127.0.0.1:' + port + ':6379', 'redis:7.4-alpine')
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('Unexpected test container ID')
  return {
    url: 'redis://127.0.0.1:' + port,
    start() {
      docker('start', id)
      if (docker('port', id, '6379/tcp') !== '127.0.0.1:' + port) throw new Error('Unexpected test port')
    },
    stop: () => docker('stop', '-t', '3', id),
    remove: () => docker('rm', '-fv', id),
    cli: (...args) => docker('exec', id, 'redis-cli', '--raw', ...args),
  }
}
