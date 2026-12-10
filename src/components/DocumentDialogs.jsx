import { useEffect, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { FormInput, LoadingSpinner, Modal, SelectDropdown } from './ui'
import api from '../services/api'
import { definitions, formPayload, initialForm } from '../utils/definitions'
import { downloadBlob, errorMessage, money } from '../utils/format'

export function PDFPreview({ url, payload, filename, tools = false }) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    let objectUrl
    const timer = setTimeout(async () => {
      try {
        const options = { responseType: 'blob', signal: controller.signal }
        const { data } = payload ? await api.post(url, JSON.parse(payload), options) : await api.get(url, options)
        if (!controller.signal.aborted) {
          objectUrl = URL.createObjectURL(data)
          setResult({ url, payload, blob: data, objectUrl })
        }
      } catch (error) {
        if (!controller.signal.aborted) setResult({ url, payload, error: errorMessage(error) })
      }
    }, payload ? 420 : 0)
    return () => { clearTimeout(timer); controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [url, payload])
  const ready = result?.url === url && result.payload === payload
  function print() {
    const target = window.open(result.objectUrl, '_blank')
    if (target) {
      target.opener = null
      target.addEventListener('load', () => { try { target.focus(); target.print() } catch { /* Native PDF viewer can still print. */ } }, { once: true })
    }
  }
  return <div className="pdf-area">
    <div className="panel-heading"><h3>{tools ? 'Saved document' : 'Live PDF preview'}</h3>
      {tools && ready && result.blob && <div className="button-row">
        <button className="button" onClick={() => downloadBlob(result.blob, filename + '.pdf')}><Download size={16} /> Download PDF</button>
        <button className="button" onClick={print}><Printer size={16} /> Print</button>
      </div>}
    </div>
    {!ready ? <LoadingSpinner /> : result.error ? <p className="error" role="alert">{result.error}</p> :
      <iframe className="pdf-frame" title="Document PDF" src={result.objectUrl + '#toolbar=1&view=FitH'} />}
  </div>
}

export function RecordForm({ type, row, generators, generatorsLoading, generatorError, close, saved }) {
  const config = definitions[type]
  const [form, setForm] = useState(() => initialForm(type, row))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const payload = formPayload(type, form)
  const previewPath = '/' + type + (row ? '/' + row._id : '') + '/preview'
  const selectedArchived = row?.generator?.archived ? [row.generator] : []
  const options = [...selectedArchived, ...generators].map(generator => ({
    label: generator.name + (generator.archived ? ' (Archived)' : ''), value: generator._id,
  }))
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { data } = row ? await api.patch('/' + type + '/' + row._id, payload) : await api.post('/' + type, payload)
      saved(config.pdf ? data : null)
    } catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }
  return <Modal title={row ? 'Edit ' + config.singular : config.button} close={close} busy={busy} wide={config.pdf}>
    <div className={config.pdf ? 'modal-content document-grid' : 'modal-content'}>
      <form onSubmit={submit} className="record-form">
        {config.pdf && <FormInput label={type === 'bills' ? 'Bill number' : 'Agreement number'} value={row?.number || 'Auto-generated on save'} readOnly />}
        {config.fields.filter(field => field.key in form).map(({ key, label, options: choices, generators: generatorField, number, boolean, createOnly, ...props }) => {
          const update = event => setForm(current => ({
            ...current, [key]: boolean ? event.target.value === 'true' : event.target.value,
          }))
          const value = boolean ? String(form[key]) : form[key]
          if (createOnly && row) return null
          if (number || choices || generatorField) return <SelectDropdown key={key} label={label} options={generatorField ? options : choices}
            value={value} onChange={update} required={props.required} disabled={busy || (generatorField && generatorsLoading)}
            placeholder={generatorField ? generatorsLoading ? 'Loading generators…' : 'Select a generator' : key === 'kva' ? 'Select KVA' : undefined} />
          return <FormInput key={key} label={label} {...props} value={value} onChange={update} disabled={busy} />
        })}
        {generatorError && type === 'expenses' && <p className="error" role="alert">{generatorError}</p>}
        {type === 'bills' && <p className="form-total">Total amount <strong>{money(Number(form.base) + Number(form.transport))}</strong></p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions"><button className="button" type="button" onClick={close} disabled={busy}>Cancel</button><button className="button primary" disabled={busy || (type === 'expenses' && generatorsLoading)}>{busy ? 'Saving…' : 'Save ' + config.singular}</button></div>
      </form>
      {config.pdf && <PDFPreview url={previewPath} payload={JSON.stringify(payload)} />}
    </div>
  </Modal>
}
export function PasswordDialog({ row, close, saved }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/users/' + row._id + '/reset-password', Object.fromEntries(new FormData(event.currentTarget)))
      saved()
    } catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }
  return <Modal title="Reset password" close={close} busy={busy}>
    <form className="modal-content record-form" onSubmit={submit}>
      <p>Set a new password for {row.name}. Their current sessions will expire.</p>
      <FormInput label="New password" type="password" name="password" minLength={12} maxLength={72} autoComplete="new-password" required />
      {error && <p role="alert" className="error">{error}</p>}
      <div className="modal-actions"><button type="button" className="button" onClick={close} disabled={busy}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Reset password'}</button></div>
    </form>
  </Modal>
}
