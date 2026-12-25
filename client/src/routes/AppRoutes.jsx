import { Navigate, Route, Routes } from 'react-router'
import AppLayout from '../layouts/AppLayout'
import AuthPage from '../pages/AuthPage'
import DoctorAccess from '../pages/DoctorAccess'
import DoctorDashboard from '../pages/DoctorDashboard'
import Dashboard from '../pages/Dashboard'
import Reports from '../pages/Reports'
import ProtectedRoute from './ProtectedRoute'
import { useAuth } from '../context/AuthContext'

export default function AppRoutes() {
  const { user, isDoctor, loading, verificationFailed, retry, logout } = useAuth()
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

  const home = <Navigate to={!user ? '/login' : isDoctor ? '/doctor' : '/dashboard'} replace />
  return (
    <Routes>
      <Route path="login" element={user ? home : <AuthPage key="login" />} />
      <Route path="register" element={user ? home : <AuthPage key="register" register />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          {isDoctor ? <Route path="doctor" element={<DoctorDashboard />} /> : (
            <>
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="reports" element={<Reports />} />
              <Route path="doctor-access" element={<DoctorAccess />} />
            </>
          )}
        </Route>
      </Route>
      <Route path="*" element={home} />
    </Routes>
  )
}
