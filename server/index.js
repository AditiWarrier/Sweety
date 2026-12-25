import express from 'express'
import cors from 'cors'
import authRoutes from './routes/auth.js'

const app = express()
const port = process.env.PORT || 3000

const frontendOrigin = process.env.FRONTEND_ORIGIN
app.use(cors({ origin: frontendOrigin ? [frontendOrigin] : false }))

app.get('/health', (req, res) => {
  res.json({ status: 'ok' })
})

app.use('/api/auth', authRoutes)

app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body.' })
  }
  if (error.status === 413 || error.status === 415) {
    return res.status(error.status).json({
      error: error.status === 413 ? 'Request body too large.' : 'Unsupported encoding.',
    })
  }
  res.status(500).json({ error: 'Internal server error.' })
})

app.listen(port, () => {
  console.log(`Sweety API listening on http://localhost:${port}`)
})
