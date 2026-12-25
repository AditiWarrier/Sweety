import { pool } from '../db/pool.js'
import { validEmail } from './auth.js'

function validId(value) {
  return /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647
}

export async function listDoctors(req, res) {
  const { rows } = await pool.query(
    `SELECT id, name, email FROM public.users
     JOIN public.doctor_patients ON doctor_id = id WHERE patient_id = $1 ORDER BY name, id`,
    [req.user.id],
  )
  res.json(rows)
}

export async function grant(req, res) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid doctor email.' })
  const result = await pool.query(
    `WITH doctor AS (SELECT id FROM public.users WHERE email = $1 AND role = 'doctor'),
     granted AS (
       INSERT INTO public.doctor_patients (doctor_id, patient_id)
       SELECT id, $2 FROM doctor ON CONFLICT DO NOTHING RETURNING doctor_id
     )
     SELECT doctor_id FROM doctor LEFT JOIN granted ON true`,
    [email, req.user.id],
  )
  if (!result.rowCount) return res.status(404).json({ error: 'No doctor found with this email.' })
  if (!result.rows[0].doctor_id) return res.status(409).json({ error: 'This doctor already has access.' })
  res.status(201).json({ message: 'Access granted.' })
}

export async function revoke(req, res) {
  const { doctorId } = req.params
  if (!validId(doctorId)) return res.status(400).json({ error: 'Invalid doctor ID.' })
  const result = await pool.query(
    'DELETE FROM public.doctor_patients WHERE patient_id = $1 AND doctor_id = $2',
    [req.user.id, doctorId],
  )
  if (!result.rowCount) return res.status(404).json({ error: 'Authorization not found.' })
  res.json({ message: 'Access revoked.' })
}

export async function listPatients(req, res) {
  const { rows } = await pool.query(
    `SELECT id, name FROM public.users
     JOIN public.doctor_patients ON patient_id = id WHERE doctor_id = $1 ORDER BY name, id`,
    [req.user.id],
  )
  res.json(rows)
}

export async function authorizedPatient(req, res, next) {
  const { patientId } = req.params
  if (!validId(patientId)) return res.status(400).json({ error: 'Invalid patient ID.' })
  const result = await pool.query(
    'SELECT report_version FROM public.doctor_patients JOIN public.users ON id = patient_id WHERE doctor_id = $1 AND patient_id = $2',
    [req.user.id, patientId],
  )
  if (!result.rowCount) return res.status(403).json({ error: 'Patient access is no longer available.' })
  req.reportVersion = result.rows[0].report_version
  req.patientId = Number(patientId)
  next()
}
