CREATE TABLE IF NOT EXISTS vendor_account_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id),
  supplier_id UUID NOT NULL REFERENCES suppliers(id),
  entry_no VARCHAR(40) UNIQUE NOT NULL,
  entry_date DATE DEFAULT CURRENT_DATE,
  entry_type VARCHAR(30) NOT NULL CHECK (entry_type IN ('PO_BILL','PAYMENT_OUT','CREDIT_NOTE','REFUND_RECEIVED','ADVANCE_PAID','DEBIT_ADJUSTMENT')),
  reference_no VARCHAR(80),
  payment_mode VARCHAR(20) DEFAULT 'BANK',
  gross_amount NUMERIC(12,2) NOT NULL,
  gst_amount NUMERIC(12,2) DEFAULT 0,
  net_amount NUMERIC(12,2) NOT NULL,
  particulars TEXT NOT NULL,
  journal_entry_id UUID REFERENCES journal_entries(id),
  created_by UUID REFERENCES users(id),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_vendor_entries_supplier ON vendor_account_entries (supplier_id, entry_date DESC);