import { Queue, Worker } from 'bullmq'
import { processReminders } from './reminders.js'

const jobName = 'daily-reminders'
const schedulerId = 'sweety-daily-reminders'
const options = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: 30,
  removeOnFail: 50,
}

export function reminderConfig() {
  const url = process.env.REDIS_URL
  const timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata'
  const time = process.env.REMINDER_TIME ?? '21:00'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Invalid REMINDER_TIME')
  new Intl.DateTimeFormat('en', { timeZone })
  if (!url || !['redis:', 'rediss:'].includes(new URL(url).protocol)) throw new Error('Invalid REDIS_URL')
  const [hour, minute] = time.split(':').map(Number)
  const name = process.env.REMINDER_QUEUE ?? 'sweety-reminders'
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(name)) throw new Error('Invalid REMINDER_QUEUE')
  return { url, timeZone, pattern: `${minute} ${hour} * * *`, name }
}

function watchErrors(queue) {
  let last = 0
  queue.on('error', () => {
    if (Date.now() - last > 30000) {
      console.error('Reminder queue connection or processing error.')
      last = Date.now()
    }
  })
  return queue
}

export function reminderQueue({ name, url }) {
  return watchErrors(new Queue(name, {
    connection: {
      url, connectTimeout: 3000, commandTimeout: 5000, maxRetriesPerRequest: 1,
      retryStrategy: attempt => attempt <= 2 ? attempt * 500 : null,
    },
  }))
}

export function schedule(queue, { pattern, timeZone }) {
  return queue.upsertJobScheduler(schedulerId, { pattern, tz: timeZone }, {
    name: jobName, data: { timeZone }, opts: options,
  })
}

export function trigger(queue, { timeZone }) {
  return queue.add(jobName, { timeZone }, options)
}

export function reminderWorker({ name, url }, log) {
  const worker = new Worker(name, job => processReminders(job, log), {
    connection: { url, maxRetriesPerRequest: null, connectTimeout: 5000 },
  })
  worker.on('failed', job => console.error('Reminder job failed, attempt', job?.attemptsMade))
  return watchErrors(worker)
}
