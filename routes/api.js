const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const { pool } = require('../config/db');
const { authRequired, requireRole, SECRET } = require('../middleware/auth');
const { postOrderJournal, postPurchaseJournal } = require('../config/ledger');

const router = express.Router();
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, '..', 'public', 'uploads')),
    filename: (req, file, cb) => cb(null, 'logo-' + Date.now() + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: 2 * 1024 * 1024 }
});

router.post('/auth/login', async (req, res) => {
  try {
    const { username, password, shop_scope } = req.body;
    const q = await pool.query(
      'SELECT u.*, s.shop_code, s.shop_name FROM users u LEFT JOIN shops s ON u.shop_id = s.id WHERE u.username = $1 AND u.is_active = TRUE AND u.deleted_at IS NULL',
      [String(username || '').trim()]
    );
    const user = q.rows[0];
    if (!user || !(await bcrypt.compare(String(password || ''), user.password_hash))) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    const scope = ['OPTICAL', 'JEWELRY', 'BOTH'].includes(shop_scope) ? shop_scope : 'BOTH';
    await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role, shop_id: user.shop_id, full_name: user.full_name, shop_scope: scope },
      SECRET, { expiresIn: '12h' }
    );
    res.json({ token, user: { id: user.id, username: user.username, full_name: user.full_name, role: user.role, shop_id: user.shop_id, shop_scope: scope } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/shops', authRequired, async (req, res) => {
  const q = await pool.query('SELECT * FROM shops WHERE is_active=TRUE AND deleted_at IS NULL ORDER BY shop_code');
  res.json(q.rows);
});

router.put('/shops/:id', authRequired, requireRole('SUPERADMIN'), async (req, res) => {
  const d = req.body;
  const q = await pool.query(
    'UPDATE shops SET shop_name=$1, tagline=$2, gst_number=$3, phone=$4, email=$5, address=$6, invoice_prefix=$7, terms_90mm=$8, terms_a4=$9, default_print_format=$10, updated_at=NOW() WHERE id=$11 RETURNING *',
    [d.shop_name, d.tagline, d.gst_number, d.phone, d.email, d.address, d.invoice_prefix, d.terms_90mm, d.terms_a4, d.default_print_format || 'A4', req.params.id]
  );
  res.json(q.rows[0]);
});

router.post('/shops/:id/logo', authRequired, requireRole('SUPERADMIN'), upload.single('logo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Logo required' });
  const logoUrl = '/uploads/' + req.file.filename;
  const q = await pool.query('UPDATE shops SET logo_url=$1, updated_at=NOW() WHERE id=$2 RETURNING *', [logoUrl, req.params.id]);
  res.json(q.rows[0]);
});

router.get('/users', authRequired, requireRole('SUPERADMIN'), async (req, res) => {
  const q = await pool.query('SELECT id, username, full_name, role, shop_id, is_active, last_login_at FROM users WHERE deleted_at IS NULL ORDER BY role, username');
  res.json(q.rows);
});

router.post('/users', authRequired, requireSuperAdmin, async (req, res) => {
  try {
    const { username, full_name, password, role, shop_id } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'username and password are required' });
    }
    const cleanUser = String(username).trim().toLowerCase();
    const cleanRole = String(role || 'CLIENT_OWNER').trim().toUpperCase();
    const cleanName = String(full_name || username).trim();

    let resolvedShopId = shop_id || (req.user && req.user.shop_id) || null;
    if (!resolvedShopId && cleanRole !== 'SUPERADMIN') {
      const s = await pool.query('SELECT id FROM shops ORDER BY created_at ASC LIMIT 1');
      resolvedShopId = s.rows[0] ? s.rows[0].id : null;
    }

    const bcryptMod = require('bcryptjs');
    const passwordHash = await bcryptMod.hash(String(password), 10);

    const { rows } = await pool.query(
      'INSERT INTO users (shop_id, username, full_name, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, true) RETURNING id, shop_id, username, full_name, role, is_active',
      [resolvedShopId, cleanUser, cleanName, passwordHash, cleanRole]
    );
    return res.status(201).json({ user: rows[0] });
  } catch (err) {
    const status = err && err.code === '23505' ? 409 : 400;
    return res.status(status).json({ error: err.message || 'Failed to create user' });
  }
});
router.get('/metal-rates', authRequired, async (req, res) => {
  const q = await pool.query('SELECT * FROM metal_rates ORDER BY created_at DESC LIMIT 20');
  res.json(q.rows);
});

router.post('/metal-rates', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  const { shop_id, metal_type, rate_per_gram } = req.body;
  const q = await pool.query('INSERT INTO metal_rates (shop_id, metal_type, rate_per_gram, updated_by) VALUES ($1,$2,$3,$4) RETURNING *', [shop_id, metal_type, rate_per_gram, req.user.id]);
  res.json(q.rows[0]);
});

router.get('/customers', authRequired, async (req, res) => {
  const q = await pool.query('SELECT * FROM customers WHERE is_active=TRUE AND deleted_at IS NULL ORDER BY full_name');
  res.json(q.rows);
});

router.post('/customers', authRequired, async (req, res) => {
  const d = req.body;
  const due = Number(d.opening_balance || 0);
  const q = await pool.query(
    'INSERT INTO customers (shop_id, full_name, phone, email, address, gst_number, opening_balance, current_credit_due, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8) RETURNING *',
    [d.shop_id, d.full_name, d.phone, d.email, d.address, d.gst_number, due, d.notes]
  );
  res.json(q.rows[0]);
});

router.post('/prescriptions', authRequired, async (req, res) => {
  const d = req.body;
  const q = await pool.query(
    'INSERT INTO optical_prescriptions (shop_id, customer_id, doctor_name, re_sph, re_cyl, re_axis, re_add, le_sph, le_cyl, le_axis, le_add, pd, lens_type, next_checkup_date, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *',
    [d.shop_id, d.customer_id, d.doctor_name, d.re_sph, d.re_cyl, d.re_axis, d.re_add, d.le_sph, d.le_cyl, d.le_axis, d.le_add, d.pd, d.lens_type, d.next_checkup_date || null, d.notes, req.user.id]
  );
  res.json(q.rows[0]);
});

router.get('/suppliers', authRequired, async (req, res) => {
  const q = await pool.query('SELECT * FROM suppliers WHERE is_active=TRUE AND deleted_at IS NULL ORDER BY supplier_name');
  res.json(q.rows);
});

router.post('/suppliers', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  const d = req.body;
  const q = await pool.query(
    'INSERT INTO suppliers (shop_id, supplier_name, contact_person, phone, email, gst_number, address) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
    [d.shop_id, d.supplier_name, d.contact_person, d.phone, d.email, d.gst_number, d.address]
  );
  res.json(q.rows[0]);
});

router.post('/purchases', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  const { shop_id, supplier_id, subtotal, gst_amount, paid_amount, notes } = req.body;
  const sub = Number(subtotal || 0), gst = Number(gst_amount || 0), total = sub + gst;
  const paid = Number(paid_amount || 0), due = Math.max(0, total - paid);
  const poNo = 'PO-' + Date.now().toString().slice(-6);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ins = await client.query(
      'INSERT INTO purchases (shop_id, supplier_id, purchase_no, subtotal, gst_amount, total_amount, paid_amount, due_amount, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',
      [shop_id, supplier_id, poNo, sub, gst, total, paid, due, notes, req.user.id]
    );
    await client.query('UPDATE suppliers SET current_payable = current_payable + $1 WHERE id = $2', [due, supplier_id]);
    await postPurchaseJournal(client, ins.rows[0], req.user.id);
    await client.query('COMMIT');
    res.json(ins.rows[0]);
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ error: e.message }); } finally { client.release(); }
});

router.get('/products', authRequired, async (req, res) => {
  const hideCost = req.user.role === 'CASHIER';
  const cols = hideCost
    ? 'id, shop_id, sku_barcode, name, category, brand, hsn_code, gst_percent, sale_price, mrp, gross_weight_g, net_weight_g, making_charge, purity, stock_qty, reorder_level'
    : '*';
  const q = await pool.query('SELECT ' + cols + ' FROM products WHERE is_active=TRUE AND deleted_at IS NULL ORDER BY name');
  res.json(q.rows);
});

router.post('/products', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  const d = req.body;
  const q = await pool.query(
    'INSERT INTO products (shop_id, sku_barcode, name, category, brand, hsn_code, gst_percent, purchase_price, sale_price, mrp, gross_weight_g, net_weight_g, making_charge, purity, stock_qty, reorder_level) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *',
    [d.shop_id, d.sku_barcode, d.name, d.category, d.brand, d.hsn_code, d.gst_percent || 0, d.purchase_price || 0, d.sale_price || 0, d.mrp || 0, d.gross_weight_g || null, d.net_weight_g || null, d.making_charge || 0, d.purity || null, d.stock_qty || 0, d.reorder_level || 5]
  );
  res.json(q.rows[0]);
});

router.get('/orders', authRequired, async (req, res) => {
  const sql =
    'SELECT o.*, c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email, ' +
    's.shop_name, s.shop_code, ' +
    "(SELECT d.status FROM bill_dispatch_logs d WHERE d.order_id = o.id AND d.channel = 'WHATSAPP' " +
    "ORDER BY CASE d.status WHEN 'READ' THEN 4 WHEN 'DELIVERED' THEN 3 WHEN 'SENT' THEN 2 WHEN 'FAILED' THEN 1 ELSE 0 END DESC, d.dispatched_at DESC LIMIT 1) AS wa_status " +
    'FROM orders o JOIN customers c ON o.customer_id=c.id JOIN shops s ON o.shop_id=s.id ' +
    'WHERE o.deleted_at IS NULL ORDER BY o.order_date DESC LIMIT 100';
  const q = await pool.query(sql);
  res.json(q.rows);
});

router.get('/orders/:id', authRequired, async (req, res) => {
  const ord = await pool.query(
    'SELECT o.*, c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email, s.shop_name, s.shop_code, s.gst_number AS shop_gst, s.address AS shop_address, s.phone AS shop_phone, s.logo_url, s.terms_90mm, s.terms_a4 FROM orders o JOIN customers c ON o.customer_id=c.id JOIN shops s ON o.shop_id=s.id WHERE o.id=$1',
    [req.params.id]
  );
  if (!ord.rows[0]) return res.status(404).json({ error: 'Not found' });
  const items = await pool.query('SELECT * FROM order_items WHERE order_id=$1', [req.params.id]);
  res.json({ order: ord.rows[0], items: items.rows });
});

router.post('/orders', authRequired, async (req, res) => {
  const d = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const shopQ = await client.query('SELECT invoice_prefix FROM shops WHERE id=$1', [d.shop_id]);
    const invoiceNo = (shopQ.rows[0]?.invoice_prefix || 'INV') + '-' + new Date().getFullYear() + '-' + Date.now().toString().slice(-5);
    let subtotal = 0, totalTax = 0;
    const items = (d.items || []).map(it => {
      const qty = Number(it.qty || 1), unitPrice = Number(it.unit_price || 0), making = Number(it.making_charge || 0);
      const base = qty * unitPrice + making, gstPct = Number(it.gst_percent || 0);
      const taxAmt = Number(((base * gstPct) / 100).toFixed(2));
      const lineTotal = Number((base + taxAmt).toFixed(2));
      subtotal += base; totalTax += taxAmt;
      return { ...it, qty, unitPrice, making, gstPct, taxAmt, lineTotal };
    });
    const disc = Number(d.discount_amount || 0), exch = Number(d.old_exchange_amount || 0);
    const cgst = Number((totalTax / 2).toFixed(2)), sgst = Number((totalTax / 2).toFixed(2));
    const grandTotal = Math.max(0, Number((subtotal + totalTax - disc - exch).toFixed(2)));
    const paid = Number(d.paid_amount || 0), due = Math.max(0, Number((grandTotal - paid).toFixed(2)));

    const ordIns = await client.query(
      'INSERT INTO orders (shop_id, customer_id, invoice_no, delivery_date, order_status, subtotal, discount_amount, old_exchange_amount, cgst_amount, sgst_amount, grand_total, paid_amount, due_amount, payment_mode, print_format, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *',
      [d.shop_id, d.customer_id, invoiceNo, d.delivery_date || null, d.order_status || 'DELIVERED', subtotal, disc, exch, cgst, sgst, grandTotal, paid, due, d.payment_mode || 'CASH', d.print_format || 'A4', req.user.id]
    );
    const order = ordIns.rows[0];
    for (const it of items) {
      await client.query(
        'INSERT INTO order_items (order_id, product_id, item_name, hsn_code, qty, net_weight_g, making_charge, unit_price, gst_percent, tax_amount, line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [order.id, it.product_id || null, it.item_name, it.hsn_code || null, it.qty, it.net_weight_g || null, it.making, it.unitPrice, it.gstPct, it.taxAmt, it.lineTotal]
      );
      if (it.product_id) await client.query('UPDATE products SET stock_qty = GREATEST(0, stock_qty - $1) WHERE id=$2', [it.qty, it.product_id]);
    }
    await client.query('UPDATE customers SET current_credit_due = current_credit_due + $1 WHERE id=$2', [due, d.customer_id]);
    await postOrderJournal(client, order, req.user.id);
    await client.query('COMMIT');
    res.json(order);
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ error: e.message }); } finally { client.release(); }
});

router.post('/orders/:id/dispatch', authRequired, async (req, res) => {
  const { channel, recipient } = req.body;
  const q = await pool.query('INSERT INTO bill_dispatch_logs (order_id, channel, recipient, dispatched_by) VALUES ($1,$2,$3,$4) RETURNING *', [req.params.id, channel, recipient || '', req.user.id]);
  res.json(q.rows[0]);
});

router.post('/ledger/payment', authRequired, async (req, res) => {
  const { shop_id, party_type, party_id, amount, payment_mode } = req.body;
  const amt = Number(amount || 0);
  if (party_type === 'CUSTOMER') {
    await pool.query('UPDATE customers SET current_credit_due = GREATEST(0, current_credit_due - $1) WHERE id=$2', [amt, party_id]);
  } else {
    await pool.query('UPDATE suppliers SET current_payable = GREATEST(0, current_payable - $1) WHERE id=$2', [amt, party_id]);
  }
  await pool.query('INSERT INTO ledger_transactions (shop_id, party_type, party_id, txn_type, amount, payment_mode, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [shop_id, party_type, party_id, party_type === 'CUSTOMER' ? 'PAYMENT_IN' : 'PAYMENT_OUT', amt, payment_mode, req.user.id]);
  res.json({ ok: true });
});

router.get('/dashboard', authRequired, async (req, res) => {
  const sales = await pool.query('SELECT COALESCE(SUM(grand_total),0) AS total_sales, COALESCE(SUM(due_amount),0) AS total_due FROM orders WHERE deleted_at IS NULL');
  const custDue = await pool.query('SELECT COALESCE(SUM(current_credit_due),0) AS cust_due FROM customers WHERE is_active=TRUE AND deleted_at IS NULL');
  const suppPay = await pool.query('SELECT COALESCE(SUM(current_payable),0) AS supp_pay FROM suppliers WHERE is_active=TRUE AND deleted_at IS NULL');
  const pending = await pool.query("SELECT COUNT(*)::int AS cnt FROM orders WHERE order_status IN ('ORDER_TAKEN','LAB_FITTING','READY') AND deleted_at IS NULL");
  res.json({ total_sales: sales.rows[0].total_sales, customer_credit_due: custDue.rows[0].cust_due, supplier_payable: suppPay.rows[0].supp_pay, pending_deliveries: pending.rows[0].cnt });
});


router.put('/customers/:id', authRequired, async (req, res) => {
  const d = req.body;
  const q = await pool.query(
    'UPDATE customers SET full_name=$1, phone=$2, email=$3, gst_number=$4, address=$5, notes=$6, updated_at=NOW() WHERE id=$7 AND deleted_at IS NULL RETURNING *',
    [d.full_name, d.phone, d.email, d.gst_number, d.address, d.notes, req.params.id]
  );
  res.json(q.rows[0] || { error: 'Not found' });
});

router.delete('/customers/:id', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  await pool.query('UPDATE customers SET is_active=FALSE, deleted_at=NOW(), updated_at=NOW() WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
});

router.put('/suppliers/:id', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  const d = req.body;
  const q = await pool.query(
    'UPDATE suppliers SET supplier_name=$1, contact_person=$2, phone=$3, email=$4, gst_number=$5, address=$6, updated_at=NOW() WHERE id=$7 AND deleted_at IS NULL RETURNING *',
    [d.supplier_name, d.contact_person, d.phone, d.email, d.gst_number, d.address, req.params.id]
  );
  res.json(q.rows[0] || { error: 'Not found' });
});

router.delete('/suppliers/:id', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  await pool.query('UPDATE suppliers SET is_active=FALSE, deleted_at=NOW(), updated_at=NOW() WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
});

router.get('/purchases', authRequired, async (req, res) => {
  const q = await pool.query(
    'SELECT p.*, s.supplier_name, s.phone AS supplier_phone, s.email AS supplier_email FROM purchases p JOIN suppliers s ON p.supplier_id=s.id ORDER BY p.created_at DESC LIMIT 100'
  );
  res.json(q.rows);
});

router.post('/purchases/:id/send-vendor', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  const { channel } = req.body;
  const q = await pool.query('SELECT * FROM purchases WHERE id=$1', [req.params.id]);
  if (!q.rows[0]) return res.status(404).json({ error: 'PO not found' });
  await pool.query(
    'INSERT INTO ledger_transactions (shop_id, party_type, party_id, txn_type, reference_no, amount, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [q.rows[0].shop_id, 'SUPPLIER', q.rows[0].supplier_id, 'PO_SENT_' + (channel || 'WHATSAPP'), q.rows[0].purchase_no, q.rows[0].total_amount, 'PO dispatched to vendor', req.user.id]
  );
  res.json({ ok: true, purchase: q.rows[0] });
});

router.post('/orders/:id/ready-whatsapp', authRequired, async (req, res) => {
  const q = await pool.query(
    'SELECT o.*, c.full_name, c.phone, s.shop_name FROM orders o JOIN customers c ON o.customer_id=c.id JOIN shops s ON o.shop_id=s.id WHERE o.id=$1',
    [req.params.id]
  );
  if (!q.rows[0]) return res.status(404).json({ error: 'Order not found' });
  await pool.query("UPDATE orders SET order_status='READY', updated_at=NOW() WHERE id=$1", [req.params.id]);
  await pool.query('INSERT INTO bill_dispatch_logs (order_id, channel, recipient, dispatched_by) VALUES ($1,$2,$3,$4)', [req.params.id, 'WHATSAPP', q.rows[0].phone || '', req.user.id]);
  res.json({ ok: true, order: q.rows[0] });
});

const __bcrypt = require('bcryptjs');

function requireSuperAdmin(req, res, next) {
  const role = String(req.user?.role || '').toUpperCase();
  if (role !== 'SUPERADMIN') {
    return res.status(403).json({ error: 'SUPERADMIN access required' });
  }
  return next();
}

// PUT /api/shops/:id/profile
router.put('/shops/:id/profile', authRequired, requireSuperAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const b = req.body || {};
    const gstVal = (b.gstin ?? b.gst_number ?? '').toString().trim() || null;

    const colRes = await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'shops'"
    );
    const cols = new Set(colRes.rows.map((r) => r.column_name));

    const sets = [];
    const params = [];
    const addSet = (col, val) => {
      if (!cols.has(col) || val === undefined) return;
      params.push(val);
      sets.push(col + ' = $' + params.length);
    };

    if (b.shop_name !== undefined) addSet('shop_name', String(b.shop_name).trim());
    if (b.tagline !== undefined) addSet('tagline', b.tagline ? String(b.tagline).trim() : null);
    if (b.gstin !== undefined || b.gst_number !== undefined) {
      addSet('gstin', gstVal);
      addSet('gst_number', gstVal);
    }
    if (b.phone !== undefined) addSet('phone', b.phone ? String(b.phone).trim() : null);
    if (b.address !== undefined) addSet('address', b.address ? String(b.address).trim() : null);
    if (b.invoice_prefix !== undefined) addSet('invoice_prefix', b.invoice_prefix ? String(b.invoice_prefix).trim() : null);
    if (b.default_print_format !== undefined) addSet('default_print_format', String(b.default_print_format || 'A4').trim());
    if (cols.has('updated_at')) sets.push('updated_at = now()');

    if (!sets.length) return res.status(400).json({ error: 'No updatable profile fields provided' });

    params.push(id);
    const sql = 'UPDATE public.shops SET ' + sets.join(', ') + ' WHERE id = $' + params.length + ' RETURNING *';
    const { rows } = await pool.query(sql, params);
    if (!rows.length) return res.status(404).json({ error: 'Shop not found' });
    return res.json({ shop: rows[0] });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Failed to update shop profile' });
  }
});
router.put('/admin/users/:id/credentials', authRequired, requireSuperAdmin, async (req, res) => {
  const { id } = req.params;
  const username = String(req.body?.username || '').trim();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username) {
    return res.status(400).json({ error: 'username is required' });
  }

  try {
    const params = [username];
    const sets = ['username = $1', 'updated_at = NOW()'];

    if (password.length > 0) {
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
      }
      const hash = await __bcrypt.hash(password, 10);
      params.push(hash);
      sets.push(`password_hash = ${params.length}`);
    }

    params.push(id);
    const result = await pool.query(
      `UPDATE users
       SET ${sets.join(', ')}
       WHERE id = ${params.length}
       RETURNING id, username, role, shop_scope, updated_at`,
      params
    );

    if (!result.rows[0]) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Username already in use' });
    }
    return res.status(500).json({ error: err.message });
  }
});


router.get('/admin/users', authRequired, requireSuperAdmin, async (req, res) => {
  try {
    const cols = await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users'"
    );
    const names = new Set(cols.rows.map((r) => r.column_name));
    const selectCols = ['id', 'username', 'role']
      .concat(names.has('shop_scope') ? ['shop_scope'] : [])
      .concat(names.has('is_active') ? ['is_active'] : [])
      .concat(names.has('created_at') ? ['created_at'] : []);
    const { rows } = await pool.query(
      'SELECT ' + selectCols.join(', ') + ' FROM users ORDER BY username ASC'
    );
    return res.json({ users: rows });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});
module.exports = router;