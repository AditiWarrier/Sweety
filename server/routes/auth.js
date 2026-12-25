import express from 'express'
import { getMe, login, register } from '../controllers/auth.js'
import { authenticate } from '../middleware/auth.js'

const router = express.Router()

router.post('/register', express.json(), register)
router.post('/login', express.json(), login)
router.get('/me', authenticate, getMe)

export default router
