const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool } = require('./config/db');
require('dotenv').config();

async function run() {
  const sql = fs.readFileSync(path.join(__dirname, 'sql', '001_clean_schema.sql'), 'utf8');
  await pool.query(sql);

  const superHash = await bcrypt.hash(process.env.SUPERADMIN_PASS || 'pass123', 10);
  const ownerHash = await bcrypt.hash('owner123', 10);
  const cashierHash = await bcrypt.hash('cashier123', 10);

  const optShop = await pool.query("SELECT id FROM shops WHERE shop_code = 'OPTICAL' LIMIT 1");
  const optId = optShop.rows[0].id;

  await pool.query(
    'INSERT INTO users (shop_id, username, full_name, password_hash, role) VALUES (NULL, $1, $2, $3, $4)',
    [process.env.SUPERADMIN_USER || 'admin', 'Super Administrator', superHash, 'SUPERADMIN']
  );
  await pool.query(
    'INSERT INTO users (shop_id, username, full_name, password_hash, role) VALUES ($1, $2, $3, $4, $5), ($1, $6, $7, $8, $9)',
    [optId, 'owner', 'Shop Owner', ownerHash, 'CLIENT_OWNER', 'cashier', 'Counter Cashier', cashierHash, 'CASHIER']
  );
  console.log('Clean DB rebuild complete. Users: admin/pass123, owner/owner123, cashier/cashier123');
  process.exit(0);
}
run().catch(e => { console.error(e); process.exit(1); });