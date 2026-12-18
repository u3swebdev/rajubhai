CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID REFERENCES shops(id),
  code VARCHAR(30) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  account_type VARCHAR(20) NOT NULL CHECK (account_type IN ('ASSET','LIABILITY','EQUITY','INCOME','EXPENSE')),
  normal_side VARCHAR(6) NOT NULL CHECK (normal_side IN ('DEBIT','CREDIT')),
  is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id),
  voucher_no VARCHAR(40) UNIQUE NOT NULL,
  voucher_date DATE DEFAULT CURRENT_DATE,
  voucher_type VARCHAR(25) NOT NULL, -- EXPENSE | RECEIPT | PAYMENT | JOURNAL | SALES
  narration TEXT,
  reference_no VARCHAR(60),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES chart_of_accounts(id),
  debit NUMERIC(12,2) DEFAULT 0,
  credit NUMERIC(12,2) DEFAULT 0,
  memo TEXT
);

CREATE TABLE IF NOT EXISTS shop_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id),
  expense_no VARCHAR(40) UNIQUE NOT NULL,
  expense_date DATE DEFAULT CURRENT_DATE,
  category VARCHAR(60) NOT NULL,
  payee_name VARCHAR(150),
  payment_mode VARCHAR(20) DEFAULT 'CASH',
  amount NUMERIC(12,2) NOT NULL,
  gst_amount NUMERIC(12,2) DEFAULT 0,
  notes TEXT,
  journal_entry_id UUID REFERENCES journal_entries(id),
  created_by UUID REFERENCES users(id),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

INSERT INTO chart_of_accounts (code, name, account_type, normal_side) VALUES
  ('1010', 'Cash in Hand', 'ASSET', 'DEBIT'),
  ('1020', 'Bank / UPI Clearing', 'ASSET', 'DEBIT'),
  ('1100', 'Accounts Receivable (Customers)', 'ASSET', 'DEBIT'),
  ('1200', 'Inventory Stock', 'ASSET', 'DEBIT'),
  ('2010', 'Accounts Payable (Suppliers)', 'LIABILITY', 'CREDIT'),
  ('2100', 'GST Payable', 'LIABILITY', 'CREDIT'),
  ('3010', 'Owner Capital', 'EQUITY', 'CREDIT'),
  ('4010', 'Sales Revenue', 'INCOME', 'CREDIT'),
  ('5010', 'Direct Expenses (Rent / Salary / Lab)', 'EXPENSE', 'DEBIT')
ON CONFLICT (code) DO NOTHING;