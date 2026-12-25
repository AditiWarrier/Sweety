import express from 'express'
import { authenticate, requireAccount, requireRole } from '../middleware/auth.js'
import { report } from '../controllers/reports.js'
import { listReadings } from '../controllers/readings.js'
import { authorizedPatient, listDoctors, listPatients, grant, revoke } from '../controllers/access.js'

const router = express.Router()
router.use('/doctors', authenticate, requireAccount, requireRole('patient'))
router.get('/doctors', listDoctors)
router.post('/doctors', express.json(), grant)
router.delete('/doctors/:doctorId', revoke)

router.use('/doctor', authenticate, requireAccount, requireRole('doctor'))
router.get('/doctor/patients', listPatients)
const patient = '/doctor/patients/:patientId'
router.use(patient, authorizedPatient, (req, res, next) => {
  if (req.method !== 'GET') return res.status(403).json({ error: 'Read-only access.' })
  next()
})
router.get(patient + '/readings', listReadings)
router.get(patient + '/reports/daily', report('daily'))
router.get(patient + '/reports/month-to-date', report('month_to_date'))
router.get(patient + '/reports/monthly', report('monthly'))

export default router
