import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import api from '../services/api'
import { AuthContext } from './auth'
import { errorMessage } from '../utils/format'

export function AuthProvider({ children }) {
  const [loading, setLoading] = useState(() => Boolean(sessionStorage.getItem('soldier-token')))
  const [user, setUser] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const expired = () => { setUser(null); toast.error('Your session has ended. Please sign in again.', { id: 'session' }) }
    window.addEventListener('soldier-session-ended', expired)
    if (sessionStorage.getItem('soldier-token')) {
      api.get('/auth/me', { signal: controller.signal }).then(({ data }) => setUser(data))
        .catch(error => { if (!controller.signal.aborted && error.response?.status !== 401) toast.error(errorMessage(error)) })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }
    return () => { controller.abort(); window.removeEventListener('soldier-session-ended', expired) }
  }, [])
  useEffect(() => {
    if (!user) return
    const token = sessionStorage.getItem('soldier-token')
    if (!token) return
    let expires
    try {
      const payload = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')
      expires = JSON.parse(atob(payload)).exp * 1000
    } catch { return }
    if (!Number.isFinite(expires)) return
    const timer = setTimeout(() => {
      if (sessionStorage.getItem('soldier-token') !== token) return
      sessionStorage.removeItem('soldier-token')
      window.dispatchEvent(new Event('soldier-session-ended'))
    }, Math.max(0, expires - Date.now()))
    return () => clearTimeout(timer)
  }, [user])
  async function login(credentials) {
    const { data } = await api.post('/auth/login', credentials)
    sessionStorage.setItem('soldier-token', data.token)
    setUser(data.user)
  }
  async function logout() {
    try {
      await api.post('/auth/logout')
      sessionStorage.removeItem('soldier-token')
      setUser(null)
    } catch (error) {
      if (sessionStorage.getItem('soldier-token')) toast.error(errorMessage(error))
    }
  }
  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>
}
