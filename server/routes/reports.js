import express from 'express'
import { authenticate, requireAccount, requireRole } from '../middleware/auth.js'
import { report } from '../controllers/reports.js'

const router = express.Router()

router.use(authenticate, requireAccount, requireRole('patient'))
router.get('/daily', report('daily'))
router.get('/month-to-date', report('month_to_date'))
router.get('/monthly', report('monthly'))

export default router
