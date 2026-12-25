import { api } from './client'

export const reportTypes = {
  daily: 'Daily',
  month_to_date: 'Month-to-date',
  monthly: 'Monthly',
}

export async function getReport(type, date, signal, patientId) {
  const path = type.replaceAll('_', '-')
  const { data } = await api.get(`${patientId ? `/doctor/patients/${patientId}` : ''}/reports/${path}`, {
    authenticated: true,
    params: { date },
    signal,
  })
  return data
}
