import { shiftDay } from '../pages/diary'

export default function DateNavigation({ label, day, currentDay, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center rounded-control bg-cream border border-divider">
        <button className="day-step" aria-label="Previous day" disabled={day === '0001-01-01'}
          onClick={() => onChange(shiftDay(day, -1))}>‹</button>
        <input type="date" aria-label={label} min="0001-01-01" max={currentDay}
          className="bg-transparent text-center font-medium min-w-0" value={day}
          onChange={event => {
            const { value, validity } = event.target
            if (value && validity.valid) onChange(value)
          }} />
        <button className="day-step" aria-label="Next day" disabled={day >= currentDay}
          onClick={() => onChange(shiftDay(day, 1))}>›</button>
      </div>
      <button className="diary-link rounded-control bg-cream px-4 border border-divider disabled:text-muted" disabled={day === currentDay}
        onClick={() => onChange(currentDay)}>Today</button>
    </div>
  )
}
