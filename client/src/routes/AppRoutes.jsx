import { Navigate, Route, Routes } from 'react-router'
import AppLayout from '../layouts/AppLayout'
import AuthPage from '../pages/AuthPage'
import Dashboard from '../pages/Dashboard'
import Reports from '../pages/Reports'
import ProtectedRoute from './ProtectedRoute'
import { useAuth } from '../context/AuthContext'

export default function AppRoutes() {
  const { user, loading, verificationFailed, retry, logout } = useAuth()
  if (loading || verificationFailed) {
    return (
      <main className="grid min-h-dvh place-items-center px-gutter">
        {loading ? <p role="status">Checking your session…</p> : (
          <div className="card max-w-md">
            <p role="alert">We couldn’t verify your session. Check your connection and try again.</p>
            <div className="flex flex-wrap gap-5 mt-5">
              <button className="primary" onClick={retry}>Try again</button>
              <button className="text-ocean underline" onClick={logout}>Log out</button>
            </div>
          </div>
        )}
      </main>
    )
  }

  const home = <Navigate to={user ? '/dashboard' : '/login'} replace />
  return (
    <Routes>
      <Route path="login" element={user ? home : <AuthPage key="login" />} />
      <Route path="register" element={user ? home : <AuthPage key="register" register />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="reports" element={<Reports />} />
        </Route>
      </Route>
      <Route path="*" element={home} />
    </Routes>
  )
}
