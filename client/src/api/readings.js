import { api } from './client'

const auth = { authenticated: true }

export async function getReadings(date, signal) {
  const { data } = await api.get('/readings', { ...auth, params: { date }, signal })
  return data
}

export async function getReadingHistory(page, limit, signal, patientId) {
  const { data } = await api.get(patientId ? `/doctor/patients/${patientId}/readings` : '/readings', { ...auth, params: { page, limit }, signal })
  return data
}

export async function getReading(id) {
  return (await api.get(`/readings/${id}`, auth)).data
}

export async function createReading(reading) {
  return (await api.post('/readings', reading, auth)).data
}

export async function updateReading(id, reading) {
  return (await api.put(`/readings/${id}`, reading, auth)).data
}

export async function deleteReading(id) {
  return (await api.delete(`/readings/${id}`, auth)).data
}

export function readingError(error) {
  if (!error.response) return 'Could not reach Sweety. Check your connection and try again.'
  const { data, status } = error.response
  if (status < 500 && typeof data?.error === 'string') return data.error
  return 'Sweety is temporarily unavailable. Please try again.'
}
