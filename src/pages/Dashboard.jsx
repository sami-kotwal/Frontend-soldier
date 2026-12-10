import { useState } from 'react'
import { Activity, Calendar, CircleCheck, Clock3, FileSignature, FileText, Gauge, ReceiptText, Wrench } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { DataTable, LoadingSpinner, StatCard, StatusBadge } from '../components/ui'
import { useAuth } from '../context/auth'
import { useApiData } from '../hooks/useApiData'
import { localDate, money } from '../utils/format'
const statusColors = ['#ff941f', '#20a16a', '#8290a3']

export default function Dashboard() {
  const { user } = useAuth()
  const [revision, setRevision] = useState(0)
  const { data, loading, error } = useApiData('/dashboard', revision)
  const admin = user.role === 'Admin'
  const gen = data?.generators || {}
  const bills = data?.bills || {}
  const cards = [
    ['Total generators', gen.total, Gauge], ['Monthly rental', gen.Monthly, Calendar], ['Daily rental', gen.Daily, Activity],
    ['Under maintenance', gen.Maintenance, Wrench], ['This month’s expenses', money(data?.expenses), ReceiptText],
    ['Total bills', bills.total, FileText], ['Paid bills', bills.Paid, CircleCheck],
    ['Unpaid bills', admin ? bills.Unpaid : (bills.Unpaid || 0) + (bills.Overdue || 0), Clock3],
    ...(admin ? [['Overdue bills', bills.Overdue, Clock3]] : []),
    ['Total agreements', data?.agreements, FileSignature],
  ]
  const distribution = ['Monthly', 'Daily', 'Maintenance'].map((name, index) => ({ name, value: gen[name] || 0, color: statusColors[index] }))
  const activity = [
    ...(data?.recentBills || []).map(row => ({ ...row, type: 'Bill' })),
    ...(data?.recentAgreements || []).map(row => ({ ...row, type: 'Agreement' })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)
  const recentColumns = [{ label: 'Number', key: 'number' }, { label: 'Client', key: 'client' }, { label: 'Date', key: 'date' }]

  return <>
    <header className="page-heading"><div><h1>Dashboard</h1><p>Overview of your generator operations</p></div></header>
    {loading && <LoadingSpinner />}
    {error && <div className="card notice" role="alert">{error} <button className="button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
    {data && <>
      <div className="stats-grid">{cards.map(([label, value, icon]) => <StatCard key={label} label={label} value={value ?? 0} icon={icon} />)}</div>
      <div className="chart-grid">
        <section className="card panel"><h2>Monthly expenses <span>· {data.year}</span></h2><div className="chart">
          <ResponsiveContainer width="100%" height="100%" minWidth={1}>
            <BarChart data={data.monthly} margin={{ top: 9, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#e9ecf1" />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis width={55} axisLine={false} tickLine={false} tick={{ fontSize: 11 }} tickFormatter={number => new Intl.NumberFormat('en', { notation: 'compact' }).format(number)} />
              <Tooltip formatter={value => [money(value), 'Expenses']} />
              <Bar dataKey="total" fill="#ff941f" radius={[4,4,0,0]} maxBarSize={34} />
            </BarChart>
          </ResponsiveContainer>
        </div></section>
        <section className="card panel"><h2>Generator status</h2>
          <div className="donut">
            {gen.total > 0 ? <ResponsiveContainer width="100%" height="100%" minWidth={1}><PieChart><Pie data={distribution} dataKey="value" nameKey="name" innerRadius={48} outerRadius={70} stroke="none">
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
