import { useEffect, useRef, useState } from 'react'
import {
  Bell, BellOff, CalendarClock, CalendarDays, FileSpreadsheet, FileText, Pencil, Plus, Trash2
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useSearchParams } from 'react-router-dom'
import {
  ConfirmDialog, EmptyState, FormInput, LoadingSpinner, Modal, Pagination,
  CountUp, SearchBar, SelectDropdown
} from '../components/ui'
import { PDFPreview } from '../components/DocumentDialogs'
import { useApiData } from '../hooks/useApiData'
import api from '../services/api'
import { dateNow, downloadBlob, errorMessage, money } from '../utils/format'

const pageSize = 20
const currencyFields = [
  ['Fuel Amount', 'fuelAmount'], ['Generator Rent', 'generatorRent'],
  ['Transport Charges', 'transportCharges'], ['Total Amount', 'totalAmount']
]

function addDays(date, days) {
  const value = new Date(date + 'T00:00:00Z')
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

function queryString(values) {
  return new URLSearchParams(Object.entries(values)
    .filter(([, value]) => value !== '' && value !== undefined && value !== null)
    .map(([key, value]) => [key, String(value)])).toString()
}

function initialFilters(params) {
  const dateParam = params.get('date') || ''
  return {
    date: /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : dateNow(),
    dateFrom: '', dateTo: '', year: '', month: '',
    search: '', generatorKva: '', generatorOwnerName: ''
  }
}

function cents(value) {
  const source = String(value ?? '')
  if (!source) return 0
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(source)
  if (!match || (!match[1] && !match[2])) return NaN
  return Number(BigInt(match[1] || '0') * 100n + BigInt((match[2] || '').padEnd(2, '0')))
}

function decodeApplicationServerKey(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - base64.length % 4) % 4)
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0))
}

function newDispatch(row) {
  return {
    date: row?.date || dateNow(),
    clientName: row?.clientName || '', siteLocation: row?.siteLocation || '',
    generatorOwnerName: row?.generatorOwnerName || '', generatorKva: row?.generatorKva || '',
    vehicleName: row?.vehicleName || '', driverName: row?.driverName || '',
    operatorName: row?.operatorName || '', fuelAmount: row?.fuelAmount ?? 0,
    generatorRent: row?.generatorRent ?? 0, transportCharges: row?.transportCharges ?? 0
  }
}

function DispatchForm({ row, close, saved, closing = false }) {
  const [form, setForm] = useState(() => newDispatch(row))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const totalCents = cents(form.fuelAmount) + cents(form.generatorRent) + cents(form.transportCharges)
  const amountInvalid = !Number.isSafeInteger(totalCents) || totalCents < 0

  function change(key, value) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (amountInvalid) {
      setError('Enter non-negative amounts with up to two decimal places.')
      return
    }
    setBusy(true)
    try {
      const payload = {
        ...form, fuelAmount: Number(form.fuelAmount), generatorRent: Number(form.generatorRent),
        transportCharges: Number(form.transportCharges)
      }
      const response = row
        ? await api.patch('/dispatches/' + row._id, payload)
        : await api.post('/dispatches', payload)
      saved(response.data)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={row ? 'Edit Dispatch' : 'Add Generator Dispatch'} close={close} busy={busy} wide closing={closing}>
    <form className="modal-content dispatch-form" onSubmit={submit}>
      <div className="dispatch-form-grid">
        <FormInput label="Dispatch Date" type="date" value={form.date} onChange={event => change('date', event.target.value)} required />
        <FormInput label="Client Name" value={form.clientName} maxLength={160} onChange={event => change('clientName', event.target.value)} required />
        <FormInput label="Site Location" value={form.siteLocation} maxLength={240} onChange={event => change('siteLocation', event.target.value)} required />
        <FormInput label="Generator Owner Name" value={form.generatorOwnerName} maxLength={160} onChange={event => change('generatorOwnerName', event.target.value)} required />
        <FormInput label="Generator KVA" value={form.generatorKva} maxLength={40} placeholder="e.g. 150 KVA" onChange={event => change('generatorKva', event.target.value)} required />
        <FormInput label="Gaari Name" value={form.vehicleName} maxLength={120} onChange={event => change('vehicleName', event.target.value)} />
        <FormInput label="Driver Name" value={form.driverName} maxLength={160} onChange={event => change('driverName', event.target.value)} />
        <FormInput label="Operator Name" value={form.operatorName} maxLength={160} onChange={event => change('operatorName', event.target.value)} />
        <FormInput label="Fuel Amount (Rs.)" type="number" inputMode="decimal" min="0" max="999999999" step="0.01" value={form.fuelAmount} onChange={event => change('fuelAmount', event.target.value)} required />
        <FormInput label="Generator Rent (Rs.)" type="number" inputMode="decimal" min="0" max="999999999" step="0.01" value={form.generatorRent} onChange={event => change('generatorRent', event.target.value)} required />
        <FormInput label="Transport Charges (Rs.)" type="number" inputMode="decimal" min="0" max="999999999" step="0.01" value={form.transportCharges} onChange={event => change('transportCharges', event.target.value)} required />
      </div>
      <section className="dispatch-cost-summary" aria-live="polite">
        <div><span>Total Amount</span><strong>{Number.isSafeInteger(totalCents) ? money(totalCents / 100) : '—'}</strong></div>
      </section>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="modal-actions">
        <button className="button" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="button primary" disabled={busy}>{busy ? 'Saving…' : row ? 'Save Changes' : 'Add Dispatch'}</button>
      </div>
    </form>
  </Modal>
}

function DispatchCard({ row, index, highlighted, onEdit, onDelete }) {
  const fields = [
    ['Date', row.date], ['Client Name', row.clientName],
    ['Site Location', row.siteLocation], ['Generator Owner', row.generatorOwnerName],
    ['Generator KVA', row.generatorKva], ['Gaari Name', row.vehicleName],
    ['Driver Name', row.driverName], ['Operator Name', row.operatorName],
    ...currencyFields.map(([label, key]) => [label, money(row[key])]),
    ['Created By', row.creatorName], ['Dispatch ID', row.dispatchId]
  ]
  return <article className={'dispatch-mobile-card' + (highlighted ? ' dispatch-new-entry' : '')}>
    <div className="dispatch-mobile-heading">
      <strong>#{index + 1} · {row.clientName}</strong>
    </div>
    <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
    <div className="dispatch-card-actions">
      <button className="button compact" onClick={onEdit}><Pencil size={15} />Edit</button>
      <button className="button compact delete" onClick={onDelete}><Trash2 size={15} />Delete</button>
    </div>
  </article>
}

export default function Dispatches() {
  const [searchParams] = useSearchParams()
  const [filters, setFilters] = useState(() => initialFilters(searchParams))
  const [followToday, setFollowToday] = useState(() => !searchParams.get('date') || searchParams.get('date') === dateNow())
  const [dayStamp, setDayStamp] = useState(dateNow())
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [highlightedDispatchId, setHighlightedDispatchId] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState('')
  const [modalClosing, setModalClosing] = useState(false)
  const closeTimer = useRef(null)
  const [pushInfo, setPushInfo] = useState({ loading: true, enabled: false, subscribed: false, error: '' })
  const query = queryString({ ...filters, page, limit: pageSize })
  const statsQuery = queryString(filters)
  const list = useApiData('/dispatches?' + query, revision)
  const stats = useApiData('/dispatches/stats?' + statsQuery, revision)
  const today = dateNow()
  const tomorrow = addDays(today, 1)
  const dayAfter = addDays(today, 2)

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  useEffect(() => {
    if (!highlightedDispatchId) return
    const timer = setTimeout(() => setHighlightedDispatchId(null), 900)
    return () => clearTimeout(timer)
  }, [highlightedDispatchId])

  useEffect(() => {
    const refreshKarachiDay = () => {
      const currentDay = dateNow()
      if (currentDay === dayStamp) return
      setDayStamp(currentDay)
      if (followToday) {
        setFilters(current => ({ ...current, date: currentDay }))
        setPage(1)
      }
    }
    const timer = setInterval(refreshKarachiDay, 15000)
    window.addEventListener('focus', refreshKarachiDay)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refreshKarachiDay)
    }
  }, [dayStamp, followToday])

  useEffect(() => {
    let active = true
    async function loadPushState() {
      try {
        const supported = typeof window !== 'undefined' && 'serviceWorker' in navigator &&
          'PushManager' in window && 'Notification' in window
        if (!supported) {
          if (active) setPushInfo({
            loading: false, enabled: false, subscribed: false,
            error: 'This browser does not support Web Push notifications.'
          })
          return
        }
        const { data: config } = await api.get('/dispatches/push-config')
        const registration = await navigator.serviceWorker.getRegistration('/')
        const subscription = registration ? await registration.pushManager.getSubscription() : null
        const status = subscription
          ? await api.get('/dispatches/push-status', { params: { endpoint: subscription.endpoint } })
          : null
        if (active) setPushInfo({
          loading: false, enabled: Boolean(config.enabled),
          subscribed: Boolean(status?.data?.subscribed), error: ''
        })
      } catch (error) {
        if (active) setPushInfo({ loading: false, enabled: false, subscribed: false, error: errorMessage(error) })
      }
    }
    loadPushState()
    return () => { active = false }
  }, [])

  function changeFilters(changes) {
    setFilters(current => ({ ...current, ...changes }))
    setPage(1)
  }

  function closeDialog(afterClose) {
    if (closeTimer.current) return
    setModalClosing(true)
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null
      setModalClosing(false)
      setDialog(null)
      afterClose?.()
    }, 180)
  }

  function closePreview() {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = null
    setModalClosing(false)
    setDialog(null)
  }

  function resetFilters() {
    setFilters({
      date: today, dateFrom: '', dateTo: '', year: '', month: '', search: '',
      generatorKva: '', generatorOwnerName: ''
    })
    setFollowToday(true)
    setPage(1)
  }

  function chooseDateMode(mode) {
    setFollowToday(mode === 'today')
    const dateFilters = { date: '', dateFrom: '', dateTo: '', year: '', month: '' }
    if (mode === 'today') dateFilters.date = today
    if (mode === 'tomorrow') dateFilters.date = tomorrow
    if (mode === 'dayAfter') dateFilters.date = dayAfter
    if (mode === 'custom') dateFilters.date = today
    if (mode === 'range') {
      dateFilters.dateFrom = today
      dateFilters.dateTo = today
    }
    if (mode === 'month') {
      dateFilters.year = today.slice(0, 4)
      dateFilters.month = today.slice(5, 7)
    }
    changeFilters(dateFilters)
  }

  function openReport(title, values) {
    const queryText = queryString(values)
    setDialog({ kind: 'report', title, url: '/dispatches/report.pdf' + (queryText ? '?' + queryText : '') })
  }

  async function exportExcel() {
    setBusy(true)
    try {
      const { data, headers } = await api.get('/dispatches/export.xlsx?' + queryString(filters), { responseType: 'blob' })
      const filename = headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1] || 'daily-dispatch.xlsx'
      downloadBlob(data, filename)
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function removeDispatch() {
    setBusy(true)
    setFault('')
    try {
      await api.delete('/dispatches/' + dialog.row._id)
      closeDialog()
      setRevision(value => value + 1)
      toast.success('Dispatch deleted.')
    } catch (error) {
      setFault(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  function saved(row) {
    closeDialog(() => {
      if (!dialog?.row && row?._id) setHighlightedDispatchId(row._id)
      setRevision(value => value + 1)
      toast.success('Dispatch saved.')
    })
  }

  async function toggleNotifications() {
    setPushInfo(current => ({ ...current, loading: true, error: '' }))
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        throw new Error('Push notifications are not supported by this browser.')
      }
      const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
      const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
      if (isAppleMobile && !standalone) {
        throw new Error('On iPhone/iPad, add this website to the Home Screen and open the installed app before enabling notifications.')
      }
      const registration = await navigator.serviceWorker.register('/sw.js')
      let subscription = await registration.pushManager.getSubscription()
      if (pushInfo.subscribed) {
        if (!subscription) throw new Error('This browser subscription is missing. Enable notifications again.')
        await api.delete('/dispatches/push-subscriptions', { data: { endpoint: subscription.endpoint } })
        const removed = await subscription.unsubscribe()
        if (!removed) throw new Error('The browser did not remove this push subscription.')
        setPushInfo(current => ({ ...current, loading: false, subscribed: false }))
        return
      }
      if (!pushInfo.enabled) throw new Error('Push notification credentials are not configured on the backend yet.')
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') throw new Error('Notification permission was not granted.')
      if (!subscription) {
        const { data: config } = await api.get('/dispatches/push-config')
        const applicationServerKey = decodeApplicationServerKey(config.publicKey)
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
      }
      await api.post('/dispatches/push-subscriptions', subscription.toJSON())
      setPushInfo(current => ({ ...current, loading: false, subscribed: true }))
    } catch (error) {
      setPushInfo(current => ({ ...current, loading: false, error: errorMessage(error) }))
    }
  }

  const filterDateMode = filters.date === today ? 'today' : filters.date === tomorrow ? 'tomorrow'
    : filters.date === dayAfter ? 'dayAfter' : filters.date ? 'custom'
      : filters.dateFrom || filters.dateTo ? 'range' : filters.month || filters.year ? 'month' : 'all'
  const statsData = stats.data || {}
  const cards = [
    { mode: 'today', label: "Today's Dispatch", value: statsData.today || 0, icon: CalendarDays, select: () => chooseDateMode('today') },
    { mode: 'tomorrow', label: "Tomorrow's Dispatch", value: statsData.tomorrow || 0, icon: CalendarClock, select: () => chooseDateMode('tomorrow') },
    { mode: 'dayAfter', label: 'Day After Tomorrow', value: statsData.dayAfterTomorrow || 0, icon: CalendarClock, select: () => chooseDateMode('dayAfter') }
  ]
  const year = Number(dateNow().slice(0, 4))

  return <>
    <header className="page-heading">
      <div><h1>Daily Dispatch</h1><p>Shared dispatch schedule for Admin and Sub Admins</p></div>
      <button className="button primary" onClick={() => setDialog({ kind: 'form' })}><Plus size={18} />Add Dispatch</button>
    </header>

    <section className="dispatch-stats" aria-label="Dispatch statistics">
      {cards.map(card => <button key={card.label} className={'dispatch-stat card' + (filterDateMode === card.mode ? ' is-active' : '')} onClick={card.select}>
        <span className="dispatch-stat-icon"><card.icon size={18} /></span>
        <span><strong><CountUp value={card.value} /></strong><small>{card.label}</small></span>
      </button>)}
    </section>

    <section className="card dispatch-controls">
      <div className="dispatch-date-presets" aria-label="Dispatch date preset">
        {[
          ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['dayAfter', 'Day After Tomorrow'],
          ['all', 'All Records'], ['custom', 'Custom Date'], ['range', 'Date Range'], ['month', 'Month and Year']
        ].map(([mode, label]) => <button key={mode} type="button" className={'button compact' + (filterDateMode === mode ? ' is-selected' : '')}
          aria-pressed={filterDateMode === mode} onClick={() => chooseDateMode(mode)}>{label}</button>)}
      </div>
      <div className="filter-bar dispatch-filters">
        <SearchBar placeholder="Search client, owner, site, gaari, driver or operator" value={filters.search} onChange={value => changeFilters({ search: value })} />
        {filterDateMode === 'custom' && <FormInput label="Custom Date" type="date" value={filters.date || today} onChange={event => changeFilters({ date: event.target.value })} />}
        {filterDateMode === 'range' && <>
          <FormInput label="From" type="date" value={filters.dateFrom} onChange={event => changeFilters({ dateFrom: event.target.value })} />
          <FormInput label="To" type="date" value={filters.dateTo} onChange={event => changeFilters({ dateTo: event.target.value })} />
        </>}
        {filterDateMode === 'month' && <>
          <SelectDropdown label="Month" options={Array.from({ length: 12 }, (_, index) => ({
            value: String(index + 1).padStart(2, '0'),
            label: new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, index)))
          }))} value={filters.month} onChange={event => changeFilters({ month: event.target.value })} />
          <SelectDropdown label="Year" options={Array.from({ length: year + 2 - 1990 }, (_, index) => year + 1 - index)}
            value={filters.year} onChange={event => changeFilters({ year: event.target.value })} />
        </>}
        <FormInput label="Generator KVA" value={filters.generatorKva} maxLength={40} placeholder="e.g. 150 KVA" onChange={event => changeFilters({ generatorKva: event.target.value })} />
        <FormInput label="Generator Owner" value={filters.generatorOwnerName} maxLength={160} onChange={event => changeFilters({ generatorOwnerName: event.target.value })} />
      </div>
      <div className="dispatch-report-actions">
        <button className="button compact" onClick={() => openReport("Today's Dispatch Report", { date: today })}><FileText size={15} />Today's PDF</button>
        <button className="button compact" onClick={() => openReport("Tomorrow's Dispatch Report", { date: tomorrow })}><FileText size={15} />Tomorrow's PDF</button>
        <button className="button compact" onClick={() => openReport('Selected Date Dispatch Report', filters.date ? { date: filters.date } : { date: today })}><FileText size={15} />Selected Date PDF</button>
        <button className="button compact" onClick={() => openReport('Monthly Dispatch Report', {
          year: filters.year || today.slice(0, 4), month: filters.month || today.slice(5, 7)
        })}><FileText size={15} />Monthly PDF</button>
        <button className="button compact" onClick={() => openReport('All Dispatch Records', {})}><FileText size={15} />All Records PDF</button>
        <button className="button compact" disabled={busy} onClick={exportExcel}><FileSpreadsheet size={15} />Export Excel</button>
        {Object.values(filters).some(Boolean) && <button className="button compact" onClick={resetFilters}>Reset Filters</button>}
      </div>
      <div className="dispatch-push-settings">
        <div><h2>Mobile Reminder</h2><p>Daily reminder for tomorrow's schedule at about 8:00 PM Pakistan time.</p></div>
        <button className="button compact" onClick={toggleNotifications} disabled={pushInfo.loading || !pushInfo.enabled}>
          {pushInfo.subscribed ? <BellOff size={16} /> : <Bell size={16} />}
          {pushInfo.loading ? 'Checking…' : pushInfo.subscribed ? 'Disable on this device' : 'Enable notifications'}
        </button>
        {!pushInfo.enabled && !pushInfo.loading && <p className="dispatch-push-note">Backend VAPID keys are not configured yet.</p>}
        {pushInfo.error && <p className="error" role="alert">{pushInfo.error}</p>}
        <p className="dispatch-push-note">iPhone/iPad: add this site to the Home Screen and open that app. Notifications need HTTPS and browser permission.</p>
      </div>
    </section>

    <section className="card dispatch-results">
      <div className="dispatch-results-heading">
        <div><h2>Dispatch Records</h2><p>{list.data ? list.data.count + ' matching records' : 'Loading records…'}</p></div>
      </div>
      {list.loading && <LoadingSpinner />}
      {list.error && <div className="notice error" role="alert">{list.error} <button className="button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
      {list.data && !list.data.rows.length && <EmptyState>No dispatch records match these filters.</EmptyState>}
      {list.data?.rows?.length > 0 && <>
        <div className="dispatch-desktop-table">
          <div className="dispatch-table-scroll"><table className="dispatch-table">
            <thead><tr>
              <th scope="col">Serial Number</th><th scope="col">Date</th>
              <th scope="col">Client Name</th><th scope="col">Site Location</th><th scope="col">Generator Owner</th>
              <th scope="col">Generator KVA</th><th scope="col">Gaari Name</th><th scope="col">Driver Name</th>
              <th scope="col">Operator Name</th>{currencyFields.map(([label]) => <th scope="col" key={label}>{label}</th>)}
              <th scope="col">Created By</th><th scope="col">Action</th>
            </tr></thead>
            <tbody>{list.data.rows.map((row, index) => <tr key={row._id}
              className={row._id === highlightedDispatchId ? 'dispatch-new-entry' : ''}>
              <td>{(page - 1) * pageSize + index + 1}</td><td>{row.date}</td>
              <td>{row.clientName}</td><td>{row.siteLocation}</td><td>{row.generatorOwnerName}</td><td>{row.generatorKva}</td>
              <td>{row.vehicleName || '—'}</td><td>{row.driverName || '—'}</td><td>{row.operatorName || '—'}</td>
              {currencyFields.map(([label, key]) => <td key={label}>{money(row[key])}</td>)}
              <td>{row.creatorName}</td>
              <td><div className="dispatch-row-actions">
                <button className="button icon" aria-label={'Edit ' + row.dispatchId} title="Edit" onClick={() => setDialog({ kind: 'form', row })}><Pencil size={15} /></button>
                <button className="button icon delete" aria-label={'Delete ' + row.dispatchId} title="Delete" onClick={() => { setFault(''); setDialog({ kind: 'delete', row }) }}><Trash2 size={15} /></button>
              </div></td>
            </tr>)}</tbody>
          </table></div>
        </div>
        <div className="dispatch-mobile-list">
          {list.data.rows.map((row, index) => <DispatchCard key={row._id} row={row} index={(page - 1) * pageSize + index}
            highlighted={row._id === highlightedDispatchId}
            onEdit={() => setDialog({ kind: 'form', row })}
            onDelete={() => { setFault(''); setDialog({ kind: 'delete', row }) }} />)}
        </div>
        <Pagination page={page} size={pageSize} total={list.data.count} onChange={setPage} />
      </>}
      {stats.error && <p className="notice error" role="alert">Dispatch statistics could not load: {stats.error}</p>}
    </section>

    {dialog?.kind === 'form' && <DispatchForm row={dialog.row} close={closeDialog} saved={saved} closing={modalClosing} />}
    {dialog?.kind === 'delete' && <ConfirmDialog title="Delete dispatch" close={closeDialog} confirm={removeDispatch} busy={busy} error={fault} closing={modalClosing}>
      <p>Delete dispatch <strong>{dialog.row.dispatchId}</strong> for {dialog.row.clientName}? This cannot be undone.</p>
    </ConfirmDialog>}
    {dialog?.kind === 'report' && <Modal title={dialog.title} close={closePreview} wide animate={false}>
      <div className="modal-content"><PDFPreview tools filename="daily-dispatch-report" url={dialog.url} /></div>
    </Modal>}
  </>
}
