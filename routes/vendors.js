const express = require('express');
const { pool } = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

router.get('/ledger', authRequired, async (req, res) => {
  const { shop_id, supplier_id, entry_type } = req.query;
  const where = ['v.deleted_at IS NULL'];
  const params = [];
  if (shop_id) { params.push(shop_id); where.push('v.shop_id = $' + params.length); }
  if (supplier_id) { params.push(supplier_id); where.push('v.supplier_id = $' + params.length); }
  if (entry_type) { params.push(entry_type); where.push('v.entry_type = $' + params.length); }

  const rowsQ = await pool.query(`
    SELECT v.*, s.supplier_name, s.phone AS supplier_phone, s.current_payable
    FROM vendor_account_entries v
    JOIN suppliers s ON s.id = v.supplier_id
    WHERE ${where.join(' AND ')}
    ORDER BY v.entry_date DESC, v.created_at DESC
    LIMIT 200
  `, params);

  const sumQ = await pool.query(`
    SELECT
      COALESCE(SUM(CASE WHEN entry_type IN ('PO_BILL','DEBIT_ADJUSTMENT') THEN net_amount ELSE 0 END), 0) AS total_billed,
      COALESCE(SUM(CASE WHEN entry_type IN ('PAYMENT_OUT','ADVANCE_PAID') THEN net_amount ELSE 0 END), 0) AS total_paid,
      COALESCE(SUM(CASE WHEN entry_type IN ('CREDIT_NOTE','REFUND_RECEIVED') THEN net_amount ELSE 0 END), 0) AS total_credits_refunds
    FROM vendor_account_entries v
    WHERE ${where.join(' AND ')}
  `, params);

  res.json({ entries: rowsQ.rows, summary: sumQ.rows[0] });
});

router.post('/entry', authRequired, async (req, res) => {
  const d = req.body;
  const gross = Number(d.gross_amount || 0);
  const gst = Number(d.gst_amount || 0);
  const net = Number((gross + gst).toFixed(2));
  if (net <= 0) return res.status(400).json({ error: 'Amount must be greater than 0' });
  if (!d.supplier_id || !d.shop_id || !d.entry_type) {
    return res.status(400).json({ error: 'shop_id, supplier_id, and entry_type are required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const entryNo = 'VND-' + Date.now().toString().slice(-6);
    const cashOrBank = d.payment_mode === 'CASH' ? '1010' : '1020';

    // Determine payable delta: bills increase payable, payments/credits/refunds reduce payable
    let payableDelta = 0;
    let lines = [];
    if (d.entry_type === 'PO_BILL' || d.entry_type === 'DEBIT_ADJUSTMENT') {
      payableDelta = net;
      lines = [
        { code: '1200', dr: net, cr: 0, memo: d.particulars || d.entry_type },
        { code: '2010', dr: 0, cr: net, memo: 'Supplier Payable' }
      ];
    } else if (d.entry_type === 'PAYMENT_OUT' || d.entry_type === 'ADVANCE_PAID') {
      payableDelta = -net;
      lines = [
        { code: '2010', dr: net, cr: 0, memo: d.particulars || d.entry_type },
        { code: cashOrBank, dr: 0, cr: net, memo: d.payment_mode || 'BANK' }
      ];
    } else if (d.entry_type === 'CREDIT_NOTE') {
      payableDelta = -net;
      lines = [
        { code: '2010', dr: net, cr: 0, memo: 'Vendor Credit Note: ' + (d.particulars || '') },
        { code: '1200', dr: 0, cr: net, memo: 'Purchase Return / Credit' }
      ];
    } else if (d.entry_type === 'REFUND_RECEIVED') {
      payableDelta = -net;
      lines = [
        { code: cashOrBank, dr: net, cr: 0, memo: 'Vendor Refund Received' },
        { code: '2010', dr: 0, cr: net, memo: d.particulars || 'Refund' }
      ];
    }

    const voucherNo = 'JV-VND-' + Date.now().toString().slice(-6);
    const jvHdr = await client.query(
      'INSERT INTO journal_entries (shop_id, voucher_no, voucher_type, narration, reference_no, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [d.shop_id, voucherNo, 'VENDOR_' + d.entry_type, d.particulars || d.entry_type, d.reference_no || entryNo, req.user.id]
    );
    const jvId = jvHdr.rows[0].id;
    for (const l of lines) {
      const acc = await client.query('SELECT id FROM chart_of_accounts WHERE code=$1 LIMIT 1', [l.code]);
      if (acc.rows[0]) {
        await client.query(
          'INSERT INTO journal_lines (entry_id, account_id, debit, credit, memo) VALUES ($1,$2,$3,$4,$5)',
          [jvId, acc.rows[0].id, l.dr, l.cr, l.memo]
        );
      }
    }

    const ins = await client.query(
      `INSERT INTO vendor_account_entries
       (shop_id, supplier_id, entry_no, entry_date, entry_type, reference_no, payment_mode, gross_amount, gst_amount, net_amount, particulars, journal_entry_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [d.shop_id, d.supplier_id, entryNo, d.entry_date || new Date().toISOString().slice(0, 10), d.entry_type, d.reference_no || '', d.payment_mode || 'BANK', gross, gst, net, d.particulars || '', jvId, req.user.id]
    );

    await client.query(
      'UPDATE suppliers SET current_payable = GREATEST(0, current_payable + $1), updated_at = NOW() WHERE id = $2',
      [payableDelta, d.supplier_id]
    );

    await client.query('COMMIT');
    res.json(ins.rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: e.message });
  } finally {
    client.release();
  }
});

module.exports = router;