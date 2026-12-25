import express from 'express'
import { authenticate, requireAccount, requireRole } from '../middleware/auth.js'
import { listReadings, getReading, saveReading, deleteReading } from '../controllers/readings.js'

const router = express.Router()

router.use(authenticate, requireAccount, requireRole('patient'))

router.param('id', (req, res, next, id) => {
  if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) {
    return res.status(400).json({ error: 'Invalid reading ID.' })
  }
  next()
})

router.get('/', listReadings)
router.post('/', express.json(), saveReading)
router.get('/:id', getReading)
router.put('/:id', express.json(), saveReading)
router.delete('/:id', deleteReading)

export default router
