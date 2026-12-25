import { lazy, Suspense, useEffect, useState } from 'react'
import { getReport } from '../api/reports'
import { displayDate, slots } from '../pages/diary'

const GlucoseTrend = lazy(() => import('./GlucoseTrend'))

function Statistic({ label, value, glucose = true }) {
  return (
    <div className="card flex flex-col justify-center p-4 sm:p-6 xl:p-8">
      <dt className="text-muted text-sm sm:text-base font-medium">{label}</dt>
      <dd className="mt-2 text-2xl sm:text-3xl xl:text-4xl font-semibold text-midnight">
        {value == null ? '—' : glucose ? value.toFixed(1) : value}
        {glucose && value != null && <span className="block sm:inline text-sm font-normal text-muted"> mg/dL</span>}
      </dd>
    </div>
  )
}

function Breakdown({ readings }) {
  return (
    <section className="card mt-section p-4 sm:p-6" aria-labelledby="breakdown-title">
      <h2 id="breakdown-title" className="mb-3">Recorded readings</h2>
      <dl className="divide-y divide-divider md:flex md:divide-y-0 md:divide-x">
        {readings.map(row => (
          <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-4 text-sm sm:text-base md:flex-1 md:flex-col md:items-start md:py-2 md:px-5 first:pl-0">
            <dt className="text-muted">{slots[row.slot]}</dt>
            <dd className="font-semibold">{row.glucose_value.toFixed(1)} mg/dL</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export default function ReportSummary({ type, date, detailed = false, patientId, onDenied }) {
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    getReport(type, date, signal, patientId).then(data => {
      if (!signal.aborted) setReport(data)
    }).catch(reason => {
      if (signal.aborted) return
      const response = reason.response
      if (onDenied && response?.status === 403) return onDenied()
      setError(response?.status === 400 ? response.data.error
        : 'Could not load your summary. Check your connection and try again.')
    })
    return () => controller.abort()
  }, [type, date, attempt, patientId, onDenied])

  if (error) {
    return (
      <div className="card">
        <p role="alert">{error}</p>
        <button className="diary-link" onClick={() => {
          setError('')
          setAttempt(n => n + 1)
        }}>Retry summary</button>
      </div>
    )
  }
  if (!report) return <p role="status">Loading summary…</p>

  const { start_date, end_date, highest, lowest, average, count } = report
  return (
    <div aria-live="polite" className={detailed ? undefined : 'flex-1 flex flex-col'}>
      {detailed && (
        <h2 className="mb-4">
          {displayDate(start_date)}{start_date !== end_date && ` – ${displayDate(end_date)}`}
        </h2>
      )}
      {count === 0 ? (
        <p className="card text-muted">No glucose readings recorded for this period. Your summary will appear once readings are available.</p>
      ) : (
        <>
          <dl className={`grid grid-cols-2 gap-3 sm:gap-5 ${detailed ? 'md:grid-cols-4' : 'flex-1'}`}>
            <Statistic label="Highest" value={highest} />
            <Statistic label="Lowest" value={lowest} />
            <Statistic label="Average" value={average} />
            <Statistic label="Total readings" value={count} glucose={false} />
          </dl>
          {detailed && report.report_type === 'daily' && <Breakdown readings={report.readings} />}
          {detailed && report.trend && (
            <Suspense fallback={<p role="status" className="mt-section">Loading chart…</p>}>
              <GlucoseTrend trend={report.trend} />
            </Suspense>
          )}
        </>
      )}
    </div>
  )
}
