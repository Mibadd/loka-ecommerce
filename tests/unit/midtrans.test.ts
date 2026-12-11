import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeSignature, verifySignature } from '@/lib/midtrans/signature'
import { canTransitionPayment, mapMidtransStatus } from '@/lib/midtrans/status'
import {
  buildSignedNotification,
  createSnapTransaction,
  getServerKey,
  getMidtransMode,
  getTransactionStatus,
} from '@/lib/midtrans/client'
import type { MidtransNotification } from '@/lib/midtrans/types'

const KEY = 'SB-Mid-server-TEST'

describe('signature', () => {
  const expected = createHash('sha512')
    .update('PAY-20261211-0001' + '200' + '396000.00' + KEY)
    .digest('hex')
  const n: MidtransNotification = {
    order_id: 'PAY-20261211-0001',
    status_code: '200',
    gross_amount: '396000.00',
    signature_key: expected,
    transaction_status: 'settlement',
  }

  it('computes sha512 hex', () => {
    expect(computeSignature('PAY-20261211-0001', '200', '396000.00', KEY)).toBe(expected)
  })
  it('verifies valid payload and rejects tampered amount', () => {
    expect(verifySignature(n, KEY)).toBe(true)
    expect(verifySignature({ ...n, gross_amount: '1.00' }, KEY)).toBe(false)
    expect(verifySignature({ ...n, signature_key: 'abc' }, KEY)).toBe(false)
  })
})

describe('status mapping', () => {
  it.each([
    ['pending', undefined, 'PENDING', 'PENDING_PAYMENT'],
    ['capture', 'accept', 'SETTLEMENT', 'PAID'],
    ['capture', 'challenge', 'CHALLENGE', 'PENDING_PAYMENT'],
    ['settlement', undefined, 'SETTLEMENT', 'PAID'],
    ['deny', undefined, 'DENIED', 'CANCELLED'],
    ['cancel', undefined, 'CANCELLED', 'CANCELLED'],
    ['expire', undefined, 'EXPIRED', 'EXPIRED'],
    ['refund', undefined, 'REFUNDED', 'REFUNDED'],
    ['partial_refund', undefined, 'REFUNDED', 'REFUNDED'],
  ])('%s/%s', (ts, fs, payment, order) => {
    expect(mapMidtransStatus(ts, fs)).toEqual({ payment, order })
  })
  it('unknown -> null', () => {
    expect(mapMidtransStatus('weird')).toBeNull()
  })
  it('transitions', () => {
    expect(canTransitionPayment('PENDING', 'SETTLEMENT')).toBe(true)
    expect(canTransitionPayment('SETTLEMENT', 'SETTLEMENT')).toBe(false)
    expect(canTransitionPayment('EXPIRED', 'SETTLEMENT')).toBe(false)
    expect(canTransitionPayment('CHALLENGE', 'SETTLEMENT')).toBe(true)
    expect(canTransitionPayment('CHALLENGE', 'REFUNDED')).toBe(false)
    expect(canTransitionPayment('SETTLEMENT', 'REFUNDED')).toBe(true)
    expect(canTransitionPayment('SETTLEMENT', 'EXPIRED')).toBe(false)
  })

  it('allows REFUNDED only from SETTLEMENT', () => {
    expect(canTransitionPayment('SETTLEMENT', 'REFUNDED')).toBe(true)
    for (const from of ['PENDING', 'CHALLENGE', 'DENIED', 'CANCELLED', 'EXPIRED', 'REFUNDED'] as const) {
      expect(canTransitionPayment(from, 'REFUNDED')).toBe(false)
    }
    // PENDING still moves to every other status.
    for (const to of ['CHALLENGE', 'SETTLEMENT', 'DENIED', 'CANCELLED', 'EXPIRED'] as const) {
      expect(canTransitionPayment('PENDING', to)).toBe(true)
    }
  })
})

describe('client', () => {
  const saved = { ...process.env }
  beforeEach(() => {
    process.env.MIDTRANS_MODE = 'mock'
    delete process.env.MIDTRANS_SERVER_KEY
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    for (const k of ['MIDTRANS_MODE', 'MIDTRANS_SERVER_KEY']) {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    }
  })

  it('mode and server key in mock', () => {
    expect(getMidtransMode()).toBe('mock')
    expect(getServerKey()).toBe('mock-server-key')
    process.env.MIDTRANS_MODE = 'sandbox'
    expect(getMidtransMode()).toBe('mock') // no key
    process.env.MIDTRANS_SERVER_KEY = KEY
    expect(getMidtransMode()).toBe('sandbox')
    expect(getServerKey()).toBe(KEY)
  })

  it('buildSignedNotification verifies', () => {
    const n = buildSignedNotification({ orderId: 'PAY-1', grossAmount: 5000, transactionStatus: 'settlement' })
    expect(n.gross_amount).toBe('5000.00')
    expect(n.status_code).toBe('200')
    expect(verifySignature(n, getServerKey())).toBe(true)
    expect(buildSignedNotification({ orderId: 'a', grossAmount: 1, transactionStatus: 'pending' }).status_code).toBe('201')
    expect(buildSignedNotification({ orderId: 'a', grossAmount: 1, transactionStatus: 'expire' }).status_code).toBe('202')
  })

  const params = {
    orderId: 'PAY-20261211-0001',
    grossAmount: 100000,
    customer: { firstName: 'Budi', email: 'b@x.id' },
    items: [{ id: 'v1', price: 100000, quantity: 1, name: 'N'.repeat(80) }],
    expiryHours: 24,
  }

  it('mock snap returns mock token without network', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    expect(await createSnapTransaction(params)).toEqual({ token: 'mock-PAY-20261211-0001', redirectUrl: '' })
    expect(await getTransactionStatus('x')).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })

  it('sandbox snap posts correct request', async () => {
    process.env.MIDTRANS_MODE = 'sandbox'
    process.env.MIDTRANS_SERVER_KEY = KEY
    const f = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ token: 'tok', redirect_url: 'https://pay/x' }),
    })
    vi.stubGlobal('fetch', f)
    const r = await createSnapTransaction(params)
    expect(r).toEqual({ token: 'tok', redirectUrl: 'https://pay/x' })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://app.sandbox.midtrans.com/snap/v1/transactions')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Basic ' + Buffer.from(KEY + ':').toString('base64'))
    const body = JSON.parse(init.body)
    expect(body.transaction_details).toEqual({ order_id: params.orderId, gross_amount: 100000 })
    expect(body.expiry).toEqual({ unit: 'hour', duration: 24 })
    expect(body.item_details[0].name).toHaveLength(50)
  })

  it('sandbox snap throws on non-2xx', async () => {
    process.env.MIDTRANS_MODE = 'sandbox'
    process.env.MIDTRANS_SERVER_KEY = KEY
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => 'nope' }))
    await expect(createSnapTransaction(params)).rejects.toThrow()
  })

  it('sandbox status 404 -> null', async () => {
    process.env.MIDTRANS_MODE = 'sandbox'
    process.env.MIDTRANS_SERVER_KEY = KEY
    const f = vi.fn().mockResolvedValue({ ok: false, status: 404, text: async () => '' })
    vi.stubGlobal('fetch', f)
    expect(await getTransactionStatus('PAY-X')).toBeNull()
    expect(f.mock.calls[0][0]).toBe('https://api.sandbox.midtrans.com/v2/PAY-X/status')
  })
})
