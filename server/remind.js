import { pool } from './db/pool.js'
import { reminderConfig, reminderQueue, trigger } from './reminderQueue.js'

let queue
try {
  const config = reminderConfig()
  queue = reminderQueue(config)
  await queue.waitUntilReady()
  await trigger(queue, config)
  console.log('Reminder job queued. Check the worker console.')
} catch {
  console.error('Could not enqueue reminders. Check Redis and reminder configuration.')
  process.exitCode = 1
} finally {
  await queue?.close()
  await pool.end()
}
