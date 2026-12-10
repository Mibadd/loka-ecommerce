export type MidtransNotification = {
  order_id: string
  status_code: string
  gross_amount: string
  signature_key: string
  transaction_status: string
  fraud_status?: string
  transaction_id?: string
  payment_type?: string
  [k: string]: unknown
}
