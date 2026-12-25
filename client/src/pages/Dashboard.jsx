import { useAuth } from '../context/AuthContext'

export default function Dashboard() {
  const { user } = useAuth()
  return <h1 className="break-words">Welcome, {user.name}!</h1>
}
