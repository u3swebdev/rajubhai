async function ensureAccountIds(client) {
  const q = await client.query('SELECT id, code FROM chart_of_accounts WHERE is_active = TRUE');
  const map = {};
  for (const r of q.rows) map[r.code] = r.id;
  for (const code of ['1010', '1020', '1100', '1200', '2010', '2100', '4010']) {
    if (!map[code]) throw new Error('Missing chart_of_accounts row for ' + code);
  }
  return map;
}

async function insertBalancedEntry(client, { shop_id, voucher_type, narration, reference_no, created_by, lines }) {
  const cleanLines = lines.filter(l => Number(l.amount || 0) > 0.004);
  if (!cleanLines.length) return null;

  const drSum = Number(cleanLines.filter(l => l.side === 'DEBIT').reduce((s, l) => s + Number(l.amount), 0).toFixed(2));
  const crSum = Number(cleanLines.filter(l => l.side === 'CREDIT').reduce((s, l) => s + Number(l.amount), 0).toFixed(2));
  if (Math.abs(drSum - crSum) > 0.02) {
    throw new Error('Journal imbalance for ' + reference_no + ': DR ' + drSum + ' != CR ' + crSum);
  }

  const dup = await client.query('SELECT id FROM journal_entries WHERE reference_no = $1 AND voucher_type = $2 LIMIT 1', [reference_no, voucher_type]);
  if (dup.rows[0]) return dup.rows[0];

  const acc = await ensureAccountIds(client);
  const voucherNo = 'AUTO-' + voucher_type.slice(0, 3) + '-' + Date.now().toString().slice(-6) + '-' + Math.floor(Math.random() * 90 + 10);
  const hdr = await client.query(
    'INSERT INTO journal_entries (shop_id, voucher_no, voucher_type, narration, reference_no, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [shop_id, voucherNo, voucher_type, narration, reference_no, created_by]
  );
  const entry = hdr.rows[0];

  for (const l of cleanLines) {
    const amt = Number(Number(l.amount).toFixed(2));
    await client.query(
      'INSERT INTO journal_lines (entry_id, account_id, debit, credit, memo) VALUES ($1,$2,$3,$4,$5)',
      [entry.id, acc[l.code], l.side === 'DEBIT' ? amt : 0, l.side === 'CREDIT' ? amt : 0, l.memo || '']
    );
  }
  return entry;
}

async function postOrderJournal(client, order, userId) {
  const paid = Number(order.paid_amount || 0);
  const due = Number(order.due_amount || 0);
  const tax = Number(order.cgst_amount || 0) + Number(order.sgst_amount || 0) + Number(order.igst_amount || 0);
  const netSales = Math.max(0, Number((Number(order.grand_total || 0) - tax).toFixed(2)));
  const payCode = String(order.payment_mode || 'CASH').toUpperCase() === 'CASH' ? '1010' : '1020';

  return insertBalancedEntry(client, {
    shop_id: order.shop_id,
    voucher_type: 'SALES',
    narration: 'Auto Sales Voucher - ' + order.invoice_no,
    reference_no: order.invoice_no,
    created_by: userId,
    lines: [
      { code: payCode, side: 'DEBIT', amount: paid, memo: 'Receipt (' + (order.payment_mode || 'CASH') + ')' },
      { code: '1100', side: 'DEBIT', amount: due, memo: 'Customer Credit Due' },
      { code: '4010', side: 'CREDIT', amount: netSales, memo: 'Net Sales' },
      { code: '2100', side: 'CREDIT', amount: tax, memo: 'Output GST' }
    ]
  });
}

async function postPurchaseJournal(client, purchase, userId) {
  const sub = Number(purchase.subtotal || 0);
  const gst = Number(purchase.gst_amount || 0);
  const paid = Number(purchase.paid_amount || 0);
  const due = Number(purchase.due_amount || 0);

  return insertBalancedEntry(client, {
    shop_id: purchase.shop_id,
    voucher_type: 'PURCHASE',
    narration: 'Auto Purchase Voucher - ' + purchase.purchase_no,
    reference_no: purchase.purchase_no,
    created_by: userId,
    lines: [
      { code: '1200', side: 'DEBIT', amount: sub, memo: 'Inventory Purchase' },
      { code: '2100', side: 'DEBIT', amount: gst, memo: 'Purchase GST' },
      { code: '1010', side: 'CREDIT', amount: paid, memo: 'Cash Paid to Vendor' },
      { code: '2010', side: 'CREDIT', amount: due, memo: 'Supplier Payable' }
    ]
  });
}

module.exports = { postOrderJournal, postPurchaseJournal };