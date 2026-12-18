DROP TABLE IF EXISTS bill_dispatch_logs, ledger_transactions, order_items, orders, purchases, products, suppliers, optical_prescriptions, customers, metal_rates, master_lookups, users, shops CASCADE;
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE shops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_code VARCHAR(20) UNIQUE NOT NULL,
  shop_name VARCHAR(150) NOT NULL,
  tagline VARCHAR(200),
  gst_number VARCHAR(30),
  phone VARCHAR(30),
  email VARCHAR(120),
  address TEXT,
  invoice_prefix VARCHAR(20) NOT NULL,
  logo_url TEXT,
  terms_90mm TEXT,
  terms_a4 TEXT,
  default_print_format VARCHAR(10) DEFAULT 'A4',
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID REFERENCES shops(id),
  username VARCHAR(60) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('SUPERADMIN', 'CLIENT_OWNER', 'CASHIER')),
  is_active BOOLEAN DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE master_lookups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category VARCHAR(60) NOT NULL,
  code VARCHAR(60) NOT NULL,
  label VARCHAR(120) NOT NULL,
  sort_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  UNIQUE(category, code)
);

CREATE TABLE metal_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID REFERENCES shops(id),
  metal_type VARCHAR(30) NOT NULL,
  rate_per_gram NUMERIC(12,2) NOT NULL,
  effective_date DATE DEFAULT CURRENT_DATE,
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID REFERENCES shops(id),
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  email VARCHAR(120),
  address TEXT,
  gst_number VARCHAR(30),
  opening_balance NUMERIC(12,2) DEFAULT 0,
  current_credit_due NUMERIC(12,2) DEFAULT 0,
  notes TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE optical_prescriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID REFERENCES shops(id),
  customer_id UUID NOT NULL REFERENCES customers(id),
  doctor_name VARCHAR(120),
  rx_date DATE DEFAULT CURRENT_DATE,
  re_sph VARCHAR(15), re_cyl VARCHAR(15), re_axis VARCHAR(15), re_add VARCHAR(15),
  le_sph VARCHAR(15), le_cyl VARCHAR(15), le_axis VARCHAR(15), le_add VARCHAR(15),
  pd VARCHAR(20),
  lens_type VARCHAR(80),
  next_checkup_date DATE,
  notes TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID REFERENCES shops(id),
  supplier_name VARCHAR(150) NOT NULL,
  contact_person VARCHAR(120),
  phone VARCHAR(30),
  email VARCHAR(120),
  gst_number VARCHAR(30),
  address TEXT,
  current_payable NUMERIC(12,2) DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id),
  sku_barcode VARCHAR(60) UNIQUE NOT NULL,
  name VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL,
  brand VARCHAR(80),
  hsn_code VARCHAR(20),
  gst_percent NUMERIC(5,2) DEFAULT 0,
  purchase_price NUMERIC(12,2) DEFAULT 0,
  sale_price NUMERIC(12,2) DEFAULT 0,
  mrp NUMERIC(12,2) DEFAULT 0,
  gross_weight_g NUMERIC(10,3),
  net_weight_g NUMERIC(10,3),
  making_charge NUMERIC(12,2) DEFAULT 0,
  purity VARCHAR(30),
  stock_qty NUMERIC(10,2) DEFAULT 0,
  reorder_level NUMERIC(10,2) DEFAULT 5,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id),
  supplier_id UUID NOT NULL REFERENCES suppliers(id),
  purchase_no VARCHAR(40) UNIQUE NOT NULL,
  purchase_date DATE DEFAULT CURRENT_DATE,
  subtotal NUMERIC(12,2) DEFAULT 0,
  gst_amount NUMERIC(12,2) DEFAULT 0,
  total_amount NUMERIC(12,2) DEFAULT 0,
  paid_amount NUMERIC(12,2) DEFAULT 0,
  due_amount NUMERIC(12,2) DEFAULT 0,
  status VARCHAR(30) DEFAULT 'RECEIVED',
  notes TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id),
  customer_id UUID NOT NULL REFERENCES customers(id),
  invoice_no VARCHAR(40) UNIQUE NOT NULL,
  order_date TIMESTAMPTZ DEFAULT NOW(),
  delivery_date DATE,
  order_status VARCHAR(30) DEFAULT 'DELIVERED',
  prescription_id UUID REFERENCES optical_prescriptions(id),
  subtotal NUMERIC(12,2) DEFAULT 0,
  discount_amount NUMERIC(12,2) DEFAULT 0,
  old_exchange_amount NUMERIC(12,2) DEFAULT 0,
  cgst_amount NUMERIC(12,2) DEFAULT 0,
  sgst_amount NUMERIC(12,2) DEFAULT 0,
  igst_amount NUMERIC(12,2) DEFAULT 0,
  grand_total NUMERIC(12,2) DEFAULT 0,
  paid_amount NUMERIC(12,2) DEFAULT 0,
  due_amount NUMERIC(12,2) DEFAULT 0,
  payment_mode VARCHAR(30) DEFAULT 'CASH',
  print_format VARCHAR(10) DEFAULT 'A4',
  notes TEXT,
  created_by UUID REFERENCES users(id),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id),
  item_name VARCHAR(180) NOT NULL,
  hsn_code VARCHAR(20),
  qty NUMERIC(10,2) DEFAULT 1,
  net_weight_g NUMERIC(10,3),
  making_charge NUMERIC(12,2) DEFAULT 0,
  unit_price NUMERIC(12,2) NOT NULL,
  gst_percent NUMERIC(5,2) DEFAULT 0,
  tax_amount NUMERIC(12,2) DEFAULT 0,
  line_total NUMERIC(12,2) NOT NULL
);

CREATE TABLE ledger_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id),
  party_type VARCHAR(20) NOT NULL CHECK (party_type IN ('CUSTOMER', 'SUPPLIER')),
  party_id UUID NOT NULL,
  txn_type VARCHAR(30) NOT NULL,
  reference_no VARCHAR(50),
  amount NUMERIC(12,2) NOT NULL,
  payment_mode VARCHAR(30),
  notes TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE bill_dispatch_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id),
  channel VARCHAR(20) NOT NULL CHECK (channel IN ('WHATSAPP', 'EMAIL', 'PRINT_90MM', 'PRINT_A5', 'PRINT_A4')),
  recipient VARCHAR(150),
  dispatched_by UUID REFERENCES users(id),
  dispatched_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO shops (shop_code, shop_name, tagline, gst_number, phone, address, invoice_prefix, terms_90mm, terms_a4)
VALUES
  ('OPTICAL', 'Raju Optical & Sunglasses', 'Power Glasses, Designer Frames & Sunglasses', '21XXXXX0000X1Z5', '+91-7992616555', 'Main Market Road, Odisha', 'OPT', 'Thank you for visiting! No return on custom lenses.', 'Goods once sold will not be taken back. Subject to local jurisdiction.'),
  ('JEWELRY', 'Raju Silver & Gold-Plated Jewellery', 'Pure Silver & Designer Gold-Plated Ornaments', '21XXXXX0000X1Z5', '+91-7992616555', 'Main Market Road, Odisha', 'JWL', 'Thank you for shopping! Exchange as per daily rate.', 'Exchange value calculated at prevailing silver rate after deductions.');

INSERT INTO master_lookups (category, code, label, sort_order) VALUES
  ('PAYMENT_MODE', 'CASH', 'Cash', 1),
  ('PAYMENT_MODE', 'UPI', 'UPI / QR', 2),
  ('PAYMENT_MODE', 'CARD', 'Card', 3),
  ('PAYMENT_MODE', 'SPLIT', 'Split Payment', 4),
  ('PAYMENT_MODE', 'CREDIT', 'Udhaar (Credit)', 5),
  ('ORDER_STATUS', 'ORDER_TAKEN', 'Order Taken', 1),
  ('ORDER_STATUS', 'LAB_FITTING', 'Sent to Lab / Fitting', 2),
  ('ORDER_STATUS', 'READY', 'Ready for Pickup', 3),
  ('ORDER_STATUS', 'DELIVERED', 'Delivered', 4),
  ('PRODUCT_CAT_OPT', 'FRAME', 'Spectacle Frame', 1),
  ('PRODUCT_CAT_OPT', 'LENS', 'Power Lens', 2),
  ('PRODUCT_CAT_OPT', 'SUNGLASS', 'Designer / Sunglasses', 3),
  ('PRODUCT_CAT_JWL', 'SILVER', 'Silver Jewelry', 1),
  ('PRODUCT_CAT_JWL', 'GOLD_PLATED', 'Gold-Plated Jewelry', 2);