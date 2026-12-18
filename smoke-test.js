const BASE = process.env.ERP_URL || 'http://localhost:4070';

async function reqJson(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) throw new Error(path + ' -> HTTP ' + res.status + ': ' + JSON.stringify(body));
  return body;
}

async function run() {
  const login = await reqJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      username: process.env.SUPERADMIN_USER || 'admin',
      password: process.env.SUPERADMIN_PASS || 'pass123',
      shop_scope: 'BOTH'
    })
  });
  const auth = { Authorization: 'Bearer ' + login.token };

  const shops = await reqJson('/api/shops', { headers: auth });
  const opt = shops.find(s => s.shop_code === 'OPTICAL') || shops[0];
  const custs = await reqJson('/api/customers', { headers: auth });
  const supps = await reqJson('/api/suppliers', { headers: auth });
  if (!opt || !custs[0] || !supps[0]) throw new Error('Seeded shop, customer, or supplier missing');

  const ord = await reqJson('/api/orders', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      shop_id: opt.id,
      customer_id: custs[0].id,
      order_status: 'DELIVERED',
      payment_mode: 'CASH',
      print_format: 'A4',
      paid_amount: 500,
      items: [{ item_name: 'Smoke Test Frame', hsn_code: '9003', qty: 1, unit_price: 1000, gst_percent: 5 }]
    })
  });

  const po = await reqJson('/api/purchases', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      shop_id: opt.id,
      supplier_id: supps[0].id,
      subtotal: 1000,
      gst_amount: 50,
      paid_amount: 300,
      notes: 'Smoke test PO'
    })
  });

  const acc = await reqJson('/api/accounting/summary?shop_id=' + encodeURIComponent(opt.id), { headers: auth });
  const dr = (acc.trial_balance || []).reduce((s, r) => s + Number(r.total_debit || 0), 0);
  const cr = (acc.trial_balance || []).reduce((s, r) => s + Number(r.total_credit || 0), 0);
  if (Math.abs(dr - cr) > 0.05) throw new Error('Trial balance out of balance: DR ' + dr + ' != CR ' + cr);

  const gstr = await fetch(BASE + '/api/compliance/gstr1-hsn.csv?shop_id=' + encodeURIComponent(opt.id), { headers: auth });
  if (!gstr.ok) throw new Error('GSTR-1 CSV failed: ' + gstr.status);

  console.log('PASS: Order & PO double-entry balanced', {
    invoice_no: ord.invoice_no,
    purchase_no: po.purchase_no,
    total_debit: dr.toFixed(2),
    total_credit: cr.toFixed(2)
  });
}

run().catch(e => { console.error('FAIL:', e.message); process.exit(1); });