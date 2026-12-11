-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "accepted_at" TIMESTAMP(3),
ADD COLUMN     "auto_complete_at" TIMESTAMP(3),
ADD COLUMN     "cancel_reason" TEXT,
ADD COLUMN     "cancelled_by" TEXT,
ADD COLUMN     "completed_at" TIMESTAMP(3),
ADD COLUMN     "completed_by" TEXT,
ADD COLUMN     "refund_amount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "respond_by" TIMESTAMP(3);
-- AlterTable
ALTER TABLE "products" ADD COLUMN     "rating_count" INTEGER NOT NULL DEFAULT 0;
-- AlterTable
ALTER TABLE "shipments" ADD COLUMN     "planned_delivery_at" TIMESTAMP(3);
-- AlterTable
ALTER TABLE "stores" ADD COLUMN     "bank_account_name" TEXT,
ADD COLUMN     "bank_account_number" TEXT,
ADD COLUMN     "bank_name" TEXT,
ADD COLUMN     "banner_url" TEXT,
ADD COLUMN     "operating_hours" TEXT;
-- AlterTable
ALTER TABLE "wallet_transactions" ADD COLUMN     "note" TEXT;
-- CreateIndex
CREATE UNIQUE INDEX "wallet_transactions_order_id_type_key" ON "wallet_transactions"("order_id", "type");

-- Wallet balance can never go negative
ALTER TABLE "stores" ADD CONSTRAINT "stores_wallet_balance_nonneg" CHECK ("wallet_balance" >= 0);
