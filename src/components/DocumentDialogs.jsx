import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Download, ImageDown, Minus, Plus, Printer, Share2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { FormInput, LoadingSpinner, Modal, SelectDropdown } from './ui'
import api from '../services/api'
import { billFormPayload, definitions, formPayload, initialForm } from '../utils/definitions'
import { downloadBlob, errorMessage, money } from '../utils/format'

export function PDFPreview({ url, payload, filename, tools = false }) {
  const [result, setResult] = useState(null)
  const [pageSelection, setPageSelection] = useState({ key: '', value: 1 })
  const [zoom, setZoom] = useState(1)
  const [retry, setRetry] = useState(0)
  const [renderState, setRenderState] = useState({ key: '', error: '' })
  const canvasRef = useRef(null)
  const documentKey = url + '\u0000' + (payload || '')
  const documentPage = pageSelection.key === documentKey ? pageSelection.value : 1
  const renderKey = documentKey + '\u0000' + documentPage + '\u0000' + zoom
  useEffect(() => {
    const controller = new AbortController()
    let source
    const timer = setTimeout(async () => {
      try {
        const options = { responseType: 'blob', signal: controller.signal }
        const { data } = payload ? await api.post(url, JSON.parse(payload), options) : await api.get(url, options)
        if (!controller.signal.aborted) {
          const [pdfjs, worker] = await Promise.all([
            import('pdfjs-dist'),
            import('pdfjs-dist/build/pdf.worker.min.mjs?url')
          ])
          pdfjs.GlobalWorkerOptions.workerSrc = worker.default
          source = await pdfjs.getDocument({ data: new Uint8Array(await data.arrayBuffer()), useSystemFonts: true }).promise
          if (!controller.signal.aborted) {
            setResult({ key: documentKey, blob: data, pdf: source, pages: source.numPages })
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ key: documentKey, error: errorMessage(error) })
        }
      }
    }, payload ? 420 : 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
      if (source) source.destroy()
    }
  }, [documentKey, url, payload, retry])
  const ready = result?.key === documentKey
  const loading = !ready || Boolean(result.pdf && renderState.key !== renderKey)
  const renderError = renderState.key === renderKey ? renderState.error : ''
  useEffect(() => {
    if (!ready || !result?.pdf || result.error || !canvasRef.current) return undefined
    let cancelled = false
    let rendering
    result.pdf.getPage(documentPage).then(page => {
      if (cancelled) return
      const viewport = page.getViewport({ scale: 2 })
      const canvas = canvasRef.current
      const context = canvas.getContext('2d', { alpha: false })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      rendering = page.render({ canvas, canvasContext: context, viewport })
      return rendering.promise
    }).then(() => {
      if (!cancelled) setRenderState({ key: renderKey, error: '' })
    }).catch(error => {
      if (!cancelled) setRenderState({ key: renderKey, error: error.message || 'This page could not be displayed.' })
    })
    return () => { cancelled = true; rendering?.cancel() }
  }, [ready, result, documentPage, renderKey])
  function retryPreview() {
    setResult(null)
    setRetry(value => value + 1)
  }
  function printPdf() {
    const objectUrl = URL.createObjectURL(result.blob)
    const target = window.open(objectUrl, '_blank')
    if (target) {
      target.opener = null
      target.addEventListener('load', () => { try { target.focus(); target.print() } catch { /* The PDF viewer still has its print command. */ } }, { once: true })
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000)
    } else {
      URL.revokeObjectURL(objectUrl)
      toast.error('Allow pop-ups to open the print dialog.')
    }
  }
  function pageImage(type = 'image/png') {
    return new Promise((resolve, reject) => {
      const canvas = canvasRef.current
      if (!canvas) return reject(new Error('Wait for the page preview to load.'))
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not prepare the page image.')), type, type === 'image/jpeg' ? .92 : undefined)
    })
  }
  async function downloadImage(type = 'image/png') {
    if (matchMedia('(pointer: coarse)').matches && navigator.share && navigator.canShare) {
      return shareFile(true, type)
    }
    try {
      const image = await pageImage(type)
      downloadBlob(image, filename + '-page-' + documentPage + (image.type === 'image/jpeg' ? '.jpg' : '.png'))
    }
    catch (error) { toast.error(error.message) }
  }
  async function shareFile(asImage = false, imageType = 'image/png') {
    try {
      const image = asImage ? await pageImage(imageType) : null
      const blob = image || result.blob
      const mimeType = blob.type || (asImage ? imageType : 'application/pdf')
      const extension = asImage ? mimeType === 'image/jpeg' ? 'jpg' : 'png' : 'pdf'
      const file = new File([blob], filename + (asImage ? '-page-' + documentPage : '') + '.' + extension, { type: mimeType })
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        await navigator.share({ title: filename, files: [file] })
      } else {
        downloadBlob(blob, file.name)
        toast('File downloaded. Use the share menu to save it to Photos.')
      }
    } catch (error) {
      if (error.name !== 'AbortError') toast.error(error.message || 'The file could not be shared.')
    }
  }
  const pageShellWidth = Math.round(100 * zoom) + '%'
  return <div className="pdf-area">
    <div className="panel-heading"><h3>{tools ? 'Saved document' : 'Live PDF preview'}</h3>
      {ready && result.blob && <div className="button-row preview-actions">
        <button className="button" onClick={() => downloadBlob(result.blob, filename + '.pdf')}><Download size={16} /> PDF</button>
        <button className="button" disabled={loading} onClick={() => downloadImage('image/png')}><ImageDown size={16} /> PNG</button>
        <button className="button" disabled={loading} onClick={() => downloadImage('image/jpeg')}><ImageDown size={16} /> JPG</button>
        <button className="button" onClick={() => shareFile(false)}><Share2 size={16} /> Share</button>
        <button className="button" onClick={printPdf}><Printer size={16} /> Print</button>
      </div>}
    </div>
    {ready && result.pages > 0 && <div className="document-tools">
      <div className="document-page-controls">
        <button className="button icon" aria-label="Previous page" disabled={documentPage <= 1} onClick={() => setPageSelection({ key: documentKey, value: documentPage - 1 })}><ArrowLeft size={16} /></button>
        <span>Page {documentPage} of {result.pages}</span>
        <button className="button icon" aria-label="Next page" disabled={documentPage >= result.pages} onClick={() => setPageSelection({ key: documentKey, value: documentPage + 1 })}><ArrowRight size={16} /></button>
        <button className="button icon" aria-label="Zoom out" disabled={zoom <= .75} onClick={() => setZoom(value => Math.max(.75, value - .25))}><Minus size={16} /></button>
        <span>{Math.round(zoom * 100)}%</span>
        <button className="button icon" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom(value => Math.min(2, value + .25))}><Plus size={16} /></button>
        <button className="button" disabled={loading} onClick={() => shareFile(true)}><Share2 size={16} /> Share image</button>
      </div>
      <div className="document-pages">
        {loading && <LoadingSpinner />}
        {renderError && <div className="notice error" role="alert">{renderError} <button className="button" onClick={retryPreview}>Retry</button></div>}
        <div className="document-page" style={{ width: pageShellWidth }}>
          <canvas ref={canvasRef} className="document-canvas" aria-label={'Page ' + documentPage + ' of ' + result.pages} />
        </div>
      </div>
    </div>}
    {!ready && <LoadingSpinner />}
    {ready && result.error && <p className="error" role="alert">{result.error} <button className="button" onClick={retryPreview}>Retry</button></p>}
  </div>
}

export function RecordForm({ type, row, generators, generatorsLoading, generatorError, close, saved }) {
  const config = definitions[type]
  const [form, setForm] = useState(() => initialForm(type, row))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const payload = type === 'bills' ? billFormPayload(form) : formPayload(type, form)
  const rentalTotal = type === 'bills' ? form.generators.reduce((total, line) => total + (Number(line.amount) || 0), 0) : 0
  const grandTotal = rentalTotal + Number(form.transport || 0) + Number(form.fuelAmount || 0)
  const billNumber = row?.number || 'Auto-generated on save'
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
        {config.pdf && <FormInput label={type === 'bills' ? 'Bill number' : 'Agreement number'} value={billNumber} readOnly />}
        {type === 'bills' && <>
          <FormInput label="Date" type="date" name="date" value={form.date} onChange={event => setForm(current => ({ ...current, date: event.target.value }))} required />
          <FormInput label="Client name" name="client" value={form.client} onChange={event => setForm(current => ({ ...current, client: event.target.value }))} maxLength={160} required />
          <section className="bill-generator-fields" aria-label="Generators and rental amounts">
            <div className="bill-generator-heading"><span>Generator</span><span>Rental amount (Rs.)</span><span className="visually-hidden">Add or remove row</span></div>
            {form.generators.map((line, index) => <div className="bill-generator-row" key={index}>
              <input aria-label={'Generator name ' + (index + 1)} maxLength={160} value={line.name} placeholder={'Generator ' + (index + 1)} required
                onChange={event => setForm(current => ({ ...current, generators: current.generators.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) }))} />
              <input aria-label={'Rental amount ' + (index + 1)} type="number" inputMode="decimal" min="0" step="0.01" value={line.amount} placeholder="0.00" required
                onChange={event => setForm(current => ({ ...current, generators: current.generators.map((item, itemIndex) => itemIndex === index ? { ...item, amount: event.target.value } : item) }))} />
              {index === 0 ? <button className="button add-row icon" type="button" aria-label="Add generator" onClick={() => setForm(current => ({ ...current, generators: [...current.generators, { name: '', amount: '' }] }))}><Plus size={18} /></button> :
                <button className="button icon delete" type="button" aria-label={'Remove generator ' + (index + 1)} onClick={() => setForm(current => ({ ...current, generators: current.generators.filter((_, itemIndex) => itemIndex !== index) }))}><X size={17} /></button>}
            </div>)}
          </section>
          <FormInput label="Transport charges (Rs.)" name="transport" type="number" inputMode="decimal" min="0" step="0.01" value={form.transport}
            onChange={event => setForm(current => ({ ...current, transport: event.target.value }))} />
          <div className="bill-field-pair">
            <FormInput label="Fuel (Litres)" name="fuelLitres" type="number" inputMode="decimal" min="0.01" step="0.01" value={form.fuelLitres}
              required={Boolean(form.fuelAmount)} onChange={event => setForm(current => ({ ...current, fuelLitres: event.target.value }))} />
            <FormInput label="Fuel amount (Rs.)" name="fuelAmount" type="number" inputMode="decimal" min="0" step="0.01" value={form.fuelAmount}
              required={Boolean(form.fuelLitres)} onChange={event => setForm(current => ({ ...current, fuelAmount: event.target.value }))} />
          </div>
          <FormInput label="Advance payment (Rs.)" name="advancePayment" type="number" inputMode="decimal" min="0" step="0.01" value={form.advancePayment}
            onChange={event => setForm(current => ({ ...current, advancePayment: event.target.value }))} />
          <div className="bill-totals" aria-live="polite">
            <span>Total rental <strong>{money(rentalTotal)}</strong></span>
            <span>Grand total <strong>{money(grandTotal)}</strong></span>
            <span>Advance <strong>{money(form.advancePayment)}</strong></span>
            <span>Balance <strong>{money(grandTotal - Number(form.advancePayment || 0))}</strong></span>
          </div>
          <SelectDropdown label="Payment status" options={definitions.bills.fields.find(field => field.key === 'status').options} value={form.status}
            onChange={event => setForm(current => ({ ...current, status: event.target.value }))} />
          <FormInput label="Description" multiline name="description" maxLength={3000} value={form.description}
            onChange={event => setForm(current => ({ ...current, description: event.target.value }))} />
        </>}
        {type !== 'bills' && config.fields.filter(field => field.key in form).map(({ key, label, options: choices, generators: generatorField, number, boolean, createOnly, ...props }) => {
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
