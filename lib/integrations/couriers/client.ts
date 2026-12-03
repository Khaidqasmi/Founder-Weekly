import type { Shipment } from './types'

export interface Remittance {
  id: string
  courier: string
  remittanceNo: string
  date: string
  amount: number
  shipmentCount: number
  status: 'paid' | 'pending' | 'processing'
  pdfUrl?: string
}


async function courierRequest(path: string, init?: RequestInit) {
  const response = await fetch(path, { ...init, cache: 'no-store' })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Courier request failed')
  return data
}

function connectionsPath(brand?: string) {
  return '/api/couriers/connections' + (brand ? '?' + new URLSearchParams({ brand }) : '')
}

export interface CourierConnectionStatus { providers: string[]; canEdit: boolean }

export async function getCourierConnectionStatus(brand?: string, signal?: AbortSignal): Promise<CourierConnectionStatus> {
  const data = await courierRequest(connectionsPath(brand), { signal })
  return { providers: data.providers || [], canEdit: data.canEdit === true }
}

export async function getCourierConnections(): Promise<string[]> {
  return (await getCourierConnectionStatus()).providers
}

export async function saveCourierConnection(provider: string, credentials: Record<string, string>, brand?: string) {
  await courierRequest(connectionsPath(brand), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, credentials }),
  })
}

export async function removeCourierConnection(provider: string) {
  await courierRequest('/api/couriers/connections', {
    method: 'DELETE', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider }),
  })
}

export async function fetchAllShipments(): Promise<{ shipments: Shipment[]; errors: string[] }> {
  return courierRequest('/api/couriers/data?resource=shipments')
}

export async function fetchAllRemittances(): Promise<{ remittances: Remittance[]; errors: string[] }> {
  return courierRequest('/api/couriers/data?resource=remittances')
}
