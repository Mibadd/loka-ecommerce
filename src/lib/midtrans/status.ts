import type { OrderStatus, PaymentStatus } from '@prisma/client'

export function mapMidtransStatus(
  transactionStatus: string,
  fraudStatus?: string,
): { payment: PaymentStatus; order: OrderStatus } | null {
  switch (transactionStatus) {
    case 'pending':
      return { payment: 'PENDING', order: 'PENDING_PAYMENT' }
    case 'capture':
      if (fraudStatus === 'challenge') return { payment: 'CHALLENGE', order: 'PENDING_PAYMENT' }
      if (fraudStatus === 'deny') return { payment: 'DENIED', order: 'CANCELLED' }
      return { payment: 'SETTLEMENT', order: 'PAID' }
    case 'settlement':
      return { payment: 'SETTLEMENT', order: 'PAID' }
    case 'deny':
      return { payment: 'DENIED', order: 'CANCELLED' }
    case 'cancel':
      return { payment: 'CANCELLED', order: 'CANCELLED' }
    case 'expire':
      return { payment: 'EXPIRED', order: 'EXPIRED' }
    case 'refund':
    case 'partial_refund':
      return { payment: 'REFUNDED', order: 'REFUNDED' }
    default:
      return null
  }
}

export function canTransitionPayment(from: PaymentStatus, to: PaymentStatus): boolean {
  if (from === to) return false
  // A refund needs money received first.
  if (from === 'PENDING') return to !== 'REFUNDED'
  if (from === 'CHALLENGE') return ['SETTLEMENT', 'DENIED', 'CANCELLED', 'EXPIRED'].includes(to)
  if (from === 'SETTLEMENT') return to === 'REFUNDED'
  return false
}
