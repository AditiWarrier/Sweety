import express from 'express'
import { register } from '../controllers/auth.js'

const router = express.Router()

router.post('/register', express.json(), register)

export default router
