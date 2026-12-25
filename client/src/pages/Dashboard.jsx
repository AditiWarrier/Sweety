import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { getReadings, readingError } from '../api/readings'
import ReadingDialog from '../components/ReadingDialog'
import ReadingHistory from '../components/ReadingHistory'
import DateNavigation from '../components/DateNavigation'
import ReportSummary from '../components/ReportSummary'
import useToday from '../hooks/useToday'
import { diaryDateKey, displayDate, restoreSelection, slots } from './diary'

function SlotIcon({ slot }) {
  const paths = {
    morning_fasting: 'M2 17h20M5 21h14M6 17a6 6 0 0 1 12 0M12 3v4M8 6l4-4 4 4M3 10l2 2m14 0 2-2',
    after_breakfast: 'M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM17 10h2a3 3 0 0 1 0 6h-2M7 3v2m5-2v2M2 21h16',
    after_lunch: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    after_dinner: 'M21 14A9.5 9.5 0 0 1 10 3a9.5 9.5 0 1 0 11 11ZM17 3v5m-2.5-2.5h5',
  }
  return (
    <svg aria-hidden="true" className="size-11 rounded-full bg-mist p-2.5 text-ocean" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[slot]} />
    </svg>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const currentDay = useToday()
  const [day, setDay] = useState(() => restoreSelection(diaryDateKey, user.id, currentDay).date)
  const [readings, setReadings] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [action, setAction] = useState(null)
  const [revision, setRevision] = useState(0)
  const [historyRevision, setHistoryRevision] = useState(0)

  useEffect(() => {
    sessionStorage.setItem(diaryDateKey, JSON.stringify({ userId: user.id, date: day }))
  }, [user.id, day])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    getReadings(day, signal).then(rows => {
      if (!signal.aborted) setReadings(rows)
    }).catch(reason => {
      if (!signal.aborted) setError(readingError(reason))
    })
    return () => controller.abort()
  }, [day, revision])

  function refresh(date, feedback = '') {
    if (date.length !== 10 || date > currentDay || date < '0001-01-01') return
    setDay(date)
    setAction(null)
    setMessage(feedback)
    setReadings(null)
    setError('')
    setRevision(value => value + 1)
  }

  return (
    <>
      <div className="page-heading">
        <div className="min-w-0">
          <p className="text-muted mb-1 break-words">Welcome, {user.name}</p>
          <h1>Glucose diary</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <DateNavigation label="Diary date" day={day} currentDay={currentDay} onChange={refresh} />
          <button className="primary mt-0" onClick={() => setAction({})} disabled={!readings}>
            <span aria-hidden="true" className="text-xl">+</span> Add reading
          </button>
        </div>
      </div>
      {message && <p className="mb-4 text-success" role="status">{message}</p>}
      <div className="grid gap-7 lg:grid-cols-[1.35fr_1fr] xl:gap-10">
        {error ? (
          <div className="card">
            <p role="alert">{error}</p>
            <button className="diary-link" onClick={() => refresh(day)}>Retry</button>
          </div>
        ) : !readings ? <p role="status">Loading readings…</p> : (
          <section aria-labelledby="day-heading">
            <header className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 id="day-heading">{displayDate(day)}</h2>
              <p aria-live="polite" className="text-sm font-medium text-midnight">{readings.length} of 4 recorded</p>
            </header>
            <ul className="card p-0 divide-y divide-divider">
              {Object.entries(slots).map(([slot, label]) => {
                const reading = readings.find(row => row.slot === slot)
                return (
                  <li key={slot} className="grid grid-cols-[auto_1fr] sm:grid-cols-[auto_1fr_auto] items-center gap-x-4 px-4 sm:px-6 py-4 lg:py-5">
                    <SlotIcon slot={slot} />
                    <div>
                      <h3 className="font-semibold">{label}</h3>
                      {reading ? (
                        <p className="text-xl font-medium">{reading.glucose_value} <span className="text-sm text-muted">mg/dL</span></p>
                      ) : <p className="text-sm text-muted">No reading yet</p>}
                    </div>
                    <div className="col-start-2 sm:col-start-3 flex gap-5">
                      {reading ? (
                        <>
                          <button className="diary-link" aria-label={`Edit ${label}`} onClick={() => setAction({ reading })}>Edit</button>
                          <button className="diary-link text-danger" aria-label={`Delete ${label}`} onClick={() => setAction({ reading, remove: true })}>Delete</button>
                        </>
                      ) : (
                        <button className="diary-link" aria-label={`Add reading for ${label}`} onClick={() => setAction({ slot })}>+ Add reading</button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
        <section className="flex flex-col" aria-labelledby="daily-heading">
          <h2 id="daily-heading" className="mb-4">Daily summary</h2>
          <ReportSummary key={revision} date={day} type="daily" />
        </section>
      </div>
      <ReadingHistory key={user.id} revision={historyRevision} />
      {action && <ReadingDialog action={action} day={day} readings={readings} today={currentDay}
        onClose={() => setAction(null)} onSaved={(date, feedback) => {
          setHistoryRevision(value => value + 1)
          refresh(date, feedback)
        }} />}
    </>
  )
}
