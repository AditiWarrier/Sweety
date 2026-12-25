import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { displayDate } from '../pages/diary'

function DayTooltip({ active, payload }) {
  const day = payload?.[0]?.payload
  if (!active || !day) return null

  return (
    <div className="card p-3 text-sm">
      <p className="font-semibold text-midnight">{displayDate(day.date)}</p>
      <p>{day.average == null ? 'No readings' : `Average ${day.average.toFixed(1)} mg/dL`}</p>
      <p className="text-muted">{day.count} {day.count === 1 ? 'reading' : 'readings'}</p>
    </div>
  )
}

export default function GlucoseTrend({ trend }) {
  const recorded = trend.filter(day => day.count > 0).length
  return (
    <figure className="card mt-section min-w-0 p-4 sm:p-6" aria-labelledby="trend-title">
      <figcaption>
        <h2 id="trend-title">Daily glucose trend</h2>
        <p id="trend-description" className="mt-2 text-sm text-muted">
          Daily averages for {recorded} of {trend.length} {trend.length === 1 ? 'day' : 'days'}.
          {recorded < trend.length && ' Gaps indicate days without readings.'}
        </p>
      </figcaption>
      <p className="mt-6 text-sm font-medium">Average glucose (mg/dL)</p>
      <div className="h-64 sm:h-72 text-xs mt-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={trend} margin={{ top: 10, right: 12 }}
            aria-label="Daily average glucose by calendar date in mg/dL" aria-describedby="trend-description">
            <CartesianGrid vertical={false} stroke="var(--color-divider)" strokeDasharray="4 4" />
            <XAxis dataKey="date" tickFormatter={date => date.slice(-2)} minTickGap={18} padding={{ left: 6, right: 6 }}
              tickLine={false} tickMargin={10} stroke="var(--color-muted)" />
            <YAxis domain={[0, 'auto']} width={38} axisLine={false} tickLine={false} stroke="var(--color-muted)" />
            <Tooltip content={<DayTooltip />} filterNull={false} isAnimationActive={false}
              cursor={{ stroke: '#79B49B', strokeWidth: 2 }} />
            <Line dataKey="average" type="linear" connectNulls={false} isAnimationActive={false}
              stroke="var(--color-ocean)" strokeWidth={2.5} dot={{ r: 3, fill: 'var(--color-cream)' }}
              activeDot={{ r: 5, fill: 'var(--color-midnight)' }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-center text-sm font-medium">Day of month</p>
    </figure>
  )
}
