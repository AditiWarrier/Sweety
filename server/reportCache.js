import { createHmac } from 'node:crypto'
import { cacheClient } from './redis.js'

function ttl() {
  const value = Number(process.env.REPORT_CACHE_TTL)
  return Number.isInteger(value) && value >= 1 && value <= 3600 ? value : 300
}

// Bind the serialized response to its exact key. Never interpret unsigned
// or misplaced content as a report. Bump the namespace for format changes.
function signature(key, body) {
  const signingKey = createHmac('sha256', process.env.JWT_SECRET).update('sweety:report-integrity:v1').digest()
  return createHmac('sha256', signingKey).update(key + '\n' + body).digest('hex')
}

export async function cachedReport(patientId, version, type, date, calculate) {
  const redis = cacheClient()
  const bypass = async () => ({ status: 'BYPASS', data: await calculate() })
  if (!redis || !version) return bypass()
  const key = `sweety:reports:v1:${patientId}:${version}:${type}:${date}`
  let value
  try {
    value = await redis.get(key)
  } catch {
    return bypass()
  }
  if (value) {
    const body = value.slice(65)
    if (value === signature(key, body) + ':' + body) {
      try {
        return { status: 'HIT', data: JSON.parse(body) }
      } catch {
        // Rebuild an unreadable entry.
      }
    }
  }

  // Keep the version captured before calculation even if another request
  // commits a mutation in the meantime. Late writes then expire unused.
  const data = await calculate()
  const body = JSON.stringify(data)
  try {
    await redis.set(key, signature(key, body) + ':' + body, 'EX', ttl())
    return { status: 'MISS', data }
  } catch {
    return { status: 'BYPASS', data }
  }
}
