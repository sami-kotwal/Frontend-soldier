import { lazy, Suspense } from 'react'
import { LoadingSpinner } from './components/ui'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './context/AuthProvider'
import { DispatchProtectedRoute, ProtectedRoute, RoleProtectedRoute } from './routes/Guards'
import DashboardLayout from './layouts/DashboardLayout'
import Login from './pages/Login'
import Records from './pages/Records'
import Dispatches from './pages/Dispatches'
import './App.css'

const Dashboard = lazy(() => import('./pages/Dashboard'))

export default function App() {
  return <BrowserRouter><AuthProvider>
    <Toaster position="top-right" />
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route index element={<Suspense fallback={<LoadingSpinner />}><Dashboard /></Suspense>} />
          {['generators','expenses','bills','agreements'].map(type => <Route key={type} path={type} element={<Records key={type} type={type} />} />)}
          <Route element={<DispatchProtectedRoute />}><Route path="dispatches" element={<Dispatches />} /></Route>
          <Route element={<RoleProtectedRoute />}><Route path="users" element={<Records type="users" />} /></Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </AuthProvider></BrowserRouter>
}
