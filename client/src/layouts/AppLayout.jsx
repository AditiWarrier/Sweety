import { NavLink, Outlet } from 'react-router'
import { useAuth } from '../context/AuthContext'
import Wordmark from '../components/Wordmark'

export default function AppLayout() {
  const { logout, isDoctor } = useAuth()
  return (
    <div className="px-gutter sm:px-[4vw]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-divider py-5 text-midnight">
        <Wordmark />
        <nav aria-label="Main" className="order-last flex flex-wrap w-full gap-1 sm:order-none sm:w-auto">
          {isDoctor ? <NavLink to="/doctor" className="nav-link">Patients</NavLink> : (
            <>
              <NavLink to="/dashboard" className="nav-link">Diary</NavLink>
              <NavLink to="/reports" className="nav-link">Reports</NavLink>
              <NavLink to="/doctor-access" className="nav-link">Doctor Access</NavLink>
            </>
          )}
        </nav>
        <button className="font-semibold text-ocean hover:underline" onClick={logout}>Log out</button>
      </header>
      <main className="py-7 lg:py-10">
        <Outlet />
      </main>
    </div>
  )
}
