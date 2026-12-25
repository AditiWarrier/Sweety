import { useLayoutEffect, useRef, useState } from 'react'
import { createReading, deleteReading, readingError, updateReading } from '../api/readings'
import { displayDate, slots, validateReading } from '../pages/diary'
import FormField from './FormField'

export default function ReadingDialog({ action, day, readings, today, onClose, onSaved }) {
  const dialog = useRef(null)
  const { reading, remove } = action
  const [values, setValues] = useState({
    reading_date: day,
    slot: reading?.slot ?? action.slot ?? '',
    glucose_value: reading ? String(reading.glucose_value) : '',
  })
  const [errors, setErrors] = useState({})
  const [pending, setPending] = useState(false)
  const title = remove ? 'Delete reading?' : reading ? 'Edit reading' : 'Add reading'

  useLayoutEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])

  // The displayed day is a snapshot. Warn here, but let the server settle conflicts.
  const occupied = readings.filter(row => row.reading_date === values.reading_date && row.id !== reading?.id)
  const conflict = occupied.length === 4 ? 'You can add only 4 readings per day.'
    : occupied.some(row => row.slot === values.slot) ? 'This time slot already has a reading.' : ''

  function change(event) {
    const { name, value } = event.target
    setValues({ ...values, [name]: value })
    setErrors(previous => ({
      ...previous, [name]: '', form: '', conflict: '',
    }))
  }

  async function submit(event) {
    event.preventDefault()
    if (pending) return
    const validation = remove ? {} : validateReading(values)
    setErrors(validation)
    const first = Object.keys(validation)[0]
    if (first) {
      event.currentTarget.elements.namedItem(first).focus()
      return
    }
    setPending(true)
    try {
      if (remove) {
        await deleteReading(reading.id)
        onSaved(day, 'Reading deleted.')
      } else {
        const payload = { ...values, glucose_value: Number(values.glucose_value) }
        const saved = reading ? await updateReading(reading.id, payload) : await createReading(payload)
        onSaved(saved.reading_date, reading ? 'Reading updated.' : 'Reading added.')
      }
    } catch (error) {
      const field = error.response?.status === 409 ? 'conflict' : 'form'
      setErrors({ [field]: readingError(error) })
      setPending(false)
    }
  }

  const slotError = errors.slot || errors.conflict || conflict
  return (
    <dialog ref={dialog} aria-labelledby="dialog-title" aria-describedby={remove ? 'delete-info' : undefined}
      className="card m-auto w-[min(26rem,92vw)] text-ink backdrop:bg-midnight/40"
      onCancel={event => {
        event.preventDefault()
        if (!pending) onClose()
      }}>
      <h2 id="dialog-title">{title}</h2>
      <form onSubmit={submit} noValidate aria-busy={pending} className="mt-5 grid gap-field">
        {remove ? (
          <p id="delete-info">
            Delete the {slots[reading.slot]} reading of <strong>{reading.glucose_value} mg/dL</strong> for {displayDate(day)}?
            This cannot be undone.
          </p>
        ) : (
          <fieldset disabled={pending} className="grid min-w-0 gap-field">
            <FormField label="Reading date" type="date" name="reading_date" max={today}
              value={values.reading_date} onChange={change} error={errors.reading_date} />
            <div>
              <label htmlFor="slot" className="field-label">Time slot</label>
              <select className="control" id="slot" name="slot" required value={values.slot}
                onChange={change} aria-invalid={Boolean(slotError)} aria-describedby={slotError ? 'slot-note' : undefined}>
                <option value="">Select a time slot</option>
                {Object.entries(slots).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              {slotError && <p className="error" id="slot-note" role="alert">{slotError}</p>}
            </div>
            <FormField label="Glucose value (mg/dL)" name="glucose_value" inputMode="numeric"
              placeholder="40–600" value={values.glucose_value} onChange={change} error={errors.glucose_value} />
          </fieldset>
        )}
        {errors.form && <p role="alert" className="error">{errors.form}</p>}
        <div className="flex flex-wrap justify-end items-center gap-4">
          <button type="button" className="p-2 font-medium" disabled={pending} onClick={onClose}>Cancel</button>
          <button type="submit" className={remove ? 'primary bg-danger' : 'primary'} disabled={pending}>
            {remove ? (pending ? 'Deleting…' : 'Delete') : (pending ? 'Saving…' : 'Save')}
          </button>
        </div>
      </form>
    </dialog>
  )
}
