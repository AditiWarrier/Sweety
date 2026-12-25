import express from 'express'
import { authenticate, requireAccount } from '../middleware/auth.js'
import { report } from '../controllers/reports.js'

const router = express.Router()

router.use(authenticate, requireAccount)
router.get('/daily', report('daily'))
router.get('/month-to-date', report('month_to_date'))
router.get('/monthly', report('monthly'))

export default router
