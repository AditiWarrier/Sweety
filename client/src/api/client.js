import axios from 'axios'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
  timeout: 12000,
})

export const tokenKey = 'sweety.token'

api.interceptors.request.use(config => {
  if (config.authenticated) {
    const token = sessionStorage.getItem(tokenKey)
    if (token) config.headers.Authorization = `Bearer ${token}`
  }
  return config
})
