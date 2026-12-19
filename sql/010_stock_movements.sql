CREATE TABLE IF NOT EXISTS stock_movements (
  id BIGSERIAL PRIMARY KEY,
  shop_id UUID NOT NULL,
  product_id UUID NOT NULL REFERENCES products(id),
  barcode VARCHAR(60) NOT NULL,
  movement_type VARCHAR(8) NOT NULL CHECK (movement_type IN ('IN', 'OUT')),
  qty NUMERIC(12,3) NOT NULL CHECK (qty > 0),
  balance_after NUMERIC(12,3) NOT NULL,
  ref_type VARCHAR(32) NOT NULL DEFAULT 'SCAN',
  ref_id VARCHAR(64),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_shop_product
  ON stock_movements (shop_id, product_id, created_at DESC);