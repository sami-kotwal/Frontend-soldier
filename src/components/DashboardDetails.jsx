import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable, EmptyState, LoadingSpinner, Pagination, SearchBar, StatusBadge } from './ui'
import { useApiData } from '../hooks/useApiData'
import { money } from '../utils/format'

const pageSize = 10
const columns = {
  generators: [
    { label: '#', render: (row, index) => index + 1 },
    { label: 'Generator name', key: 'name' },
    { label: 'Generator KVA', render: row => row.kva + ' KVA' },
    { label: 'Status', render: row => <StatusBadge value={row.status} /> },
  ],
  expenses: [
    { label: '#', render: (row, index) => index + 1 },
    { label: 'Date', key: 'date' },
    { label: 'Generator', render: row => row.generator?.name || 'Unavailable' },
    { label: 'Item / Expense', key: 'item' },
    { label: 'Rate (Rs.)', render: row => money(row.rate) },
  ],
  bills: [
    { label: 'Bill number', key: 'number' },
    { label: 'Date', key: 'date' },
    { label: 'Client name', key: 'client' },
    { label: 'Generator names', render: row => (row.generators || (row.generator ? [{ name: row.generator }] : [])).map(line => line.name).join(', ') },
    { label: 'Total amount', render: row => money(row.total) },
    { label: 'Advance payment', render: row => money(row.advancePayment || 0) },
    { label: 'Balance', render: row => money(row.balance ?? row.total) },
    { label: 'Payment status', render: row => <StatusBadge value={row.status} /> },
    { label: 'Created by', key: 'creatorName' },
  ],
  agreements: [
    { label: 'Agreement number', key: 'number' },
    { label: 'Date', key: 'date' },
    { label: 'Client name', key: 'client' },
    { label: 'Location', key: 'location' },
    { label: 'Generator', key: 'generator' },
    { label: 'Monthly rent', render: row => money(row.monthlyRent) },
    { label: 'Created by', key: 'creatorName' },
  ],
}

function queryString(values) {
  return new URLSearchParams(Object.entries(values).filter(([, value]) => value !== '' && value !== undefined)).toString()
}

export default function DashboardDetails({ selection, close, refreshKey = 0 }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const query = queryString({ ...selection.filters, search, page, limit: pageSize })
  const { data, loading, error } = useApiData('/' + selection.type + '?' + query, revision + refreshKey)

  function reset() {
    setSearch('')
    setPage(1)
    setRevision(value => value + 1)
  }

  return <section className="card dashboard-details" aria-live="polite">
    <div className="dashboard-details-heading">
      <div><h2>{selection.title}</h2><p>{data ? 'Total records: ' + data.count : 'Records for this statistic'}</p></div>
      <div className="dashboard-details-actions">
        <button className="button" onClick={reset}>Reset</button>
        <Link className="button" to={'/' + selection.type}>View all records</Link>
        <button className="button icon" aria-label="Close table" onClick={close}>×</button>
      </div>
    </div>
    <div className="dashboard-details-search">
      <SearchBar placeholder="Search these records" value={search} onChange={value => { setSearch(value); setPage(1) }} />
    </div>
    {loading && <LoadingSpinner />}
    {error && <div className="notice error" role="alert">{error} <button className="button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
    {data && (data.rows.length
      ? <DataTable columns={columns[selection.type]} rows={data.rows} start={(page - 1) * pageSize} />
      : <EmptyState>No Records Found.</EmptyState>)}
    {data && selection.type === 'expenses' && <div className="dashboard-expense-total">Current month total <strong>{money(data.total)}</strong></div>}
    {data && <Pagination page={page} size={pageSize} total={data.count} onChange={setPage} />}
  </section>
}
