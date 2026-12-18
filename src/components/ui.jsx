import { useEffect, useId, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Inbox, LoaderCircle, Search, X } from 'lucide-react'

const countNumberFormatter = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 })

export function LoadingSpinner() {
  return <div className="empty" role="status"><LoaderCircle className="spin" size={24} /> Loading…</div>
}
export function EmptyState({ children = 'No matching records.' }) {
  return <div className="empty"><Inbox size={26} />{children}</div>
}
export function StatusBadge({ value }) {
  const status = String(value).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
  return <span className={'badge badge-' + status}>{value}</span>
}
export function CountUp({ value }) {
  const animation = typeof value === 'number' && Number.isFinite(value)
    ? { target: value, format: amount => String(amount) }
    : typeof value === 'string' && /^Rs\.\s*[\d,]+(?:\.\d+)?$/.test(value)
      ? {
          target: Number(value.replace(/^Rs\.\s*/, '').replace(/,/g, '')),
          format: amount => 'Rs. ' + countNumberFormatter.format(amount)
        }
      : null
  const target = animation?.target ?? null
  const [count, setCount] = useState(0)
  const current = useRef(0)
  const reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    if (target === null || reducedMotion) return
    const from = current.current
    if (from === target) {
      current.current = target
      return
    }
    let started
    let frame
    function tick(now) {
      if (started === undefined) started = now
      const progress = Math.min(1, (now - started) / 220)
      const eased = 1 - (1 - progress) ** 3
      const next = progress === 1 ? target : Math.round(from + (target - from) * eased)
      current.current = next
      setCount(next)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, reducedMotion])
  return target === null ? value : animation.format(reducedMotion ? target : count)
}
export function StatCard({ label, value, icon: Icon, onClick, active = false }) {
  const className = 'stat card' + (onClick ? ' stat-button' : '') + (active ? ' is-active' : '')
  const content = <><div className="stat-icon"><Icon size={19} /></div><div><strong><CountUp value={value} /></strong><p>{label}</p></div></>
  return onClick
    ? <button type="button" className={className} onClick={onClick} aria-pressed={active}>{content}</button>
    : <article className={className}>{content}</article>
}
export function DataTable({ columns, rows, start = 0 }) {
  if (!rows.length) return <EmptyState />
  return <div className="table-scroll"><table>
    <thead><tr>{columns.map(column => <th key={column.label} scope="col">{column.label}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={row._id || index}>{columns.map(column =>
      <td key={column.label}>{column.render ? column.render(row, start + index) : row[column.key] ?? '—'}</td>
    )}</tr>)}</tbody>
  </table></div>
}
export function SearchBar({ value, onChange, placeholder }) {
  return <label className="search"><Search size={17} /><input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} /></label>
}
export function FilterBar({ children }) {
  return <div className="filter-bar">{children}</div>
}
export function Pagination({ page, total, size, onChange }) {
  const max = Math.max(1, Math.ceil(total / size))
  return <div className="pagination">
    <span>{total} {total === 1 ? 'record' : 'records'}</span>
    <span>Page {page} of {max}</span>
    <button type="button" className="button icon" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={16} /></button>
    <button type="button" className="button icon" aria-label="Next page" disabled={page >= max} onClick={() => onChange(page + 1)}><ChevronRight size={16} /></button>
  </div>
}
export function FormInput({ label, multiline, ...props }) {
  return <label className="field"><span>{label}</span>{multiline ? <textarea rows={3} {...props} /> : <input {...props} />}</label>
}
export function SelectDropdown({ label, options, placeholder, ...props }) {
  const labelId = useId()
  return <label className="field"><span id={labelId}>{label}</span><select {...props} aria-labelledby={labelId}>
    {placeholder && <option value="">{placeholder}</option>}
    {options.map(option => {
      const { value, label: title } = typeof option === 'object' ? option : { value: option, label: option }
      return <option key={value} value={value}>{title}</option>
    })}
  </select></label>
}
export function Modal({ title, children, close, wide = false, busy = false, closing = false, animate = true }) {
  const dialog = useRef(null)
  const labelId = useId()
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  const className = ['modal', wide && 'wide', !animate && 'no-animation', closing && 'is-closing'].filter(Boolean).join(' ')
  return <dialog ref={dialog} aria-labelledby={labelId} className={className} onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    <div className="modal-header"><h2 id={labelId}>{title}</h2><button className="button icon" type="button" aria-label="Close dialog" disabled={busy} onClick={close}><X size={19} /></button></div>
    {children}
  </dialog>
}
export function ConfirmDialog({ title, children, close, confirm, busy, error, closing = false }) {
  return <Modal title={title} close={close} busy={busy} closing={closing}>
    <div className="modal-content">{children}{error && <p role="alert" className="error">{error}</p>}
      <div className="modal-actions"><button className="button" disabled={busy} onClick={close}>Cancel</button><button className="button danger" disabled={busy} onClick={confirm}>{busy ? 'Saving…' : title}</button></div>
    </div>
  </Modal>
}
