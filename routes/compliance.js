const express = require('express');
const { pool } = require('../config/db');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

router.patch('/customers/:id/consent', authRequired, async (req, res) => {
  const { dpdp_consent, marketing_opt_in, dpdp_purpose, shop_id } = req.body;
  const consentVal = dpdp_consent !== undefined ? Boolean(dpdp_consent) : true;
  const mktVal = Boolean(marketing_opt_in);
  const purpose = dpdp_purpose || 'BILLING_AND_WARRANTY';

  const q = await pool.query(
    `UPDATE customers
     SET dpdp_consent = $1,
         dpdp_consent_at = NOW(),
         dpdp_purpose = $2,
         marketing_opt_in = $3,
         updated_at = NOW()
     WHERE id = $4 AND deleted_at IS NULL
     RETURNING id, full_name, dpdp_consent, dpdp_consent_at, dpdp_purpose, marketing_opt_in`,
    [consentVal, purpose, mktVal, req.params.id]
  );
  if (!q.rows[0]) return res.status(404).json({ error: 'Customer not found' });

  await pool.query(
    'INSERT INTO dpdp_audit_logs (shop_id, customer_id, action, purpose, actor_id) VALUES ($1,$2,$3,$4,$5)',
    [shop_id || q.rows[0].shop_id || null, req.params.id, 'CONSENT_UPDATE', purpose, req.user.id]
  );
  res.json(q.rows[0]);
});

router.post('/customers/:id/erasure', authRequired, requireRole('SUPERADMIN', 'CLIENT_OWNER'), async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cur = await client.query('SELECT id, shop_id FROM customers WHERE id=$1', [req.params.id]);
    if (!cur.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Customer not found' });
    }
    const maskedPhone = 'REDACTED-' + req.params.id.slice(0, 8);
    await client.query(
      `UPDATE customers
       SET full_name = 'Anonymized Customer',
           phone = $1,
           email = NULL,
           address = NULL,
           gst_number = NULL,
           notes = NULL,
           marketing_opt_in = FALSE,
           dpdp_consent = FALSE,
           is_anonymized = TRUE,
           erasure_requested_at = COALESCE(erasure_requested_at, NOW()),
           updated_at = NOW()
       WHERE id = $2`,
      [maskedPhone, req.params.id]
    );
    await client.query(
      'INSERT INTO dpdp_audit_logs (shop_id, customer_id, action, purpose, actor_id) VALUES ($1,$2,$3,$4,$5)',
      [cur.rows[0].shop_id, req.params.id, 'ANONYMIZED', 'DPDP_ERASURE_TAX_RETAINED', req.user.id]
    );
    await client.query('COMMIT');
    res.json({ ok: true, customer_id: req.params.id, anonymized: true });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

router.get('/gstr1-hsn.csv', authRequired, async (req, res) => {
  const { shop_id, from, to } = req.query;
  const params = [];
  const where = ['o.deleted_at IS NULL', "o.order_status <> 'CANCELLED'"];

  if (shop_id) {
    params.push(shop_id);
    where.push('o.shop_id = $' + params.length);
  }
  if (from) {
    params.push(from);
    where.push('o.order_date::date >= $' + params.length + '::date');
  }
  if (to) {
    params.push(to);
    where.push('o.order_date::date <= $' + params.length + '::date');
  }

  const sql = `
    SELECT
      COALESCE(NULLIF(TRIM(oi.hsn_code), ''), 'UNCLASSIFIED') AS hsn,
      MAX(oi.item_name) AS sample_desc,
      COALESCE(MAX(p.purity), 'NOS') AS uqc,
      oi.gst_percent,
      COALESCE(SUM(oi.qty), 0) AS total_qty,
      COALESCE(SUM(oi.line_total - oi.tax_amount), 0) AS taxable_value,
      COALESCE(SUM(CASE WHEN COALESCE(c.state_code, s.state_code, '21') = COALESCE(s.state_code, '21') THEN oi.tax_amount / 2 ELSE 0 END), 0) AS cgst,
      COALESCE(SUM(CASE WHEN COALESCE(c.state_code, s.state_code, '21') = COALESCE(s.state_code, '21') THEN oi.tax_amount / 2 ELSE 0 END), 0) AS sgst,
      COALESCE(SUM(CASE WHEN COALESCE(c.state_code, s.state_code, '21') <> COALESCE(s.state_code, '21') THEN oi.tax_amount ELSE 0 END), 0) AS igst,
      COALESCE(SUM(oi.line_total), 0) AS total_value
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN shops s ON s.id = o.shop_id
    LEFT JOIN customers c ON c.id = o.customer_id
    LEFT JOIN products p ON p.id = oi.product_id
    WHERE ${where.join(' AND ')}
    GROUP BY COALESCE(NULLIF(TRIM(oi.hsn_code), ''), 'UNCLASSIFIED'), oi.gst_percent
    ORDER BY hsn, oi.gst_percent
  `;

  const q = await pool.query(sql, params);
  const header = 'HSN,Description,UQC,GST_Percent,TotalQty,TaxableValue,CGST,SGST,IGST,TotalValue\n';
  const lines = q.rows.map(r => [
    csvCell(r.hsn),
    csvCell(r.sample_desc),
    csvCell(r.uqc),
    Number(r.gst_percent || 0).toFixed(2),
    Number(r.total_qty || 0).toFixed(2),
    Number(r.taxable_value || 0).toFixed(2),
    Number(r.cgst || 0).toFixed(2),
    Number(r.sgst || 0).toFixed(2),
    Number(r.igst || 0).toFixed(2),
    Number(r.total_value || 0).toFixed(2)
  ].join(','));

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="gstr1-hsn-summary.csv"');
  res.send(header + lines.join('\n'));
});

module.exports = router;