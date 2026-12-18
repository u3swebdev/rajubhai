ALTER TABLE warranty_exchange_claims
  ADD COLUMN IF NOT EXISTS warranty_months INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS guarantee_months INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS huid_tag VARCHAR(40);

DO $$
DECLARE
  v_opt UUID;
  v_jwl UUID;
  v_c1 UUID;
  v_c2 UUID;
  v_s1 UUID;
  v_s2 UUID;
  v_p_opt UUID;
  v_p_jwl UUID;
  v_ord1 UUID;
  v_ord2 UUID;
BEGIN
  SELECT id INTO v_opt FROM shops WHERE shop_code = 'OPTICAL' LIMIT 1;
  SELECT id INTO v_jwl FROM shops WHERE shop_code = 'JEWELRY' LIMIT 1;

  INSERT INTO metal_rates (shop_id, metal_type, rate_per_gram)
  SELECT v_jwl, 'SILVER_925', 96.50
  WHERE v_jwl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM metal_rates WHERE metal_type = 'SILVER_925');

  INSERT INTO customers (shop_id, full_name, phone, email, address, gst_number, opening_balance, current_credit_due)
  SELECT v_opt, 'Subhashree Mohanty', '919861001122', 'subhashree@example.in', 'Saheed Nagar, Bhubaneswar', '21AABCS1234F1Z5', 0, 450
  WHERE v_opt IS NOT NULL AND NOT EXISTS (SELECT 1 FROM customers WHERE phone = '919861001122');

  INSERT INTO customers (shop_id, full_name, phone, email, address, gst_number, opening_balance, current_credit_due)
  SELECT v_jwl, 'Debashis Nayak', '919437002233', 'debashis@example.in', 'Janla, Khordha', NULL, 0, 1200
  WHERE v_jwl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM customers WHERE phone = '919437002233');

  SELECT id INTO v_c1 FROM customers WHERE phone = '919861001122' LIMIT 1;
  SELECT id INTO v_c2 FROM customers WHERE phone = '919437002233' LIMIT 1;

  INSERT INTO suppliers (shop_id, supplier_name, contact_person, phone, email, gst_number, address, current_payable)
  SELECT v_opt, 'Kalinga Optical Wholesale', 'Ramesh Dash', '919937004455', 'orders@kalingaopt.in', '21AAACW5566K1Z2', 'Cuttack Road, Bhubaneswar', 3500
  WHERE v_opt IS NOT NULL AND NOT EXISTS (SELECT 1 FROM suppliers WHERE phone = '919937004455');

  INSERT INTO suppliers (shop_id, supplier_name, contact_person, phone, email, gst_number, address, current_payable)
  SELECT v_jwl, 'Utkal Silver Bullion & Co', 'Pradeep Sahoo', '919861006677', 'sales@utkalsilver.in', '21AAACT7788M1Z9', 'Badambadi, Cuttack', 18500
  WHERE v_jwl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM suppliers WHERE phone = '919861006677');

  SELECT id INTO v_s1 FROM suppliers WHERE phone = '919937004455' LIMIT 1;
  SELECT id INTO v_s2 FROM suppliers WHERE phone = '919861006677' LIMIT 1;

  INSERT INTO products (shop_id, sku_barcode, name, category, brand, hsn_code, gst_percent, purchase_price, sale_price, mrp, stock_qty)
  SELECT v_opt, 'OPT-FR-101', 'Titan Acetate Rimless Frame', 'FRAME', 'Titan', '9003', 5, 1100, 2200, 2499, 14
  WHERE v_opt IS NOT NULL ON CONFLICT (sku_barcode) DO NOTHING;

  INSERT INTO products (shop_id, sku_barcode, name, category, brand, hsn_code, gst_percent, purchase_price, sale_price, mrp, gross_weight_g, net_weight_g, making_charge, purity, stock_qty)
  SELECT v_jwl, 'JWL-SL-201', 'Silver Anklet Pair (Payal)', 'SILVER', 'U3S Heritage', '7113', 3, 2800, 3600, 3900, 38.500, 37.800, 450, '925', 8
  WHERE v_jwl IS NOT NULL ON CONFLICT (sku_barcode) DO NOTHING;

  SELECT id INTO v_p_opt FROM products WHERE sku_barcode = 'OPT-FR-101' LIMIT 1;
  SELECT id INTO v_p_jwl FROM products WHERE sku_barcode = 'JWL-SL-201' LIMIT 1;

  IF v_opt IS NOT NULL AND v_c1 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM orders WHERE invoice_no = 'OPT-2026-10001') THEN
    INSERT INTO orders (shop_id, customer_id, invoice_no, order_status, subtotal, cgst_amount, sgst_amount, grand_total, paid_amount, due_amount, payment_mode, print_format)
    VALUES (v_opt, v_c1, 'OPT-2026-10001', 'READY', 2200, 55, 55, 2310, 1860, 450, 'SPLIT', 'A4')
    RETURNING id INTO v_ord1;
    INSERT INTO order_items (order_id, product_id, item_name, hsn_code, qty, unit_price, gst_percent, tax_amount, line_total)
    VALUES (v_ord1, v_p_opt, 'Titan Acetate Rimless Frame', '9003', 1, 2200, 5, 110, 2310);
  END IF;

  IF v_jwl IS NOT NULL AND v_c2 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM orders WHERE invoice_no = 'JWL-2026-10001') THEN
    INSERT INTO orders (shop_id, customer_id, invoice_no, order_status, subtotal, cgst_amount, sgst_amount, grand_total, paid_amount, due_amount, payment_mode, print_format)
    VALUES (v_jwl, v_c2, 'JWL-2026-10001', 'DELIVERED', 3600, 54, 54, 3708, 2508, 1200, 'UPI', '90MM')
    RETURNING id INTO v_ord2;
    INSERT INTO order_items (order_id, product_id, item_name, hsn_code, qty, net_weight_g, making_charge, unit_price, gst_percent, tax_amount, line_total)
    VALUES (v_ord2, v_p_jwl, 'Silver Anklet Pair (Payal)', '7113', 1, 37.800, 450, 3600, 3, 108, 3708);
  END IF;

  IF v_opt IS NOT NULL AND v_c1 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM repair_tickets WHERE ticket_no = 'REP-900001') THEN
    INSERT INTO repair_tickets (shop_id, customer_id, ticket_no, item_category, item_description, damage_notes, status, estimated_cost, advance_paid, final_charge, due_amount, assigned_to)
    VALUES (v_opt, v_c1, 'REP-900001', 'FRAME', 'Metal Hinge & Nose Pad Replacement', 'Left temple screw loose', 'IN_REPAIR', 250, 100, 250, 150, 'Workshop Bench 1');
  END IF;

  IF v_jwl IS NOT NULL AND v_c2 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM repair_tickets WHERE ticket_no = 'REP-900002') THEN
    INSERT INTO repair_tickets (shop_id, customer_id, ticket_no, item_category, item_description, damage_notes, gross_weight_g, status, estimated_cost, advance_paid, final_charge, due_amount, assigned_to)
    VALUES (v_jwl, v_c2, 'REP-900002', 'SILVER', 'Silver Kada Soldering & Re-Polish', 'Clasp detached', 24.400, 'READY', 320, 120, 320, 200, 'Master Karigar');
  END IF;

  IF v_jwl IS NOT NULL AND v_c2 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM warranty_exchange_claims WHERE claim_no = 'CLM-900001') THEN
    INSERT INTO warranty_exchange_claims (shop_id, order_id, customer_id, claim_no, claim_type, reason, status, warranty_months, guarantee_months, exchange_weight_g, exchange_rate_per_g, credit_issued, resolution_notes)
    VALUES (v_jwl, v_ord2, v_c2, 'CLM-900001', 'GUARANTEE_CLAIM', 'Polish fade within 6-month guarantee', 'OPEN', 12, 6, 10.000, 96.50, 965, 'Pending owner review');
  END IF;

  IF v_s1 IS NOT NULL AND v_opt IS NOT NULL AND NOT EXISTS (SELECT 1 FROM purchases WHERE purchase_no = 'PO-900001') THEN
    INSERT INTO purchases (shop_id, supplier_id, purchase_no, subtotal, gst_amount, total_amount, paid_amount, due_amount, po_status)
    VALUES (v_opt, v_s1, 'PO-900001', 5000, 600, 5600, 2100, 3500, 'SENT');
  END IF;

  IF v_s2 IS NOT NULL AND v_jwl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM purchases WHERE purchase_no = 'PO-900002') THEN
    INSERT INTO purchases (shop_id, supplier_id, purchase_no, subtotal, gst_amount, total_amount, paid_amount, due_amount, po_status)
    VALUES (v_jwl, v_s2, 'PO-900002', 25000, 750, 25750, 7250, 18500, 'SENT');
  END IF;
END $$;