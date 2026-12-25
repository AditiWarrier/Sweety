import express from 'express'
import accessRoutes from './routes/access.js'
import cors from 'cors'
import authRoutes from './routes/auth.js'
import readingsRoutes from './routes/readings.js'
import reportsRoutes from './routes/reports.js'

export const app = express()

const frontendOrigin = process.env.FRONTEND_ORIGIN
app.use(cors({ origin: frontendOrigin ? [frontendOrigin] : false }))

app.get('/health', (req, res) => {
  res.json({ status: 'ok' })
})

app.use('/api', accessRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/readings', readingsRoutes)
app.use('/api/reports', reportsRoutes)

app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body.' })
  }
  if (error instanceof URIError && error.status === 400) {
    return res.status(400).json({ error: 'Invalid URL.' })
  }
  if (error.status === 413 || error.status === 415) {
    return res.status(error.status).json({
      error: error.status === 413 ? 'Request body too large.' : 'Unsupported encoding.',
    })
  }
  res.status(500).json({ error: 'Internal server error.' })
})

