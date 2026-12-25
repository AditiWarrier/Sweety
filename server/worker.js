import { pool } from './db/pool.js'
import { reminderConfig, reminderQueue, reminderWorker, schedule } from './reminderQueue.js'

let worker
let queue
let closing = false

async function shutdown() {
  if (closing) return
  closing = true
  try {
    await worker?.close()
    await queue?.close()
  } catch {
    console.error('Reminder shutdown failed.')
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)

try {
  const config = reminderConfig()
  queue = reminderQueue(config)
  await queue.waitUntilReady()
  await schedule(queue, config)
  await queue.close()
  if (!closing) {
    worker = reminderWorker(config)
    await worker.waitUntilReady()
    console.log('Reminder worker ready.', config.pattern, config.timeZone)
  }
} catch {
  console.error('Reminder startup failed. Check REDIS_URL, APP_TIMEZONE and REMINDER_TIME.')
  process.exitCode = 1
  await shutdown()
}
