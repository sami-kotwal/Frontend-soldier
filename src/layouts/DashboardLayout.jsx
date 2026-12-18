import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { CalendarClock, ChevronDown, FileSignature, FileText, Gauge, LayoutDashboard, LogOut, Menu, ReceiptText, Users } from 'lucide-react'
import { useAuth } from '../context/auth'
import { localDate } from '../utils/format'
import logo from '../assets/soldier.webp'
const links = [
  ['/', 'Dashboard', LayoutDashboard], ['/generators', 'Generators', Gauge],
  ['/expenses', 'Daily Expenses', ReceiptText], ['/bills', 'Bills', FileText],
  ['/agreements', 'Agreement', FileSignature], ['/users', 'User Management', Users],
]

function Sidebar({ user, logout, close }) {
  return <aside id="sidebar" className="sidebar">
    <NavLink className="brand" to="/" aria-label="Soldier Generator Services home" onClick={close}><img src={logo} alt="Soldier Generator Services" /></NavLink>
    <nav aria-label="Main navigation">{[
      ...links.slice(0, 2),
      ...(['Admin', 'Sub Admin'].includes(user.role) ? [['/dispatches', 'Daily Dispatch', CalendarClock]] : []),
      ...links.slice(2)
    ].filter(([path]) => path !== '/users' || user.role === 'Admin').map(([path, label, Icon]) =>
      <NavLink key={path} end={path === '/'} to={path} title={label} onClick={close}><Icon size={19} /><span>{label}</span></NavLink>
    )}</nav>
    <button className="logout" title="Logout" onClick={logout}><LogOut size={19} /><span>Logout</span></button>
  </aside>
}
function Header({ user, toggle, logout, expanded }) {
  const [date] = useState(() => localDate(Date.now()))
  return <header className="topbar">
    <button className="button icon" aria-label="Toggle navigation" aria-controls="sidebar" aria-expanded={expanded} onClick={toggle}><Menu size={20} /></button>
    <span className="top-date">{date}</span>
    <details className="profile"><summary><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><span><strong>{user.name}</strong><small>{user.role}</small></span><ChevronDown size={16} /></summary>
      <div className="profile-menu"><small>{user.email}</small><button className="button" onClick={logout}><LogOut size={16} /> Logout</button></div>
    </details>
  </header>
}
export default function DashboardLayout() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [mobile, setMobile] = useState(false)
  const narrow = window.matchMedia('(max-width: 760px)').matches
  function toggle() {
    if (window.matchMedia('(max-width: 760px)').matches) setMobile(value => !value)
    else setCollapsed(value => !value)
  }
  return <div className={'layout' + (collapsed ? ' collapsed' : '') + (mobile ? ' mobile-open' : '')}>
    <Sidebar user={user} logout={logout} close={() => setMobile(false)} />
    {mobile && <button type="button" className="nav-overlay" aria-label="Close navigation" onClick={() => setMobile(false)} />}
    <div className="workspace">
      <Header user={user} toggle={toggle} expanded={narrow ? mobile : !collapsed} logout={logout} />
      <main className="workspace-content"><div key={location.pathname} className="page-transition"><Outlet /></div></main>
    </div>
  </div>
}
