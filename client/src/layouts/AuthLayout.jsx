import '../assets/glucose-diary.css'
import Wordmark from '../components/Wordmark'

export default function AuthLayout({ children }) {
  return (
    <div className="auth">
      <header className="identity">
        <Wordmark />
        <div className="brand-copy">
          <p className="tagline">Your glucose,<br /><em>at a glance.</em></p>
          <p>Every reading tells a story. Understand your patterns and stay connected with your care team.</p>
        </div>
        <div className="auth-photo" aria-hidden="true" />
      </header>
      <main><div className="auth-content">{children}</div></main>
    </div>
  )
}
