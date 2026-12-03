import 'server-only'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { parseOshiTrackingNumbers } from './oshi'

export const workspacePattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
export const keyPattern = /^[a-f0-9]{64}$/
export const webhookMaxBytes = 32768

// Oshi's portal only exposes a URL field. The private URL is a bearer capability;
// a distinct value is bound to each workspace and rotates on courier credential save.
export function oshiWebhookKey(workspace: string, encrypted: string, secret?: string) {
  if (!secret || !workspacePattern.test(workspace) || !encrypted.startsWith('enc:v1:')) return null
  return createHmac('sha256', secret).update('oshi-webhook/v1\0' + workspace + '\0' + encrypted).digest('hex')
}

export function oshiWebhookMatches(key: string, expected: string | null) {
  return !!expected && keyPattern.test(key) && timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(expected, 'hex'))
}

type EventType = 'created' | 'shipped' | 'delivered' | 'failed'
const events: Record<string, EventType> = {
  order_created: 'created', created: 'created', booked: 'created',
  order_shipped: 'shipped', shipped: 'shipped', out_for_delivery: 'shipped',
  order_delivered: 'delivered', delivered: 'delivered',
  order_failed: 'failed', failed: 'failed', delivery_failed: 'failed', failed_delivery: 'failed',
}
function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}
function first(rows: Record<string, unknown>[], keys: string[]) {
  for (const row of rows) for (const key of keys) {
    const value = row[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  }
  return ''
}
function parseTime(text: string, now: Date) {
  // No implicit server-local dates. A date/time without an offset is treated as PKT.
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?$/i.test(text)) return null
  const ts = Date.parse(text.replace(' ', 'T') + (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? '' : '+05:00'))
  return Number.isFinite(ts) && ts > Date.UTC(2000, 0, 1) && ts <= now.getTime() + 300_000 ? new Date(ts).toISOString() : null
}

export function normalizeOshiWebhook(value: unknown, now: Date) {
  const root = object(value)
  if (!root) return null
  const data = object(root.data) ?? object(root.payload)
  const order = object(data?.shipment) ?? object(data?.order) ?? object(root.shipment) ?? object(root.order)
  const envelope = [root, data, order].filter((row): row is Record<string, unknown> => !!row)
  const record = [...envelope].reverse()
  const label = first(envelope, ['event', 'event_type', 'eventType', 'type', 'event_name']) ||
    first(record, ['status', 'order_status', 'shipment_status', 'delivery_status'])
  const key = label.toLowerCase().replace(/[ .-]+/g, '_')
  const eventType = Object.hasOwn(events, key) ? events[key] : null
  const ref = first(record, ['shipped_ref','shippedRef','tracking_number','trackingNumber','tracking_no','trackingNo','tracking_id','trackingId','consignment_no','cn_number','awb','cn'])
  const trackingNumber = parseOshiTrackingNumbers([ref])?.[0].toUpperCase()
  if (!trackingNumber || !eventType) return null
  const explicitTime = parseTime(first(envelope, ['event_at','occurred_at','timestamp','event_time','status_date','updated_at']), now)
  const eventId = first(envelope, ['event_id', 'eventId', 'delivery_id', 'webhook_id']).slice(0, 150)
  const eventKey = createHash('sha256').update(JSON.stringify([trackingNumber,eventType,eventId || explicitTime || 'undated'])).digest('hex')
  return { tracking_number: trackingNumber, event_type: eventType, event_key: eventKey, event_at: explicitTime || now.toISOString() }
}

export async function limitedOshiJson(request: Request) {
  const declared = request.headers.get('content-length')
  if ((declared && +declared > webhookMaxBytes) || !request.body) return null
  const reader = request.body.getReader()
  let total = 0
  const chunks: Uint8Array[] = []
  try {
    for (;;) {
      const part = await reader.read()
      if (part.done) break
      total += part.value.length
      if (total > webhookMaxBytes) { await reader.cancel(); return null }
      chunks.push(part.value)
    }
    return JSON.parse(Buffer.concat(chunks, total).toString('utf8')) as unknown
  } catch { return null }
}
