import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { doctorReportKey, restoreSelection, today } from './diary'
import useAccessList from '../hooks/useAccessList'
import Reports from './Reports'
import ReadingHistory from '../components/ReadingHistory'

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
      <div className="my-6">
        {denied && <p role="alert" className="mb-4">Patient access is no longer available. The patient may have revoked access.</p>}
        {failed ? <p role="alert">Could not load patients.</p>
          : !people ? <p role="status">Loading patients…</p>
          : !people.length ? <p>No patients have granted you access yet.</p>
          : (
            <label className="block max-w-md font-medium">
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
