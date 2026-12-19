const express = require('express');
const { pool } = require('../config/db');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/repairs', authRequired, async (req, res) => {
  const q = await pool.query(
    'SELECT r.*, c.full_name AS customer_name, c.phone AS customer_phone, s.shop_code FROM repair_tickets r JOIN customers c ON r.customer_id=c.id JOIN shops s ON r.shop_id=s.id WHERE r.deleted_at IS NULL ORDER BY r.created_at DESC LIMIT 100'
  );
  res.json(q.rows);
});

router.post('/repairs', authRequired, async (req, res) => {
  const d = req.body || {};
  const custId = (d.customer_id || d.customerId || '').toString().trim();
  if (!custId) {
    return res.status(400).json({ error: 'Please select a customer before creating a repair ticket.' });
  }
  const shopId = (d.shop_id || (req.user && req.user.shop_id) || '').toString().trim();
  if (!shopId) {
    return res.status(400).json({ error: 'Active shop_id is required.' });
  }
  const assignedTo =
    typeof d.assigned_to === 'string' && /^[0-9a-f-]{36}$/i.test(d.assigned_to.trim())
      ? d.assigned_to.trim()
      : null;

  const est = Number(d.estimated_cost || 0);
  const adv = Number(d.advance_paid || 0);
  const finalCharge = d.final_charge !== undefined ? Number(d.final_charge) : est;
  const due = Math.max(0, finalCharge - adv);
  const ticketNo = 'REP-' + Date.now().toString().slice(-6);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const q = await client.query(
      `INSERT INTO repair_tickets (
         shop_id, customer_id, ticket_no, item_category, item_description,
         damage_notes, gross_weight_g, estimated_cost, advance_paid,
         final_charge, due_amount, assigned_to, promised_date, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [
        shopId,
        custId,
        ticketNo,
        d.item_category || 'FRAME',
        d.item_description || '',
        d.damage_notes || null,
        d.gross_weight_g || null,
        est,
        adv,
        finalCharge,
        due,
        assignedTo,
        d.promised_date || null,
        req.user ? req.user.id : null
      ]
    );
    await client.query('COMMIT');
    res.status(201).json(q.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[POST /api/claims/repairs]', err);
    res.status(500).json({ error: 'Failed to create repair ticket.' });
  } finally {
    client.release();
  }
});

router.patch('/repairs/:id/status', authRequired, async (req, res) => {
  const { status, final_charge, advance_paid } = req.body;
  const cur = await pool.query('SELECT * FROM repair_tickets WHERE id=$1 AND deleted_at IS NULL', [req.params.id]);
  if (!cur.rows[0]) return res.status(404).json({ error: 'Repair ticket not found' });
  const row = cur.rows[0];
  const charge = final_charge !== undefined ? Number(final_charge) : Number(row.final_charge || row.estimated_cost || 0);
  const paid = advance_paid !== undefined ? Number(advance_paid) : Number(row.advance_paid || 0);
  const due = Math.max(0, charge - paid);
  const deliveredAt = status === 'DELIVERED' ? new Date() : row.delivered_at;
  const q = await pool.query(
    'UPDATE repair_tickets SET status=$1, final_charge=$2, advance_paid=$3, due_amount=$4, delivered_at=$5, updated_at=NOW() WHERE id=$6 RETURNING *',
    [status, charge, paid, due, deliveredAt, req.params.id]
  );
  res.json(q.rows[0]);
});

router.get('/claims', authRequired, async (req, res) => {
  const q = await pool.query(
    'SELECT w.*, c.full_name AS customer_name, c.phone AS customer_phone, s.shop_code FROM warranty_exchange_claims w JOIN customers c ON w.customer_id=c.id JOIN shops s ON w.shop_id=s.id WHERE w.deleted_at IS NULL ORDER BY w.created_at DESC LIMIT 100'
  );
  res.json(q.rows);
});

router.post('/claims', authRequired, async (req, res) => {
  const d = req.body;
  const wt = Number(d.exchange_weight_g || 0);
  const rate = Number(d.exchange_rate_per_g || 0);
  const credit = d.credit_issued !== undefined ? Number(d.credit_issued) : Number((wt * rate).toFixed(2));
  const claimNo = 'CLM-' + Date.now().toString().slice(-6);
  const q = await pool.query(
    'INSERT INTO warranty_exchange_claims (shop_id, order_id, customer_id, claim_no, claim_type, reason, warranty_expires_on, exchange_weight_g, exchange_rate_per_g, credit_issued, replacement_product_id, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *',
    [d.shop_id, d.order_id || null, d.customer_id, claimNo, d.claim_type, d.reason, d.warranty_expires_on || null, wt || null, rate || null, credit, d.replacement_product_id || null, req.user.id]
  );
  res.json(q.rows[0]);
});

router.patch('/claims/:id/approve', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  const { status, resolution_notes } = req.body;
  const nextStatus = ['APPROVED', 'REPLACED', 'REJECTED', 'CLOSED'].includes(status) ? status : 'APPROVED';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cur = await client.query('SELECT * FROM warranty_exchange_claims WHERE id=$1 AND deleted_at IS NULL', [req.params.id]);
    if (!cur.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Claim not found' }); }
    const clm = cur.rows[0];
    if (nextStatus === 'REPLACED' && clm.replacement_product_id) {
      await client.query('UPDATE products SET stock_qty = GREATEST(0, stock_qty - 1) WHERE id=$1', [clm.replacement_product_id]);
    }
    if ((nextStatus === 'APPROVED' || nextStatus === 'REPLACED') && Number(clm.credit_issued || 0) > 0) {
      await client.query('UPDATE customers SET current_credit_due = GREATEST(0, current_credit_due - $1) WHERE id=$2', [clm.credit_issued, clm.customer_id]);
    }
    const upd = await client.query(
      'UPDATE warranty_exchange_claims SET status=$1, resolution_notes=$2, approved_by=$3, updated_at=NOW() WHERE id=$4 RETURNING *',
      [nextStatus, resolution_notes || clm.resolution_notes || null, req.user.id, req.params.id]
    );
    await client.query('COMMIT');
    res.json(upd.rows[0]);
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ error: e.message }); } finally { client.release(); }
});

module.exports = router;