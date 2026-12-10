import { useEffect, useState } from 'react'
import api from '../services/api'
import { errorMessage } from '../utils/format'

export function useApiData(url, revision = 0) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get(url, { signal: controller.signal })
        if (!controller.signal.aborted) setResult({ url, revision, data })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ url, revision, error: errorMessage(error) })
      }
    }, 180)
    return () => { clearTimeout(timer); controller.abort() }
  }, [url, revision])
  return result?.url === url && result.revision === revision ? result : { loading: Boolean(url) }
}
