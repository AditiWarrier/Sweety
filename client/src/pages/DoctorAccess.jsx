import { useState } from 'react'
import { api } from '../api/client'
import { readingError } from '../api/readings'
import useAccessList from '../hooks/useAccessList'

export default function DoctorAccess() {
  const { people, failed, reload } = useAccessList('/doctors')
  const [email, setEmail] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function changeAccess(id) {
    if (pending) return
    setPending(true)
    setError('')
    setMessage('')
    try {
      const { data } = id
        ? await api.delete('/doctors/' + id, { authenticated: true })
        : await api.post('/doctors', { email }, { authenticated: true })
      setMessage(data.message)
      if (!id) setEmail('')
      reload()
    } catch (reason) {
      setError(readingError(reason))
      reload()
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="max-w-2xl">
      <h1>Doctor Access</h1>
      <p className="mt-3">A doctor you authorize can view all your readings and reports, including future entries, until you revoke access. Verify the email before sharing.</p>
      <form className="card my-6" onSubmit={event => {
        event.preventDefault()
        changeAccess()
      }}>
        <label className="field-label" htmlFor="doctor-email">Doctor email</label>
        <input className="control" required type="email" id="doctor-email" value={email}
          disabled={pending} onChange={event => setEmail(event.target.value)} />
        {email.trim().toLowerCase() === 'sweety.doctor@example.com' &&
          <p className="error">This is a public demo account. Only share synthetic data.</p>}
        <button className="primary mt-4" disabled={pending}>Grant access</button>
      </form>
      {pending && <p role="status">Updating access…</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <h2 className="mt-6 mb-3">Authorized doctors</h2>
      {failed ? <div role="alert">Could not load doctors. <button className="diary-link" onClick={reload}>Retry</button></div>
        : !people ? <p role="status">Loading doctors…</p>
        : !people.length ? <p>No doctors have access.</p>
        : <ul className="card divide-y divide-divider">
          {people.map(person => (
            <li key={person.id} className="flex flex-wrap justify-between items-center gap-3 py-2">
              <div className="min-w-0 break-words"><strong>{person.name}</strong><p>{person.email}</p></div>
              <button className="diary-link" disabled={pending} aria-label={'Revoke access for ' + person.email}
                onClick={() => changeAccess(person.id)}>Revoke access</button>
            </li>
          ))}
        </ul>}
    </section>
  )
}
