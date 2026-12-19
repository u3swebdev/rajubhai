// Express + pg (Neon) transactional barcode scan handler (Stock In / Stock Out)
async function handleBarcodeScan(pool, { shopId, userId, code, mode, qty = 1, refType, refId }) {
  const cleanCode = String(code || '').trim();
  const scanMode = String(mode || '').trim().toUpperCase();
  const deltaQty = Number(qty);

  if (!shopId || !cleanCode || !Number.isFinite(deltaQty) || deltaQty <= 0) {
    return { ok: false, status: 400, error: 'Valid shopId, barcode, and positive quantity are required' };
  }
  if (!['IN', 'OUT'].includes(scanMode)) {
    return { ok: false, status: 400, error: 'Invalid scan mode (expected IN or OUT)' };
  }

  const client = await pool.connect();
  let inTx = false;
  try {
    await client.query('BEGIN');
    inTx = true;

    const prodRes = await client.query(
      `SELECT id, sku_barcode, stock_qty
       FROM products
       WHERE shop_id = $1
         AND sku_barcode = $2
         AND COALESCE(is_active, true) = true
         AND deleted_at IS NULL
       FOR UPDATE`,
      [shopId, cleanCode]
    );
    if (!prodRes.rows.length) {
      await client.query('ROLLBACK');
      inTx = false;
      return { ok: false, status: 404, error: 'Barcode/SKU not found in active shop inventory' };
    }

    const product = prodRes.rows[0];
    const currentQty = Number(product.stock_qty || 0);
    const nextQty = scanMode === 'IN' ? currentQty + deltaQty : currentQty - deltaQty;

    if (scanMode === 'OUT' && nextQty < 0) {
      await client.query('ROLLBACK');
      inTx = false;
      return { ok: false, status: 409, error: 'Insufficient stock for Stock Out scan' };
    }

    await client.query(
      `UPDATE products
       SET stock_qty = $1, updated_at = NOW()
       WHERE id = $2 AND shop_id = $3`,
      [nextQty, product.id, shopId]
    );

    await client.query(
      `INSERT INTO stock_movements
         (shop_id, product_id, barcode, movement_type, qty, balance_after, ref_type, ref_id, created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())`,
      [shopId, product.id, cleanCode, scanMode, deltaQty, nextQty, refType || 'SCAN', refId || null, userId || null]
    );

    await client.query('COMMIT');
    inTx = false;
    return { ok: true, status: 200, productId: product.id, mode: scanMode, qty: deltaQty, balanceAfter: nextQty };
  } catch (err) {
    if (inTx) {
      try { await client.query('ROLLBACK'); } catch (_) {}
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { handleBarcodeScan };