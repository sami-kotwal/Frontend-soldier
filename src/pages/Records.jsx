import { useEffect, useRef, useState } from 'react'
import { Download, Eye, FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { ConfirmDialog, DataTable, FilterBar, LoadingSpinner, Modal, Pagination, SearchBar, SelectDropdown, StatusBadge } from '../components/ui'
import { PasswordDialog, PDFPreview, RecordForm } from '../components/DocumentDialogs'
import { useAuth } from '../context/auth'
import { useApiData } from '../hooks/useApiData'
import api from '../services/api'
import { definitions, generatorStatuses, kva, payments } from '../utils/definitions'
import { dateNow, downloadBlob, errorMessage, localDate, money, months } from '../utils/format'

const pageSize = 15
const yearOptions = () => {
  const year = Number(dateNow().slice(0, 4))
  return Array.from({ length: year + 2 - 1990 }, (_, index) => year + 1 - index)
}
function initialFilters(type) {
  const [year, month] = dateNow().split('-')
  return type === 'expenses' ? { year, month } : {}
}
function queryString(params) {
  return new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value !== undefined)).toString()
}
const statusColumn = { label: 'Status', render: row => <StatusBadge value={row.status} /> }
const dateColumn = { label: 'Date', key: 'date' }
const columnsByType = {
  generators: [{ label: 'Generator name', key: 'name' }, { label: 'KVA', render: row => row.kva + ' KVA' }, statusColumn],
  expenses: [dateColumn, { label: 'Generator', render: row => row.generator?.name || 'Unavailable' }, { label: 'Item / Expense', key: 'item' }, { label: 'Rate (Rs.)', render: row => money(row.rate) }],
  bills: [{ label: 'Bill number', key: 'number' }, dateColumn, { label: 'Client', key: 'client' },
    { label: 'Generators', render: row => (row.generators || (row.generator ? [{ name: row.generator }] : [])).map(line => line.name).join(', ') },
    { label: 'Rental (Rs.)', render: row => money(row.totalRental ?? row.base) },
    { label: 'Total (Rs.)', render: row => money(row.total) }, statusColumn],
  agreements: [{ label: 'Agreement number', key: 'number' }, dateColumn, { label: 'Client', key: 'client' }, { label: 'Location', key: 'location' }, { label: 'Usage', key: 'usage' }, { label: 'Monthly rent', render: row => money(row.monthlyRent) }],
  users: [{ label: 'Name', key: 'name' }, { label: 'Email', key: 'email' }, { label: 'Role', render: row => <StatusBadge value={row.role} /> },
    { label: 'Account status', render: row => <StatusBadge value={row.active ? 'Active' : 'Inactive'} /> },
    { label: 'Created', render: row => localDate(row.createdAt) }, { label: 'Last login', render: row => localDate(row.lastLogin) }],
}

export default function Records({ type }) {
  const { user } = useAuth()
  const config = definitions[type]
  const admin = user.role === 'Admin'
  const subAdmin = user.role === 'Sub Admin'
  const [filters, setFilters] = useState(() => initialFilters(type))
  const [followCurrent, setFollowCurrent] = useState(true)
  const [period, setPeriod] = useState(() => initialFilters(type))
  const effectiveFilters = type === 'expenses' && followCurrent ? { ...filters, ...period } : filters
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState('')
  const [modalClosing, setModalClosing] = useState(false)
  const closeTimer = useRef(null)
  const base = '/' + type
  const search = queryString(effectiveFilters)
  const list = useApiData(base + '?' + queryString({ ...effectiveFilters, page, limit: pageSize }), revision)
  const generatorList = useApiData(type === 'expenses' ? '/generators/options' : null)
  const userOptions = useApiData(admin && config.pdf ? '/users/options' : null)
  const generators = generatorList.data?.rows || []
  const filterGenerators = [...generators, ...(generatorList.data?.archived || [])]
  const owners = userOptions.data?.rows || []
  function close(afterClose) {
    if (closeTimer.current) return
    setModalClosing(true)
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null
      setModalClosing(false)
      setDialog(null)
      setFault('')
      afterClose?.()
    }, 180)
  }
  function closePreview() {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = null
    setModalClosing(false)
    setDialog(null)
    setFault('')
  }
  useEffect(() => () => clearTimeout(closeTimer.current), [])
  useEffect(() => {
    if (type !== 'expenses' || !followCurrent) return
    const timer = setInterval(() => {
      const current = initialFilters(type)
      if (current.year !== period.year || current.month !== period.month) {
        setPeriod(current)
        setPage(1)
      }
    }, 15000)
    return () => clearInterval(timer)
  }, [type, followCurrent, period])
  function change(key, value) {
    if (key === 'month' || key === 'year') setFollowCurrent(false)
    setFilters({ ...effectiveFilters, [key]: value })
    setPage(1)
  }
  function resetFilters() {
    setFilters(initialFilters(type))
    setPeriod(initialFilters(type))
    setFollowCurrent(true)
    setPage(1)
  }
  function saved(row, message = 'Saved successfully.') {
    setRevision(value => value + 1)
    toast.success(message)
    close(row ? () => setDialog({ kind: 'pdf', row }) : undefined)
  }
  async function confirm() {
    setBusy(true)
    setFault('')
    try {
      const { row, kind } = dialog
      if (kind === 'toggle') {
        await api.patch(base + '/' + row._id, { name: row.name, email: row.email, active: !row.active })
      } else {
        await api.delete(base + '/' + row._id)
        if (page > 1 && list.data?.rows.length === 1) setPage(page - 1)
      }
      saved(null, kind === 'toggle' ? 'Account status updated.' : type === 'generators' ? 'Generator archived.' : 'Record deleted.')
    } catch (failure) { setFault(errorMessage(failure)) }
    finally { setBusy(false) }
  }
  async function csv() {
    setBusy(true)
    try {
      const { data, headers } = await api.get(base + '/export.csv?' + search, { responseType: 'blob' })
      const filename = headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1]
      downloadBlob(data, filename || 'expense-report.csv')
    } catch (failure) { toast.error(errorMessage(failure)) }
    finally { setBusy(false) }
  }
  const columns = [{ label: '#', render: (row, index) => index + 1 }, ...columnsByType[type]]
  if (admin && config.pdf) columns.push(
    { label: 'Created by', key: 'creatorName' },
    { label: 'Created', render: row => localDate(row.createdAt) },
    { label: 'Last updated by', key: 'updatedByName' },
    { label: 'Updated', render: row => localDate(row.updatedAt) },
  )
  if (admin || config.pdf) columns.push({ label: 'Action', render: row => <div className="row-actions">
    {config.pdf && <button className="button icon" title="View PDF" aria-label={'View ' + row.number} onClick={() => setDialog({ kind: 'pdf', row })}><Eye size={16} /></button>}
    {admin && type === 'users' && row.role !== 'Admin' && <>
      <button className="button icon" title="Edit" aria-label={'Edit ' + row.name} onClick={() => setDialog({ kind: 'form', row })}><Pencil size={15} /></button>
      <button className="button compact" onClick={() => setDialog({ kind: 'reset', row })}>Reset password</button>
      <button className="button compact" onClick={() => setDialog({ kind: 'toggle', row })}>{row.active ? 'Deactivate' : 'Activate'}</button>
    </>}
    {(admin && type !== 'users' || subAdmin && config.pdf) && <>
      <button className="button icon" title="Edit" aria-label={'Edit ' + (row.name || row.number || row.item)} onClick={() => setDialog({ kind: 'form', row })}><Pencil size={15} /></button>
      <button className="button icon delete" title={type === 'generators' ? 'Archive' : 'Delete'}
        aria-label={(type === 'generators' ? 'Archive ' : 'Delete ') + (row.name || row.number || row.item)} onClick={() => setDialog({ kind: 'remove', row })}><Trash2 size={15} /></button>
    </>}
  </div> })
  const confirmTitle = dialog?.kind === 'toggle' ? (dialog.row.active ? 'Deactivate account' : 'Activate account') : type === 'generators' ? 'Archive generator' : 'Delete ' + config.singular
  return <>
    <header className="page-heading"><div><h1>{config.title}</h1><p>{config.description}</p></div>
      {(admin || config.pdf) && <button className="button primary" onClick={() => setDialog({ kind: 'form' })}><Plus size={18} />{config.button}</button>}
    </header>
    <section className="card records">
      <FilterBar>
        <SearchBar placeholder={config.search} value={effectiveFilters.search || ''} onChange={value => change('search', value)} />
        {type === 'generators' && <SelectDropdown label="KVA" options={kva} placeholder="All capacities" value={effectiveFilters.kva || ''} onChange={event => change('kva', event.target.value)} />}
        {(type === 'generators' || type === 'bills') && <SelectDropdown label="Status" options={type === 'bills' ? payments : generatorStatuses}
          placeholder="All statuses" value={effectiveFilters.status || ''} onChange={event => change('status', event.target.value)} />}
        {type === 'expenses' && <SelectDropdown label="Generator" options={filterGenerators.map(row => ({ value: row._id, label: row.name + (row.archived ? ' (Archived)' : '') }))}
          placeholder={generatorList.loading ? 'Loading…' : 'All generators'} value={effectiveFilters.generator || ''} onChange={event => change('generator', event.target.value)} />}
        {config.dated && <>
          <SelectDropdown label="Month" options={months} placeholder="All months" value={effectiveFilters.month || ''} onChange={event => change('month', event.target.value)} />
          <SelectDropdown label="Year" options={yearOptions()} placeholder={type === 'expenses' ? undefined : 'All years'} value={effectiveFilters.year || ''} onChange={event => change('year', event.target.value)} />
        </>}
        {type === 'users' && <SelectDropdown label="Account status" placeholder="All accounts" options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]}
          value={effectiveFilters.active || ''} onChange={event => change('active', event.target.value)} />}
        {admin && config.pdf && <SelectDropdown label="Created by" placeholder="All users"
          options={owners.map(row => ({ value: row._id, label: row.name + ' (' + row.role + ')' }))}
          value={effectiveFilters.createdBy || ''} onChange={event => change('createdBy', event.target.value)} />}
        {Object.values(effectiveFilters).some(Boolean) && <button className="button quiet" onClick={resetFilters}>Reset filters</button>}
      </FilterBar>
      {generatorList.error && <p className="notice error" role="alert">{generatorList.error}</p>}
      {userOptions.error && <p className="notice error" role="alert">{userOptions.error}</p>}
      {type === 'expenses' && <div className="expense-strip">
        <div>Filtered total <strong>{list.data ? money(list.data.total) : '—'}</strong></div>
        {admin && <div className="button-row">
          <button className="button" onClick={() => setDialog({ kind: 'report' })}><FileText size={16} /> Expense PDF</button>
          <button className="button" disabled={busy} onClick={csv}><Download size={16} /> Export CSV</button>
        </div>}
      </div>}
      {list.loading && <LoadingSpinner />}
      {list.error && <div className="notice error" role="alert">{list.error} <button className="button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
      {list.data && <><DataTable columns={columns} rows={list.data.rows} start={(page - 1) * pageSize} /><Pagination page={page} size={pageSize} total={list.data.count} onChange={setPage} /></>}
    </section>
    {dialog?.kind === 'form' && <RecordForm type={type} row={dialog.row} generators={generators} generatorsLoading={generatorList.loading} generatorError={generatorList.error} close={close} saved={saved} closing={modalClosing} />}
    {(dialog?.kind === 'pdf' || dialog?.kind === 'report') && <Modal title={dialog.row?.number || 'Expense report'} close={closePreview} wide animate={false}>
      <div className="modal-content"><PDFPreview tools filename={dialog.row?.number || 'expense-report'}
        url={dialog.row ? base + '/' + dialog.row._id + '/pdf' : base + '/report.pdf?' + search} /></div>
    </Modal>}
    {dialog?.kind === 'reset' && <PasswordDialog row={dialog.row} close={close} saved={() => saved(null, 'Password reset.')} closing={modalClosing} />}
    {(dialog?.kind === 'remove' || dialog?.kind === 'toggle') && <ConfirmDialog title={confirmTitle} close={close} confirm={confirm} busy={busy} error={fault} closing={modalClosing}>
      <p>{dialog.kind === 'toggle' ? 'Update access for ' + dialog.row.name + '?' : type === 'generators' ? 'Archive ' + dialog.row.name + '? Existing expense records will keep their generator reference.' : 'Permanently delete this saved ' + config.singular + '?'}</p>
    </ConfirmDialog>}
  </>
}
