-- Prevent overselling at the database level.
ALTER TABLE "product_variants"
  ADD CONSTRAINT "product_variants_stock_non_negative" CHECK ("stock" >= 0);

-- Sequence backing Midtrans order ids (PAY-YYYYMMDD-NNNN).
CREATE SEQUENCE IF NOT EXISTS payment_seq;

-- Full-text search on products (Indonesian dictionary).
CREATE INDEX "products_fts_idx" ON "products"
  USING GIN (to_tsvector('indonesian', "name" || ' ' || coalesce("description", '')));
