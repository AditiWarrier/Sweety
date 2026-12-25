import { Outlet } from 'react-router'
import { useAuth } from '../context/AuthContext'
import Wordmark from '../components/Wordmark'

export default function AppLayout() {
  const { logout } = useAuth()
  return (
    <div className="mx-auto max-w-4xl px-gutter">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-divider py-5 text-midnight">
        <Wordmark />
        <button className="font-semibold text-ocean hover:underline" onClick={logout}>Log out</button>
      </header>
      <main className="py-10">
        <Outlet />
      </main>
    </div>
  )
}
