import { createHash, timingSafeEqual } from 'node:crypto'
import type { MidtransNotification } from './types'

export function computeSignature(orderId: string, statusCode: string, grossAmount: string, serverKey: string): string {
  return createHash('sha512').update(orderId + statusCode + grossAmount + serverKey).digest('hex')
}

export function verifySignature(n: MidtransNotification, serverKey: string): boolean {
  if (typeof n.signature_key !== 'string') return false
  const expected = Buffer.from(computeSignature(n.order_id, n.status_code, n.gross_amount, serverKey))
  const actual = Buffer.from(n.signature_key)
  if (expected.length !== actual.length) return false
  return timingSafeEqual(expected, actual)
}
