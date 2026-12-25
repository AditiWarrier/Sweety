import { useEffect, useRef, useState } from 'react'
import { getReadingHistory, readingError } from '../api/readings'
import { displayDate, slots } from '../pages/diary'

export default function ReadingHistory({ revision = 0, patientId, onDenied }) {
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState(null)
  const section = useRef(null)
  const card = useRef(null)
  const [reserved, setReserved] = useState(null)
  const requestKey = `${page}:${limit}:${revision}:${retry}`
  const current = result?.key === requestKey ? result : null
  const pagination = current?.pagination

  function changePage(nextPage, nextLimit = limit) {
    // Keep the card's footprint while loading. A shorter page only needs
    // enough space below the card to keep the viewport from being clamped.
    const { height, top } = section.current.getBoundingClientRect()
    setReserved({ height: card.current.offsetHeight, visible: Math.max(0, Math.min(height, window.innerHeight - top)) })
    setPage(nextPage)
    setLimit(nextLimit)
  }

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    getReadingHistory(page, limit, signal, patientId).then(data => {
      if (signal.aborted) return
      const lastPage = Math.max(1, data.pagination.totalPages)
      if (page > lastPage) setPage(lastPage)
      else setResult({ key: requestKey, ...data })
    }).catch(error => {
      if (signal.aborted) return
      if (onDenied && error.response?.status === 403) return onDenied()
      setResult({ key: requestKey, error: readingError(error) })
    })
    return () => controller.abort()
  }, [page, limit, requestKey, patientId, onDenied])

  return (
    <section ref={section} aria-labelledby="history-title" className="mt-section" style={{ minHeight: reserved?.visible }}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 id="history-title">Reading history</h2>
        <label className="flex items-center gap-3 text-sm font-medium">
          Rows per page
          <select className="control w-auto h-11" value={limit}
            onChange={event => changePage(1, Number(event.target.value))}>
            {[10, 20, 50].map(size => <option key={size}>{size}</option>)}
          </select>
        </label>
      </div>
      <div ref={card} className="card px-4 py-2 sm:px-6" style={{ minHeight: !current ? reserved?.height : undefined }}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 py-2 text-sm">
          <p role="status">
            {!current ? 'Loading history…' : pagination &&
              `${pagination.total} ${pagination.total === 1 ? 'reading' : 'readings'} in total`}
          </p>
          <div className="flex items-center gap-3 sm:gap-6">
            <button className="diary-link aria-disabled:opacity-50 aria-disabled:cursor-default aria-disabled:no-underline"
              aria-disabled={!pagination?.hasPreviousPage} onClick={() => pagination?.hasPreviousPage && changePage(page - 1)}>Previous</button>
            <span aria-live="polite">
              {pagination?.totalPages > 0 && `Page ${page} of ${pagination.totalPages}`}
            </span>
            <button className="diary-link aria-disabled:opacity-50 aria-disabled:cursor-default aria-disabled:no-underline"
              aria-disabled={!pagination?.hasNextPage} onClick={() => pagination?.hasNextPage && changePage(page + 1)}>Next</button>
          </div>
        </div>
        {current?.error && (
          <div>
            <p role="alert">{current.error}</p>
            <button className="diary-link" onClick={() => setRetry(n => n + 1)}>Retry history</button>
          </div>
        )}
        {pagination && (pagination.total === 0 ? (
          <p className="text-muted pb-4">Your reading history will appear here after your first reading.</p>
        ) : (
          <table aria-labelledby="history-title" className="w-full text-left text-sm sm:text-base">
            <thead className="text-muted text-sm border-y border-divider">
              <tr>
                <th scope="col" className="py-3">Date<span className="sm:hidden"> and slot</span></th>
                <th scope="col" className="hidden sm:table-cell">Time slot</th>
                <th scope="col" className="text-right">Glucose (mg/dL)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-divider">
              {current.readings.map(row => (
                <tr key={row.id}>
                  <td className="py-3">
                    <time dateTime={row.reading_date}>{displayDate(row.reading_date)}</time>
                    <span className="block sm:hidden text-muted">{slots[row.slot]}</span>
                  </td>
                  <td className="hidden sm:table-cell">{slots[row.slot]}</td>
                  <td className="text-right font-semibold text-midnight">{row.glucose_value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </section>
  )
}
