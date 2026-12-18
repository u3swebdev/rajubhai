CREATE TABLE IF NOT EXISTS cash_drawer_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id UUID NOT NULL REFERENCES cash_drawer_shifts(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES shops(id),
  category VARCHAR(60) NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  notes TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE cash_drawer_shifts
  ADD COLUMN IF NOT EXISTS cash_sales NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS upi_card_sales NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_expenses NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS close_notes TEXT;