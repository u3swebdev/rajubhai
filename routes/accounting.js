const express = require('express');
const { pool } = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

function xmlEscape(v) {
  return String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function postJournal(client, { shop_id, voucher_type, narration, reference_no, created_by, lines }) {
  const sumDr = lines.reduce((a, l) => a + Number(l.debit || 0), 0);
  const sumCr = lines.reduce((a, l) => a + Number(l.credit || 0), 0);
  if (Math.abs(sumDr - sumCr) > 0.01) {
    throw new Error('Unbalanced journal entry: DR ' + sumDr + ' != CR ' + sumCr);
  }
  const voucherNo = 'JV-' + Date.now().toString().slice(-7);
  const hdr = await client.query(
    'INSERT INTO journal_entries (shop_id, voucher_no, voucher_type, narration, reference_no, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [shop_id, voucherNo, voucher_type, narration || '', reference_no || '', created_by]
  );
  const entry = hdr.rows[0];
  for (const l of lines) {
    const acc = await client.query('SELECT id FROM chart_of_accounts WHERE code=$1 LIMIT 1', [l.code]);
    if (!acc.rows[0]) throw new Error('Missing account code ' + l.code);
    await client.query(
      'INSERT INTO journal_lines (entry_id, account_id, debit, credit, memo) VALUES ($1,$2,$3,$4,$5)',
      [entry.id, acc.rows[0].id, Number(l.debit || 0), Number(l.credit || 0), l.memo || '']
    );
  }
  return entry;
}

router.get('/summary', authRequired, async (req, res) => {
  const shopId = req.query.shop_id;
  const expenses = await pool.query(
    'SELECT * FROM shop_expenses WHERE deleted_at IS NULL ' + (shopId ? 'AND shop_id=$1 ' : '') + 'ORDER BY expense_date DESC, created_at DESC LIMIT 100',
    shopId ? [shopId] : []
  );
  const trial = await pool.query(`
    SELECT c.code, c.name, c.account_type, c.normal_side,
           COALESCE(SUM(jl.debit),0) AS total_debit,
           COALESCE(SUM(jl.credit),0) AS total_credit
    FROM chart_of_accounts c
    LEFT JOIN journal_lines jl ON jl.account_id = c.id
    LEFT JOIN journal_entries je ON je.id = jl.entry_id
    WHERE c.is_active = TRUE
    GROUP BY c.id, c.code, c.name, c.account_type, c.normal_side
    ORDER BY c.code
  `);
  const journals = await pool.query(`
    SELECT je.id, je.voucher_no, je.voucher_date, je.voucher_type, je.narration, s.shop_code,
           COALESCE(SUM(jl.debit),0) AS debit_total, COALESCE(SUM(jl.credit),0) AS credit_total
    FROM journal_entries je
    JOIN shops s ON s.id = je.shop_id
    LEFT JOIN journal_lines jl ON jl.entry_id = je.id
    GROUP BY je.id, s.shop_code
    ORDER BY je.created_at DESC LIMIT 50
  `);
  res.json({ expenses: expenses.rows, trial_balance: trial.rows, journals: journals.rows });
});

router.post('/expenses', authRequired, async (req, res) => {
  const d = req.body;
  const amt = Number(d.amount || 0);
  const gst = Number(d.gst_amount || 0);
  const total = Number((amt + gst).toFixed(2));
  const expNo = 'EXP-' + Date.now().toString().slice(-6);
  const creditCode = d.payment_mode === 'CASH' ? '1010' : '1020';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lines = [
      { code: '5010', debit: amt, credit: 0, memo: d.category || 'Expense' },
      { code: creditCode, debit: 0, credit: total, memo: d.payment_mode || 'CASH' }
    ];
    if (gst > 0) lines.splice(1, 0, { code: '2100', debit: gst, credit: 0, memo: 'Input/Expense GST' });
    const jv = await postJournal(client, {
      shop_id: d.shop_id,
      voucher_type: 'EXPENSE',
      narration: (d.category || 'Expense') + (d.payee_name ? ' - ' + d.payee_name : ''),
      reference_no: expNo,
      created_by: req.user.id,
      lines
    });
    const ins = await client.query(
      'INSERT INTO shop_expenses (shop_id, expense_no, expense_date, category, payee_name, payment_mode, amount, gst_amount, notes, journal_entry_id, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *',
      [d.shop_id, expNo, d.expense_date || new Date().toISOString().slice(0, 10), d.category || 'General', d.payee_name || '', d.payment_mode || 'CASH', amt, gst, d.notes || '', jv.id, req.user.id]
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

router.post('/journals', authRequired, async (req, res) => {
  const { shop_id, voucher_type, narration, reference_no, debit_code, credit_code, amount } = req.body;
  const amt = Number(amount || 0);
  if (amt <= 0) return res.status(400).json({ error: 'Amount must be greater than 0' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const jv = await postJournal(client, {
      shop_id,
      voucher_type: voucher_type || 'JOURNAL',
      narration,
      reference_no,
      created_by: req.user.id,
      lines: [
        { code: debit_code, debit: amt, credit: 0, memo: narration || '' },
        { code: credit_code, debit: 0, credit: amt, memo: narration || '' }
      ]
    });
    await client.query('COMMIT');
    res.json(jv);
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: e.message });
  } finally {
    client.release();
  }
});

router.get('/export/csv', authRequired, async (req, res) => {
  const q = await pool.query(`
    SELECT je.voucher_no, je.voucher_date, s.shop_code, c.code AS acc_code, c.name AS acc_name, jl.debit, jl.credit, je.narration
    FROM journal_lines jl
    JOIN journal_entries je ON je.id = jl.entry_id
    JOIN chart_of_accounts c ON c.id = jl.account_id
    JOIN shops s ON s.id = je.shop_id
    ORDER BY je.voucher_date DESC, je.voucher_no
  `);
  const header = 'VoucherNo,Date,Shop,AccountCode,AccountName,Debit,Credit,Narration\n';
  const rows = q.rows.map(r =>
    [r.voucher_no, r.voucher_date.toISOString().slice(0, 10), r.shop_code, r.acc_code, '"' + String(r.acc_name).replace(/"/g, '""') + '"', r.debit, r.credit, '"' + String(r.narration || '').replace(/"/g, '""') + '"'].join(',')
  ).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="u3s-ledger-excel.csv"');
  res.send(header + rows);
});

router.get('/export/tally-xml', authRequired, async (req, res) => {
  const q = await pool.query(`
    SELECT je.id, je.voucher_no, je.voucher_date, je.voucher_type, je.narration, s.shop_name
    FROM journal_entries je JOIN shops s ON s.id = je.shop_id
    ORDER BY je.created_at DESC LIMIT 200
  `);
  const vouchers = [];
  for (const je of q.rows) {
    const linesQ = await pool.query(`
      SELECT c.name AS ledger_name, jl.debit, jl.credit
      FROM journal_lines jl JOIN chart_of_accounts c ON c.id = jl.account_id
      WHERE jl.entry_id = $1
    `, [je.id]);
    const ymd = String(je.voucher_date).slice(0, 10).replace(/-/g, '');
    const allLines = linesQ.rows.map(l => {
      const isDr = Number(l.debit) > 0;
      const amt = isDr ? -Number(l.debit) : Number(l.credit);
      return `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xmlEscape(l.ledger_name)}</LEDGERNAME><ISDEEMEDPOSITIVE>${isDr ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE><AMOUNT>${amt.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
    }).join('');
    vouchers.push(`<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="${xmlEscape(je.voucher_type)}" ACTION="Create"><DATE>${ymd}</DATE><VOUCHERNUMBER>${xmlEscape(je.voucher_no)}</VOUCHERNUMBER><NARRATION>${xmlEscape(je.narration)}</NARRATION>${allLines}</VOUCHER></TALLYMESSAGE>`);
  }
  const xml = `<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC><REQUESTDATA>${vouchers.join('')}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="u3s-tally-vouchers.xml"');
  res.send(xml);
});

module.exports = router;