import { useEffect, useState } from 'react'
import { reportTypes } from '../api/reports'
import DateNavigation from '../components/DateNavigation'
import ReportSummary from '../components/ReportSummary'
import { useAuth } from '../context/AuthContext'
import useToday from '../hooks/useToday'
import { doctorReportKey, reportKey, restoreSelection } from './diary'

export default function Reports({ patientId, onDenied }) {
  const { user } = useAuth()
  const currentDay = useToday()
  const storageKey = patientId ? doctorReportKey : reportKey
  const [{ date, type }, setSelection] = useState(() => {
    const saved = restoreSelection(storageKey, user.id, currentDay)
    if (patientId && saved.patientId !== patientId) return { date: currentDay, type: 'daily' }
    const valid = typeof saved.type === 'string' && Object.hasOwn(reportTypes, saved.type)
    return { date: saved.date, type: valid ? saved.type : 'daily' }
  })

  useEffect(() => {
    sessionStorage.setItem(storageKey, JSON.stringify({ userId: user.id, patientId, date, type }))
  }, [storageKey, user.id, date, type, patientId])

  return (
    <>
      <div className="page-heading">
        {patientId ? <h2>Reports</h2> : <h1>Reports</h1>}
        <DateNavigation label="Report date" day={date} currentDay={currentDay}
          onChange={day => setSelection({ date: day, type })} />
      </div>
      <fieldset className="flex flex-wrap gap-1 bg-mist p-1 rounded-control w-fit text-sm font-semibold">
        <legend className="sr-only">Report type</legend>
        {Object.entries(reportTypes).map(([key, label]) => (
          <label key={key} className="cursor-pointer">
            <input className="peer sr-only" type="radio" name="report-type" value={key}
              checked={type === key} onChange={() => setSelection({ date, type: key })} />
            <span className="block py-3 px-2 sm:px-5 rounded-lg text-ocean peer-checked:bg-ocean peer-checked:text-cream peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
              {label}
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-ink mt-3 mb-7">
        {type === 'monthly' ? 'Monthly covers the entire calendar month before the selected date.'
          : type === 'month_to_date' ? 'From the first day of the month through the selected date.'
            : 'Readings for the selected day.'}
      </p>
      <ReportSummary key={type + date} type={type} date={date} patientId={patientId} onDenied={onDenied} detailed />
    </>
  )
}
