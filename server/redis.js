import Redis from 'ioredis'

let client
let warned = false

function unavailable() {
  if (!warned) console.warn('Report cache unavailable. Using PostgreSQL.')
  warned = true
}

// Shared cache client only. A future worker needs its own retry policy.
export function cacheClient() {
  const url = process.env.REDIS_URL
  if (!url) return null
  if (!client) {
    try {
      if (!['redis:', 'rediss:'].includes(new URL(url).protocol)) throw new Error()
      client = new Redis(url, {
        connectTimeout: 800,
        commandTimeout: 300,
        enableOfflineQueue: false,
        autoResendUnfulfilledCommands: false,
        maxRetriesPerRequest: 0,
        retryStrategy: attempt => Math.min(500 * attempt, 10000),
      })
      client.on('error', unavailable)
      client.on('ready', () => {
        if (warned) console.info('Report cache reconnected.')
        warned = false
      })
    } catch {
      unavailable()
    }
  }
  return client?.status === 'ready' ? client : null
}

export function closeRedis() {
  client?.disconnect()
  client = undefined
}
