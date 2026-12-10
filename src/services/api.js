import axios from 'axios'

const apiBaseUrl = import.meta.env.VITE_API_URL || (
  import.meta.env.PROD
    ? 'https://soldier-backend.vercel.app/api'
    : 'http://localhost:5000/api'
)

const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use(config => {
  const token = sessionStorage.getItem('soldier-token')
  if (token) config.headers.Authorization = 'Bearer ' + token
  return config
})
api.interceptors.response.use(response => response, async error => {
  const body = error.response?.data
  if (body instanceof Blob && body.type.includes('json')) {
    try { error.response.data = JSON.parse(await body.text()) } catch { /* Use the fallback message. */ }
  }
  const code = error.response?.status
  const token = sessionStorage.getItem('soldier-token')
  if (token && error.config?.headers.get('Authorization') === 'Bearer ' + token &&
    (code === 401 || (code === 403 && error.response?.data?.code === 'ACCOUNT_DISABLED'))) {
    sessionStorage.removeItem('soldier-token')
    window.dispatchEvent(new Event('soldier-session-ended'))
  }
  return Promise.reject(error)
})
export default api
