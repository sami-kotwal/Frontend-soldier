import { useEffect, useState } from 'react'
import { Activity, Calendar, CircleCheck, Clock3, FileSignature, FileText, Gauge, ReceiptText, Wrench } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link, useNavigate } from 'react-router-dom'
import { DataTable, LoadingSpinner, StatCard, StatusBadge } from '../components/ui'
import DashboardDetails from '../components/DashboardDetails'
import { useAuth } from '../context/auth'
import { useApiData } from '../hooks/useApiData'
import { dateNow, localDate, money } from '../utils/format'
const statusColors = ['#ff941f', '#20a16a', '#8290a3']
const addDays = (date, days) => {
  const value = new Date(date + 'T00:00:00Z')
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [revision, setRevision] = useState(0)
  const [selection, setSelection] = useState(null)
  const { data, loading, error } = useApiData('/dashboard', revision)
  const admin = user.role === 'Admin'
  const subAdmin = user.role === 'Sub Admin'
  const canInspect = admin || subAdmin
  const gen = data?.generators || {}
  const bills = data?.bills || {}
  const dispatches = data?.dispatches || {}
  const reducedMotion = typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const cards = [
    { label: 'Total generators', value: gen.total, icon: Gauge, selection: { key: 'generators-all', title: 'Total generators', type: 'generators', filters: {} } },
    { label: 'Monthly rental', value: gen.Monthly, icon: Calendar, selection: { key: 'generators-monthly', title: 'Monthly rental generators', type: 'generators', filters: { status: 'Monthly' } } },
    { label: 'Daily rental', value: gen.Daily, icon: Activity, selection: { key: 'generators-daily', title: 'Daily rental generators', type: 'generators', filters: { status: 'Daily' } } },
    { label: 'Under maintenance', value: gen.Maintenance, icon: Wrench, selection: { key: 'generators-maintenance', title: 'Generators under maintenance', type: 'generators', filters: { status: 'Maintenance' } } },
    { label: 'This month’s expenses', value: money(data?.expenses), icon: ReceiptText,
      selection: { key: 'expenses-current', title: 'This month’s expenses', type: 'expenses', filters: { year: data?.year, month: data?.month } } },
    { label: 'Total bills', value: bills.total, icon: FileText, selection: { key: 'bills-all', title: 'Total bills', type: 'bills', filters: {} } },
    { label: 'Paid bills', value: bills.Paid, icon: CircleCheck, selection: { key: 'bills-paid', title: 'Paid bills', type: 'bills', filters: { status: 'Paid' } } },
    { label: 'Unpaid bills', value: canInspect ? bills.Unpaid : (bills.Unpaid || 0) + (bills.Overdue || 0), icon: Clock3,
      selection: { key: 'bills-unpaid', title: 'Unpaid bills', type: 'bills', filters: { status: 'Unpaid' } } },
    ...(canInspect ? [{ label: 'Overdue bills', value: bills.Overdue, icon: Clock3,
      selection: { key: 'bills-overdue', title: 'Overdue bills', type: 'bills', filters: { status: 'Overdue' } } }] : []),
    { label: 'Total agreements', value: data?.agreements, icon: FileSignature, selection: { key: 'agreements-all', title: 'Total agreements', type: 'agreements', filters: {} } },
    ...(canInspect ? [
      { label: "Today's Dispatch", value: dispatches.today, icon: Calendar, dispatchPath: '/dispatches?date=' + dateNow() },
      { label: "Tomorrow's Dispatch", value: dispatches.tomorrow, icon: Calendar, dispatchPath: '/dispatches?date=' + addDays(dateNow(), 1) },
    ] : []),
  ]
  const distribution = ['Monthly', 'Daily', 'Maintenance'].map((name, index) => ({ name, value: gen[name] || 0, color: statusColors[index] }))
  const activity = [
    ...(data?.recentBills || []).map(row => ({ ...row, type: 'Bill' })),
    ...(data?.recentAgreements || []).map(row => ({ ...row, type: 'Agreement' })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)
  const recentColumns = [{ label: 'Number', key: 'number' }, { label: 'Client', key: 'client' }, { label: 'Date', key: 'date' }]
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') setRevision(value => value + 1)
    }
    const timer = setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])

  return <>
    <header className="page-heading"><div><h1>Dashboard</h1><p>Overview of your generator operations</p></div></header>
    {loading && <LoadingSpinner />}
    {error && <div className="card notice" role="alert">{error} <button className="button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
    {data && <>
      <div className="stats-grid">{cards.map(card => <StatCard key={card.label} label={card.label} value={card.value ?? 0} icon={card.icon}
        onClick={card.dispatchPath ? () => navigate(card.dispatchPath) : canInspect ? () => setSelection(card.selection) : undefined}
        active={!card.dispatchPath && selection?.key === card.selection?.key} />)}</div>
      {canInspect && selection && <DashboardDetails key={selection.key} selection={selection} close={() => setSelection(null)} refreshKey={revision} />}
      <div className="chart-grid">
        <section className="card panel"><h2>Monthly expenses <span>· {data.year}</span></h2><div className="chart">
          <ResponsiveContainer width="100%" height="100%" minWidth={1}>
            <BarChart data={data.monthly} margin={{ top: 9, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#e9ecf1" />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis width={55} axisLine={false} tickLine={false} tick={{ fontSize: 11 }} tickFormatter={number => new Intl.NumberFormat('en', { notation: 'compact' }).format(number)} />
              <Tooltip formatter={value => [money(value), 'Expenses']} />
              <Bar dataKey="total" fill="#ff941f" radius={[4,4,0,0]} maxBarSize={34}
                isAnimationActive={!reducedMotion} animationDuration={220} />
            </BarChart>
          </ResponsiveContainer>
        </div></section>
        <section className="card panel"><h2>Generator status</h2>
          <div className="donut">
            {gen.total > 0 ? <ResponsiveContainer width="100%" height="100%" minWidth={1}><PieChart><Pie data={distribution} dataKey="value" nameKey="name" innerRadius={48} outerRadius={70} stroke="none"
              isAnimationActive={!reducedMotion} animationDuration={220}>
              {distribution.map(item => <Cell key={item.name} fill={item.color} />)}
            </Pie><Tooltip /></PieChart></ResponsiveContainer> : <div className="empty small-empty">No generators recorded</div>}
          </div>
          <div className="legend">{distribution.map(item => <span key={item.name}><i style={{ background: item.color }} />{item.name} <strong>{item.value}</strong></span>)}</div>
        </section>
      </div>
      <div className="recent-grid">
        <section className="card panel"><div className="panel-heading"><h2>Recent bills</h2><Link to="/bills">View bills</Link></div>
          <DataTable rows={data.recentBills.slice(0, 4)} columns={[...recentColumns, { label: 'Status', render: row => <StatusBadge value={row.status} /> }]} />
        </section>
        <section className="card panel"><div className="panel-heading"><h2>Recent agreements</h2><Link to="/agreements">View agreements</Link></div>
          <DataTable rows={data.recentAgreements.slice(0, 4)} columns={recentColumns} />
        </section>
      </div>
      <section className="card panel"><h2>Recent activity</h2><DataTable rows={activity} columns={[
        { label: 'Created', render: row => localDate(row.createdAt) }, { label: 'Type', key: 'type' },
        { label: 'Record', key: 'number' }, { label: 'Client', key: 'client' }, ...(admin ? [{ label: 'Created by', key: 'creatorName' }] : []),
      ]} /></section>
    </>}
  </>
}
