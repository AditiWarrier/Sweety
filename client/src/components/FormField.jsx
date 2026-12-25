import { useState } from 'react'

export default function FormField({ label, name, type = 'text', error, hint, ...props }) {
  const [visible, setVisible] = useState(false)
  const password = type === 'password'
  return (
    <div>
      <label className="field-label" htmlFor={name}>{label}</label>
      <div className="relative">
        <input
          {...props}
          required
          name={name}
          id={name}
          type={visible ? 'text' : type}
          className={password ? 'control has-toggle' : 'control'}
          aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? name + '-note' : undefined}
        />
        {password && (
          <button type="button" className="toggle"
            aria-label={`${visible ? 'Hide' : 'Show'} ${name === 'confirm' ? 'confirmed password' : 'password'}`}
            onClick={() => setVisible(!visible)}>
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              <path d="M2 12Q12-3 22 12Q12 27 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {visible && <path d="M3 3L21 21" />}
            </svg>
          </button>
        )}
      </div>
      {(error || hint) && <p id={name + '-note'} className={error ? 'error' : 'hint'}>{error || hint}</p>}
    </div>
  )
}
