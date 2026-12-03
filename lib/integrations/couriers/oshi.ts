import 'server-only'

export type OshiTrackingResult = { trackingNumber: string; status: string; updatedAt?: string }
const maxTrackingNumbers = 20
const trackingPattern = /^[a-z0-9][a-z0-9-]{4,39}$/i

export function parseOshiTrackingNumbers(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.length || value.length > maxTrackingNumbers) return null
  const cleaned: string[] = []
  for (const input of value) {
    if (typeof input !== 'string' || !trackingPattern.test(input.trim())) return null
    const number = input.trim()
    if (!cleaned.some(previous => previous.toLowerCase() === number.toLowerCase())) cleaned.push(number)
  }
  return cleaned
}

function scalar(value: unknown) {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  return ''
}

export function parseOshiTrackingResponse(payload: unknown, trackingNumbers: string[]): OshiTrackingResult[] {
  const requested = new Map(trackingNumbers.map(value => [value.toLowerCase(), value]))
  const results = new Map<string, OshiTrackingResult>()
  let visited = 0
  function scan(value: unknown, depth = 0, inherited = '') {
    if (!value || typeof value !== 'object' || depth > 7 || visited++ > 3000) return
    if (Array.isArray(value)) {
      for (const entry of value.slice(0, 150)) scan(entry, depth + 1, inherited)
      return
    }
    const row: Record<string, unknown> = value as Record<string, unknown>
    const ref = scalar(row.shipped_ref ?? row.shippedRef ?? row.tracking_number ?? row.trackingNumber ?? row.tracking_id ?? row.trackingId ?? row.tracking_no ?? row.trackingnos ?? row.consignment_no ?? row.cn_number ?? row.cn).toLowerCase()
    // Do not use an unrelated record, even if Oshi returns more than requested.
    const trackingNumber = ref ? requested.get(ref) : (inherited || undefined)
    if (ref && !trackingNumber) return
    if (trackingNumber) {
      const labels = [row.current_status, row.status_title, row.status_name, row.status_description, row.delivery_status, row.shipment_status, row.shipmentStatus, row.tracking_status, row.status]
      const status = labels.map(scalar).find(text => /[a-z]/i.test(text) && !/^(success|true|ok|false|error|failed|failure)$/i.test(text))
      if (status) {
        const time = scalar(row.updated_at ?? row.status_date ?? row.tracking_date ?? row.date ?? row.datetime)
        const previous = results.get(trackingNumber)
        const supersedes = time && Number.isFinite(Date.parse(time)) &&
          (!previous?.updatedAt || Date.parse(time) > Date.parse(previous.updatedAt))
        if (!previous || supersedes) results.set(trackingNumber, {
          trackingNumber, status: status.slice(0, 140), ...(time ? { updatedAt: time.slice(0, 64) } : {}),
        })
      }
    }
    for (const [key, child] of Object.entries(row)) {
      if (child && typeof child === 'object') scan(child, depth + 1, requested.get(key.toLowerCase()) || trackingNumber || '')
    }
  }
  scan(payload)
  return trackingNumbers.flatMap(number => { const result = results.get(number); return result ? [result] : [] })
}

export async function trackOshiParcels(clientId: string, token: string, numbers: string[]) {
  let response: Response
  try {
    response = await fetch('https://oshicourier.pk/bulktrackingapi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ clients: clientId, token, shipped_ref: numbers }),
      signal: AbortSignal.timeout(10000), redirect: 'error', cache: 'no-store',
    })
  } catch {
    throw new Error('Oshi did not respond. Please try again.')
  }
  const payload = await response.json().catch(() => null)
  const hint = payload && typeof payload === 'object' && !Array.isArray(payload) ?
    scalar(payload.message ?? payload.error ?? payload.msg) : ''
  if (response.status === 401 || response.status === 403 ||
      /(?:invalid|missing|incorrect|unauthori[sz]ed).{0,25}(?:token|client|auth)|(?:token|client).{0,25}(?:invalid|missing|incorrect)|credentials|unauthori[sz]ed/i.test(hint)) {
    throw new Error('Oshi rejected the credentials. Check the Client ID and API token in Courier settings.')
  }
  if (!response.ok || !payload || typeof payload !== 'object') throw new Error('Oshi could not return tracking results. Please try again.')
  const results = parseOshiTrackingResponse(payload, numbers)
  if (!results.length && !Array.isArray(payload) &&
      (payload.success === false || payload.status === false || payload.error)) {
    throw new Error('Oshi could not confirm these tracking numbers. Check your credentials and tracking numbers.')
  }
  return results
}
