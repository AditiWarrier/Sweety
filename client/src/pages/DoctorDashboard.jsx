import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { doctorReportKey, restoreSelection, today } from './diary'
import useAccessList from '../hooks/useAccessList'
import Reports from './Reports'
import ReadingHistory from '../components/ReadingHistory'

function LineIcon({ children }) {
  return (
    <svg aria-hidden="true" className="size-6 text-ocean" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

function OverviewCard({ icon, label, value, description }) {
  return (
    <div className="card flex gap-4 p-5 sm:p-6">
      <div className="grid size-11 shrink-0 place-items-center rounded-full bg-mist">{icon}</div>
      <dl>
        <dt className="font-medium text-ocean">{label}</dt>
        <dd className="my-1 font-serif text-3xl font-medium text-midnight">{value}</dd>
        <dd className="text-sm text-muted">{description}</dd>
      </dl>
    </div>
  )
}

function PatientOverview({ count }) {
  return (
    <>
      <p className="mt-2">Review your patients' glucose patterns and support informed care.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:gap-6">
        <OverviewCard label="Authorized patients" value={count ?? '—'} description="Patients sharing their readings"
          icon={<LineIcon>
            <circle cx="9" cy="7" r="3.5" />
            <path d="M2 20v-1a7 5 0 0 1 14 0v1M16 4a3.5 3.5 0 0 1 0 7m2 4q4 1 4 5" />
          </LineIcon>} />
        <OverviewCard label="Access permissions" value="Read-only" description="Patient-controlled access"
          icon={<LineIcon>
            <path d="M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM9 12l2 2 4-5" />
          </LineIcon>} />
      </div>
    </>
  )
}

export default function DoctorDashboard() {
  const { user } = useAuth()
  const { people, failed, reload } = useAccessList('/doctor/patients')
  const [selected, setSelected] = useState(() => {
    const { patientId } = restoreSelection(doctorReportKey, user.id, today())
    return Number.isInteger(patientId) && patientId > 0 && patientId <= 2147483647 ? String(patientId) : ''
  })
  const [denied, setDenied] = useState(false)
  // Only a match in the current server list can mount reports or history.
  const patient = people?.find(person => person.id === Number(selected))
  useEffect(() => {
    if (!selected || (people && !patient)) {
      sessionStorage.removeItem(doctorReportKey)
      setSelected('')
    }
  }, [selected, people, patient])

  const onDenied = useCallback(() => {
    setSelected('')
    setDenied(true)
    reload()
  }, [reload])

  return (
    <>
      <h1>Doctor dashboard</h1>
      {!patient && <PatientOverview count={people?.length} />}
      <div className={patient ? 'my-6' : 'card my-5 sm:my-6'}>
        {denied && <p role="alert" className="mb-4">Patient access is no longer available. The patient may have revoked access.</p>}
        {!patient && people?.length > 0 && (
          <>
            <h2>Select a patient</h2>
            <p className="mt-1 mb-4 text-sm text-muted">Select an authorized patient to view their glucose history and reports.</p>
          </>
        )}
        {failed ? <p role="alert">Could not load patients.</p>
          : !people ? <p role="status">Loading patients…</p>
          : !people.length ? (
            <>
              <h2>No patients have granted you access yet.</h2>
              <p className="mt-2 text-muted">Patients must grant access from their Doctor Access page before you can view their readings.</p>
            </>
          )
          : (
            <label className={patient ? 'block max-w-md font-medium' : 'block max-w-md font-medium md:mr-6 md:inline-block md:w-2/3 md:align-bottom'}>
              Authorized patient
              <select className="control mt-2" value={selected} onChange={event => {
                setDenied(false)
                setSelected(event.target.value)
              }}>
                <option value="">Choose a patient</option>
                {people.map(person => <option key={person.id} value={person.id}>{person.name} (#{person.id})</option>)}
              </select>
            </label>
          )}
        {(people || failed) && <button className="diary-link" onClick={() => {
          if (!failed) setSelected('')
          reload()
        }}>{failed ? 'Retry' : 'Refresh patients'}</button>}
      </div>
      {!patient && people?.length > 0 && (
        <div className="mx-auto max-w-lg pt-2 text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-cream/70">
            <LineIcon>
              <rect x="9" y="2" width="6" height="4" rx="1" />
              <path d="M9 4H6q-2 0-2 2v14q0 2 2 2h12q2 0 2-2V6q0-2-2-2h-3M8 11h8m-8 5h5" />
            </LineIcon>
          </div>
          <h2>Your patients' insights await</h2>
          <p className="mt-2 text-muted">Choose a patient to explore their daily readings, historical trends and glucose reports.</p>
        </div>
      )}
      {patient && (
        <section key={patient.id}>
          <p className="mb-5 font-medium break-words">Read-only access for {patient.name} (#{patient.id})</p>
          <Reports patientId={patient.id} onDenied={onDenied} />
          <ReadingHistory patientId={patient.id} onDenied={onDenied} />
        </section>
      )}
    </>
  )
}
