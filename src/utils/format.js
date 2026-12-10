export const dateNow = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
export const money = amount => 'Rs. ' + new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 }).format(amount || 0)
export const errorMessage = error => typeof error.response?.data?.message === 'string' ? error.response.data.message : 'The request could not be completed. Please try again.'
export const localDate = value => value ? new Intl.DateTimeFormat('en-PK', {
  dateStyle: 'medium', timeZone: 'Asia/Karachi',
}).format(new Date(value)) : '—'
export const months = Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1).padStart(2, '0'),
  label: new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, index))),
}))
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
