import { computeSignature } from './signature'
import type { MidtransNotification } from './types'

const SNAP_URL = 'https://app.sandbox.midtrans.com/snap/v1/transactions'
const API_URL = 'https://api.sandbox.midtrans.com/v2'

export function getMidtransMode(): 'sandbox' | 'mock' {
  if (process.env.MIDTRANS_MODE === 'mock') return 'mock'
  if (!process.env.MIDTRANS_SERVER_KEY) return 'mock'
  return 'sandbox'
}

/**
 * Mock mode signs with a public, hard-coded key. In a production build that would let anyone
 * forge a settlement, so payments fail closed there until a real server key is configured.
 */
export function isMockPaymentsDisabled(): boolean {
  return process.env.NODE_ENV === 'production' && getMidtransMode() === 'mock'
}

export function getServerKey(): string {
  return getMidtransMode() === 'mock' ? 'mock-server-key' : (process.env.MIDTRANS_SERVER_KEY as string)
}

function authHeader(): string {
  return 'Basic ' + Buffer.from(getServerKey() + ':').toString('base64')
}

export async function createSnapTransaction(p: {
  orderId: string
  grossAmount: number
  customer: { firstName: string; email: string; phone?: string }
  items: { id: string; price: number; quantity: number; name: string }[]
  expiryHours: number
}): Promise<{ token: string; redirectUrl: string }> {
  if (getMidtransMode() === 'mock') return { token: 'mock-' + p.orderId, redirectUrl: '' }

  const res = await fetch(SNAP_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: authHeader() },
    body: JSON.stringify({
      transaction_details: { order_id: p.orderId, gross_amount: p.grossAmount },
      customer_details: {
        first_name: p.customer.firstName,
        email: p.customer.email,
        ...(p.customer.phone ? { phone: p.customer.phone } : {}),
      },
      item_details: p.items.map((i) => ({ id: i.id, price: i.price, quantity: i.quantity, name: i.name.slice(0, 50) })),
      expiry: { unit: 'hour', duration: p.expiryHours },
    }),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Midtrans Snap error ${res.status}: ${text}`)
  }
  const data = (await res.json()) as { token: string; redirect_url: string }
  return { token: data.token, redirectUrl: data.redirect_url }
}

export async function getTransactionStatus(orderId: string): Promise<MidtransNotification | null> {
  if (getMidtransMode() === 'mock') return null
  const res = await fetch(`${API_URL}/${encodeURIComponent(orderId)}/status`, {
    headers: { Accept: 'application/json', Authorization: authHeader() },
    signal: AbortSignal.timeout(10_000),
  })
  if (res.status === 404) return null
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Midtrans status error ${res.status}: ${text}`)
  }
  const data = (await res.json()) as MidtransNotification & { status_code?: string }
  // Midtrans returns 404 as a 200 body with status_code "404" for unknown orders.
  if (data.status_code === '404') return null
  return data
}

export function buildSignedNotification(p: {
  orderId: string
  grossAmount: number
  transactionStatus: string
  fraudStatus?: string
}): MidtransNotification {
  const statusCode =
    p.transactionStatus === 'settlement' || p.transactionStatus === 'capture'
      ? '200'
      : p.transactionStatus === 'pending'
        ? '201'
        : ['deny', 'cancel', 'expire'].includes(p.transactionStatus)
          ? '202'
          : '200'
  const gross = `${p.grossAmount}.00`
  return {
    order_id: p.orderId,
    status_code: statusCode,
    gross_amount: gross,
    signature_key: computeSignature(p.orderId, statusCode, gross, getServerKey()),
    transaction_status: p.transactionStatus,
    ...(p.fraudStatus ? { fraud_status: p.fraudStatus } : {}),
    payment_type: 'mock',
  }
}
