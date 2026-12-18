import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/auth'
import { LoadingSpinner } from '../components/ui'

export function ProtectedRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingSpinner />
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location.pathname }} />
}
export function RoleProtectedRoute() {
  const { user } = useAuth()
  return user?.role === 'Admin' ? <Outlet /> : <Navigate to="/" replace />
}
export function DispatchProtectedRoute() {
  const { user } = useAuth()
  return ['Admin', 'Sub Admin'].includes(user?.role) ? <Outlet /> : <Navigate to="/" replace />
}
