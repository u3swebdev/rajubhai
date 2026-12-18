const express = require('express');
const { pool } = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

router.get('/current', authRequired, async (req, res) => {
  const shopId = req.query.shop_id;
  if (!shopId) return res.status(400).json({ error: 'shop_id required' });
  const shiftQ = await pool.query(
    "SELECT * FROM cash_drawer_shifts WHERE shop_id=$1 AND status='OPEN' ORDER BY opened_at DESC LIMIT 1",
    [shopId]
  );
  const shift = shiftQ.rows[0] || null;
  const historyQ = await pool.query(
    'SELECT * FROM cash_drawer_shifts WHERE shop_id=$1 ORDER BY opened_at DESC LIMIT 15',
    [shopId]
  );
  let expenses = [];
  let totals = { cash_in: 0, digital_in: 0, expenses_out: 0, expected_cash: shift ? Number(shift.opening_cash || 0) : 0 };
  if (shift) {
    const expQ = await pool.query('SELECT * FROM cash_drawer_expenses WHERE shift_id=$1 ORDER BY created_at DESC', [shift.id]);
    expenses = expQ.rows;
    const payQ = await pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN payment_mode='CASH' THEN paid_amount ELSE 0 END),0) AS cash_in,
         COALESCE(SUM(CASE WHEN payment_mode<>'CASH' THEN paid_amount ELSE 0 END),0) AS digital_in
       FROM orders WHERE shop_id=$1 AND deleted_at IS NULL AND order_date >= $2`,
      [shopId, shift.opened_at]
    );
    const expSum = expenses.reduce((a, b) => a + Number(b.amount || 0), 0);
    const cashIn = Number(payQ.rows[0]?.cash_in || 0);
    const digitalIn = Number(payQ.rows[0]?.digital_in || 0);
    totals = {
      cash_in: cashIn,
      digital_in: digitalIn,
      expenses_out: expSum,
      expected_cash: Number((Number(shift.opening_cash || 0) + cashIn - expSum).toFixed(2))
    };
  }
  res.json({ shift, totals, expenses, history: historyQ.rows });
});

router.post('/open', authRequired, async (req, res) => {
  const { shop_id, opening_cash } = req.body;
  const existing = await pool.query("SELECT id FROM cash_drawer_shifts WHERE shop_id=$1 AND status='OPEN' LIMIT 1", [shop_id]);
  if (existing.rows[0]) return res.status(409).json({ error: 'A shift is already open for this shop' });
  const q = await pool.query(
    'INSERT INTO cash_drawer_shifts (shop_id, opened_by, opening_cash, status) VALUES ($1,$2,$3,$4) RETURNING *',
    [shop_id, req.user.id, Number(opening_cash || 0), 'OPEN']
  );
  res.json(q.rows[0]);
});

router.post('/expense', authRequired, async (req, res) => {
  const { shift_id, shop_id, category, amount, notes } = req.body;
  const q = await pool.query(
    'INSERT INTO cash_drawer_expenses (shift_id, shop_id, category, amount, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [shift_id, shop_id, category || 'SHOP_EXPENSE', Number(amount || 0), notes || '', req.user.id]
  );
  res.json(q.rows[0]);
});

router.post('/close', authRequired, async (req, res) => {
  const { shift_id, closing_cash, close_notes } = req.body;
  const sQ = await pool.query('SELECT * FROM cash_drawer_shifts WHERE id=$1 AND status=$2', [shift_id, 'OPEN']);
  const shift = sQ.rows[0];
  if (!shift) return res.status(404).json({ error: 'Open shift not found' });

  const payQ = await pool.query(
    `SELECT
       COALESCE(SUM(CASE WHEN payment_mode='CASH' THEN paid_amount ELSE 0 END),0) AS cash_in,
       COALESCE(SUM(CASE WHEN payment_mode<>'CASH' THEN paid_amount ELSE 0 END),0) AS digital_in
     FROM orders WHERE shop_id=$1 AND deleted_at IS NULL AND order_date >= $2`,
    [shift.shop_id, shift.opened_at]
  );
  const expQ = await pool.query('SELECT COALESCE(SUM(amount),0) AS exp_out FROM cash_drawer_expenses WHERE shift_id=$1', [shift.id]);
  const cashIn = Number(payQ.rows[0]?.cash_in || 0);
  const digitalIn = Number(payQ.rows[0]?.digital_in || 0);
  const expOut = Number(expQ.rows[0]?.exp_out || 0);
  const expected = Number((Number(shift.opening_cash || 0) + cashIn - expOut).toFixed(2));
  const closing = Number(closing_cash || 0);
  const variance = Number((closing - expected).toFixed(2));

  const upd = await pool.query(
    `UPDATE cash_drawer_shifts
     SET closed_by=$1, closing_cash=$2, expected_cash=$3, variance_amount=$4, cash_sales=$5, upi_card_sales=$6, total_expenses=$7, close_notes=$8, status='CLOSED', closed_at=NOW()
     WHERE id=$9 RETURNING *`,
    [req.user.id, closing, expected, variance, cashIn, digitalIn, expOut, close_notes || '', shift.id]
  );
  res.json(upd.rows[0]);
});

module.exports = router;