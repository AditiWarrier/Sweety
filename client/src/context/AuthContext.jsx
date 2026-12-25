import { createContext, useContext, useEffect, useState } from 'react'
import { api, tokenKey } from '../api/client'
import { diaryDateKey, doctorReportKey, reportKey } from '../pages/diary'

export const AuthContext = createContext(null)

export function useAuth() {
  return useContext(AuthContext)
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(sessionStorage.getItem(tokenKey)))
  const [verificationFailed, setVerificationFailed] = useState(false)

  function logout() {
    sessionStorage.removeItem(tokenKey)
    sessionStorage.removeItem(diaryDateKey)
    sessionStorage.removeItem(reportKey)
    sessionStorage.removeItem(doctorReportKey)
    setUser(null)
    setVerificationFailed(false)
  }

  async function login(credentials) {
    const { data } = await api.post('/auth/login', credentials)
    sessionStorage.removeItem(doctorReportKey)
    sessionStorage.setItem(tokenKey, data.token)
    setUser(data.user)
  }

  useEffect(() => {
    if (!loading && !verificationFailed && user?.role !== 'doctor') {
      sessionStorage.removeItem(doctorReportKey)
    }
  }, [loading, verificationFailed, user])

  useEffect(() => {
    if (!user) return
    // Only schedule sign-out here. Login or /me has already authenticated the user.
    const payload = sessionStorage.getItem(tokenKey).split('.')[1]
    const { exp } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    const timer = setTimeout(logout, Math.max(0, exp * 1000 - Date.now()))
    return () => clearTimeout(timer)
  }, [user])

  useEffect(() => {
    const interceptor = api.interceptors.response.use(undefined, error => {
      const token = sessionStorage.getItem(tokenKey)
      if (error.response?.status === 401 && error.config?.authenticated &&
          token && error.config.headers.Authorization === `Bearer ${token}`) {
        logout()
      }
      return Promise.reject(error)
    })
    return () => api.interceptors.response.eject(interceptor)
  }, [])

  useEffect(() => {
    if (!loading) return
    const controller = new AbortController()
    async function verify() {
      try {
        const { data } = await api.get('/auth/me', {
          authenticated: true,
          signal: controller.signal,
        })
        if (!controller.signal.aborted) setUser(data)
      } catch (error) {
        // Only a protected 401 invalidates the stored session.
        if (!controller.signal.aborted && error.response?.status !== 401) {
          setVerificationFailed(true)
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    verify()
    return () => controller.abort()
  }, [loading])

  function retry() {
    setVerificationFailed(false)
    setLoading(true)
  }

  return (
    <AuthContext.Provider value={{ user, isDoctor: user?.role === 'doctor', loading, verificationFailed, retry, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
