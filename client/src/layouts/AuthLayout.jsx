import Wordmark from '../components/Wordmark'

function ReadingLines() {
  return (
    <svg className="reading-lines" viewBox="0 0 640 320" preserveAspectRatio="none"
      aria-hidden="true" fill="none" stroke="currentColor">
      {Array.from({ length: 30 }, (_, i) => (
        <path key={i} strokeOpacity={0.5 - i * 0.012}
          d={`M-10 ${110 + i * 6} C165 ${110 - i * 5} 202 ${302 + i * 4} 382 ${159 + i * 3}
              S550 ${4 + i * 9} 660 ${50 + i * 7}`} />
      ))}
      <path d="M-10 213C148 255 190 52 351 125S515 240 660 107" stroke="var(--color-mist)" />
      {[[97, 204], [252, 113], [453, 175], [576, 175]].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="5" fill="var(--color-mist)" stroke="var(--color-midnight)" strokeWidth="2" />
      ))}
    </svg>
  )
}

export default function AuthLayout({ children }) {
  return (
    <div className="auth">
      <header className="identity">
        <Wordmark />
        <div className="brand-copy">
          <p className="tagline">Your glucose,<br /><em>at a glance.</em></p>
          <p>Keep your readings in one place and see how they change over time.</p>
        </div>
        <ReadingLines />
      </header>
      <main><div className="auth-content">{children}</div></main>
    </div>
  )
}
