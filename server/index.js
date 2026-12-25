import { app } from './app.js'
import { cacheClient, closeRedis } from './redis.js'
import { pool } from './db/pool.js'

cacheClient()
const port = process.env.PORT || 3000

const server = app.listen(port, () => {
  console.log(`Sweety API listening on http://localhost:${port}`)
})

function shutdown() {
  server.close(async () => {
    closeRedis()
    await pool.end()
  })
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
