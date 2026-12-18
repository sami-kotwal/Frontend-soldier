import { useState } from 'react'
import { ArrowRight, LoaderCircle, LockKeyhole } from 'lucide-react'
import { Navigate, useLocation } from 'react-router-dom'
import { FormInput, LoadingSpinner } from '../components/ui'
import { useAuth } from '../context/auth'
import { errorMessage } from '../utils/format'
import logo from '../assets/soldier.webp'

export default function Login() {
  const { user, login, loading } = useAuth()
  const location = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (loading) return <LoadingSpinner />
  if (user) return <Navigate replace to={location.state?.from || '/'} />
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try { await login(Object.fromEntries(new FormData(event.currentTarget))) }
    catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }
  return <main className="login">
    <section className="login-brand"><div className="login-logo"><img src={logo} alt="Soldier Generator Services" /></div></section>
    <section className="login-panel"><form className="login-form" onSubmit={submit}>
      <div className="stat-icon"><LockKeyhole size={21} /></div>
      <h1>Sign in</h1><p>Access your Soldier Generator Services workspace.</p>
      <FormInput label="Email address" name="email" type="email" autoComplete="username" required />
      <FormInput label="Password" name="password" type="password" autoComplete="current-password" required />
      {error && <p role="alert" className="error">{error}</p>}
      <button className="button primary" disabled={busy} aria-busy={busy}>
        {busy ? <>Signing in… <LoaderCircle className="login-loading" size={17} /></> : <>Sign in <ArrowRight size={17} /></>}
      </button>
    </form></section>
  </main>
}
