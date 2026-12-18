import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Download, ImageDown, Minus, Plus, Printer, Share2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { FormInput, LoadingSpinner, Modal, SelectDropdown } from './ui'
import api from '../services/api'
import { billFormPayload, definitions, formPayload, initialForm } from '../utils/definitions'
import { downloadBlob, errorMessage, money } from '../utils/format'

const amountCents = value => Math.round(((Number(value) || 0) + Number.EPSILON) * 100)
const PDF_LOAD_TIMEOUT_MS = 20000
const PDF_PAGE_TIMEOUT_MS = 15000
const PDF_RENDER_TIMEOUT_MS = 30000

function withTimeout(promise, milliseconds, message, onTimeout) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(message))
      try { onTimeout?.() } catch { /* Keep the timeout visible even if cancellation fails. */ }
    }, milliseconds)
  })
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer))
}

export function PDFPreview({ url, payload, filename, tools = false }) {
  const [result, setResult] = useState(null)
  const resultRef = useRef(null)
  const canvasRef = useRef(null)
  const pagesRef = useRef(null)
  const latestKeyRef = useRef('')
  const [pageSelection, setPageSelection] = useState({ key: '', value: 1 })
  const [zoom, setZoom] = useState(1)
  const [retry, setRetry] = useState(0)
  const [renderRevision, setRenderRevision] = useState(0)
  const [containerWidth, setContainerWidth] = useState(0)
  const [renderState, setRenderState] = useState({ key: '', busy: false, error: '' })
  const [imageBusy, setImageBusy] = useState(false)
  const [imageFailure, setImageFailure] = useState('')
  const [previewFailure, setPreviewFailure] = useState({ key: '', message: '' })
  const documentKey = url + '\u0000' + (payload || '')
  const documentPage = pageSelection.key === documentKey ? pageSelection.value : 1
  const displayResult = result?.key === documentKey ? result : null
  const previewError = previewFailure.key === documentKey ? previewFailure.message : ''
  const pageRenderKey = [documentKey, documentPage, zoom, containerWidth, renderRevision].join('\u0001')
  const renderError = renderState.key === pageRenderKey ? renderState.error : ''
  const rendered = renderState.key === pageRenderKey && !renderState.busy && !renderError
  const safeFilename = Array.from(String(filename || 'document'))
    .filter(character => character.codePointAt(0) >= 32 && character.codePointAt(0) !== 127 && !/[<>:"/\\|?*]/.test(character))
    .join('') || 'document'

  useEffect(() => { latestKeyRef.current = documentKey }, [documentKey])

  useEffect(() => {
    const controller = new AbortController()
    let loadingTask
    const timer = setTimeout(async () => {
      try {
        const options = { responseType: 'blob', signal: controller.signal }
        const { data } = payload ? await api.post(url, JSON.parse(payload), options) : await api.get(url, options)
        if (controller.signal.aborted) return
        const [pdfjs, worker] = await withTimeout(Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        ]), PDF_LOAD_TIMEOUT_MS, 'PDF viewer files took too long to load. Check your connection and retry.')
        if (controller.signal.aborted) return
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default
        const pdfData = new Uint8Array(await data.arrayBuffer())
        if (controller.signal.aborted) return
        const pdfHeader = new TextDecoder().decode(pdfData.subarray(0, 1024))
        if (!pdfHeader.includes('%PDF-')) {
          throw new Error(`The preview API returned ${data.type || 'non-PDF'} data instead of a PDF. Check the API route and deployment rewrites.`)
        }
        const standardFontDataUrl = new URL(`${import.meta.env.BASE_URL}pdfjs-standard-fonts/`, window.location.href).href
        loadingTask = pdfjs.getDocument({ data: pdfData, standardFontDataUrl, useSystemFonts: false })
        const documentProxy = await withTimeout(
          loadingTask.promise,
          PDF_LOAD_TIMEOUT_MS,
          'PDF.js could not open this document in time. Check the PDF worker request and retry.',
          () => { void loadingTask?.destroy().catch(() => {}) },
        )
        if (controller.signal.aborted || latestKeyRef.current !== documentKey) return
        const next = { key: documentKey, blob: data, pdf: documentProxy, pages: documentProxy.numPages }
        resultRef.current = next
        setResult(next)
        setPreviewFailure({ key: documentKey, message: '' })
        setImageFailure('')
      } catch (error) {
        if (!controller.signal.aborted) {
          setPreviewFailure({ key: documentKey, message: errorMessage(error) })
        }
      }
    }, payload ? 380 : 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
      if (loadingTask) Promise.resolve(loadingTask.destroy()).catch(() => {})
      if (resultRef.current?.key === documentKey) resultRef.current = null
    }
  }, [documentKey, url, payload, retry])

  useEffect(() => {
    if (!displayResult?.pages) return undefined
    const node = pagesRef.current
    if (!node) return undefined
    const measure = () => setContainerWidth(Math.floor(node.getBoundingClientRect().width))
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [displayResult])

  useEffect(() => {
    if (!displayResult?.pdf || !containerWidth || !canvasRef.current) return undefined
    let cancelled = false
    let renderingTask
    setRenderState({ key: pageRenderKey, busy: true, error: '' })
    async function renderPage() {
      try {
        const page = await withTimeout(
          displayResult.pdf.getPage(documentPage),
          PDF_PAGE_TIMEOUT_MS,
          'This PDF page did not load in time. Retry the preview.',
        )
        if (cancelled || latestKeyRef.current !== documentKey) return
        const naturalViewport = page.getViewport({ scale: 1 })
        const fitScale = Math.max(.1, (containerWidth - 20) / naturalViewport.width)
        const viewport = page.getViewport({ scale: fitScale * zoom })
        const outputScale = Math.min(window.devicePixelRatio || 1, 2)
        const canvas = canvasRef.current
        if (!canvas) return
        canvas.width = Math.ceil(viewport.width * outputScale)
        canvas.height = Math.ceil(viewport.height * outputScale)
        canvas.style.width = `${viewport.width}px`
        canvas.style.height = `${viewport.height}px`
        const context = canvas.getContext('2d', { alpha: false })
        if (!context) throw new Error('Canvas rendering is not available in this browser.')
        renderingTask = page.render({
          canvasContext: context,
          viewport,
          transform: outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0],
        })
        await withTimeout(
          renderingTask.promise,
          PDF_RENDER_TIMEOUT_MS,
          'PDF rendering took too long. Retry the preview.',
          () => renderingTask?.cancel(),
        )
        if (!cancelled && latestKeyRef.current === documentKey) setRenderState({ key: pageRenderKey, busy: false, error: '' })
      } catch (error) {
        if (!cancelled) {
          const message = error?.name === 'RenderingCancelledException'
            ? 'PDF rendering was interrupted. Retry the preview.'
            : errorMessage(error)
          setRenderState({ key: pageRenderKey, busy: false, error: message })
        }
      }
    }
    renderPage()
    return () => {
      cancelled = true
      if (renderingTask) renderingTask.cancel()
    }
  }, [displayResult, documentKey, documentPage, zoom, containerWidth, pageRenderKey, renderRevision])

  function retryPreview() {
    setPreviewFailure({ key: documentKey, message: '' })
    setRetry(value => value + 1)
  }
  function retryRender() {
    setRenderState({ key: '', busy: true, error: '' })
    setRenderRevision(value => value + 1)
  }
  function printPdf() {
    if (!displayResult?.blob) return
    const objectUrl = URL.createObjectURL(displayResult.blob)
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
  async function pageImage(type = 'image/png', expectedKey = documentKey, expectedPage = documentPage) {
    const current = resultRef.current
    if (!current?.pdf || current.key !== expectedKey) throw new Error('Wait for the latest document preview to load.')
    const page = await withTimeout(
      current.pdf.getPage(expectedPage),
      PDF_PAGE_TIMEOUT_MS,
      'This PDF page did not load in time. Retry the image export.',
    )
    const viewport = page.getViewport({ scale: 2 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    try {
      const context = canvas.getContext('2d', { alpha: false })
      if (!context) throw new Error('Canvas image export is not available in this browser.')
      const rendering = page.render({ canvasContext: context, viewport })
      await withTimeout(
        rendering.promise,
        PDF_RENDER_TIMEOUT_MS,
        'PDF image rendering took too long. Retry the export.',
        () => rendering.cancel(),
      )
      if (latestKeyRef.current !== expectedKey) throw new Error('The document changed while the image was rendering. Please try again.')
      return await withTimeout(new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not prepare the page image.')), type, type === 'image/jpeg' ? .92 : undefined)
      }), 10000, 'The image encoder took too long. Retry the export.')
    } finally {
      canvas.width = 0
      canvas.height = 0
    }
  }
  async function downloadImage(type = 'image/png') {
    setImageBusy(true)
    setImageFailure('')
    try {
      const image = await pageImage(type)
      if (latestKeyRef.current !== documentKey) throw new Error('The document changed. Please download it again.')
      downloadBlob(image, `${safeFilename}-page-${documentPage}.${image.type === 'image/jpeg' ? 'jpg' : 'png'}`)
    } catch (error) {
      setImageFailure(error.message || 'The page image could not be created.')
      toast.error(error.message || 'The page image could not be created.')
    } finally { setImageBusy(false) }
  }
  async function shareFile(asImage = false, imageType = 'image/png') {
    const expectedKey = documentKey
    const expectedPage = documentPage
    setImageBusy(true)
    try {
      const blob = asImage ? await pageImage(imageType, expectedKey, expectedPage) : displayResult?.blob
      if (!blob) throw new Error('Wait for the latest document preview to load.')
      if (latestKeyRef.current !== expectedKey) throw new Error('The document changed. Please share it again.')
      const mimeType = blob.type || (asImage ? imageType : 'application/pdf')
      const extension = asImage ? mimeType === 'image/jpeg' ? 'jpg' : 'png' : 'pdf'
      const file = new File([blob], `${safeFilename}${asImage ? '-page-' + expectedPage : ''}.${extension}`, { type: mimeType })
      let canShareFile = false
      try { canShareFile = Boolean(navigator.share && navigator.canShare?.({ files: [file] })) } catch { /* Use the download fallback. */ }
      if (canShareFile) {
        await navigator.share({ title: safeFilename, files: [file] })
      } else {
        downloadBlob(blob, file.name)
        toast('File downloaded. Use your Gallery or Photos app to share it.')
      }
    } catch (error) {
      if (error.name !== 'AbortError') toast.error(error.message || 'The file could not be shared.')
    } finally { setImageBusy(false) }
  }
  return <div className="pdf-area">
    <div className="panel-heading"><h3>{tools ? 'Saved document' : 'Live preview'}</h3>
      {displayResult?.blob && <div className="button-row preview-actions">
        <button className="button" disabled={imageBusy} onClick={() => downloadBlob(displayResult.blob, `${safeFilename}.pdf`)}><Download size={16} /> PDF</button>
        <button className="button" disabled={!rendered || imageBusy} onClick={() => downloadImage('image/png')}><ImageDown size={16} /> PNG</button>
        <button className="button" disabled={!rendered || imageBusy} onClick={() => downloadImage('image/jpeg')}><ImageDown size={16} /> JPG</button>
        <button className="button" disabled={imageBusy} onClick={() => shareFile(false)}><Share2 size={16} /> Share PDF</button>
        <button className="button" disabled={!rendered || imageBusy} onClick={() => shareFile(true)}><Share2 size={16} /> Share image</button>
        <button className="button" disabled={imageBusy} onClick={printPdf}><Printer size={16} /> Print</button>
      </div>}
    </div>
    {displayResult && displayResult.pages > 0 && <div className="document-tools">
      <div className="document-page-controls">
        <button className="button icon" aria-label="Previous page" disabled={documentPage <= 1} onClick={() => setPageSelection({ key: documentKey, value: documentPage - 1 })}><ArrowLeft size={16} /></button>
        <span>Page {documentPage} of {displayResult.pages}</span>
        <button className="button icon" aria-label="Next page" disabled={documentPage >= displayResult.pages} onClick={() => setPageSelection({ key: documentKey, value: documentPage + 1 })}><ArrowRight size={16} /></button>
        <button className="button icon" aria-label="Zoom out" disabled={zoom <= .5} onClick={() => setZoom(value => Math.max(.5, value - .25))}><Minus size={16} /></button>
        <span>{Math.round(zoom * 100)}%</span>
        <button className="button icon" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom(value => Math.min(2, value + .25))}><Plus size={16} /></button>
      </div>
      <div className="document-pages" ref={pagesRef}>
        <canvas ref={canvasRef} className="document-page-canvas" aria-label={`${tools ? 'Saved' : 'Live'} document page ${documentPage}`} />
        {!rendered && !renderError && <div className="document-render-status"><LoadingSpinner /></div>}
        {renderError && <p className="error document-render-status" role="alert">{renderError} <button className="button" onClick={retryRender}>Retry</button></p>}
        {imageFailure && <p className="error" role="alert">{imageFailure}</p>}
      </div>
    </div>}
    {!displayResult && !previewError && <LoadingSpinner />}
    {previewError && <p className="error" role="alert">{previewError} <button className="button" onClick={retryPreview}>Retry</button></p>}
  </div>
}

export function RecordForm({ type, row, generators, generatorsLoading, generatorError, close, saved, closing = false }) {
  const config = definitions[type]
  const [form, setForm] = useState(() => initialForm(type, row))
  const [mobileTab, setMobileTab] = useState('form')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const payload = type === 'bills' ? billFormPayload(form) : formPayload(type, form)
  const rentalCents = type === 'bills' ? form.generators.reduce((total, line) => total + amountCents(line.amount), 0) : 0
  const rentalTotal = rentalCents / 100
  const grandTotalCents = rentalCents + amountCents(form.transport) + amountCents(form.fuelAmount)
  const grandTotal = grandTotalCents / 100
  const advanceTotal = amountCents(form.advancePayment) / 100
  const balance = (grandTotalCents - amountCents(form.advancePayment)) / 100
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
  return <Modal title={row ? 'Edit ' + config.singular : config.button} close={close} busy={busy}
    wide={config.pdf} closing={closing} animate={!config.pdf}>
    <div className={config.pdf ? 'modal-content document-grid' : 'modal-content'}>
      {config.pdf && <div className="mobile-document-tabs" role="tablist" aria-label="Document editor">
        <button id="fill-form-tab" type="button" role="tab" aria-selected={mobileTab === 'form'} aria-controls="fill-form-panel"
          className={mobileTab === 'form' ? 'is-active' : ''} onClick={() => setMobileTab('form')}>Fill Form</button>
        <button id="live-preview-tab" type="button" role="tab" aria-selected={mobileTab === 'preview'} aria-controls="live-preview-panel"
          className={mobileTab === 'preview' ? 'is-active' : ''} onClick={() => setMobileTab('preview')}>Live Preview</button>
      </div>}
      <div id="fill-form-panel" role={config.pdf ? 'tabpanel' : undefined} aria-labelledby={config.pdf ? 'fill-form-tab' : undefined}
        className={'document-tab-panel document-form-pane' + (mobileTab === 'form' ? ' is-active' : '')}>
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
            <span>Advance <strong>{money(advanceTotal)}</strong></span>
            <span>Balance <strong>{money(balance)}</strong></span>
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
      </div>
      {config.pdf && <div id="live-preview-panel" role="tabpanel" aria-labelledby="live-preview-tab"
        className={'document-tab-panel pdf-preview-pane' + (mobileTab === 'preview' ? ' is-active' : '')}>
        <PDFPreview url={previewPath} payload={JSON.stringify(payload)}
          filename={row?.number || (type === 'bills' ? 'bill-preview' : 'agreement-preview')} />
      </div>}
    </div>
  </Modal>
}
export function PasswordDialog({ row, close, saved, closing = false }) {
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
  return <Modal title="Reset password" close={close} busy={busy} closing={closing}>
    <form className="modal-content record-form" onSubmit={submit}>
      <p>Set a new password for {row.name}. Their current sessions will expire.</p>
      <FormInput label="New password" type="password" name="password" minLength={12} maxLength={72} autoComplete="new-password" required />
      {error && <p role="alert" className="error">{error}</p>}
      <div className="modal-actions"><button type="button" className="button" onClick={close} disabled={busy}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Reset password'}</button></div>
    </form>
  </Modal>
}
