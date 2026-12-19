const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  keepAlive: true,
  connectionTimeoutMillis: 15000
});

module.exports = { pool };
pool.on('error', (err) => console.error('[PG POOL ERR]', err && err.message ? err.message : err));
