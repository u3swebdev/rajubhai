const http = require('http');

const PORT = Number(process.env.PORT || 4070);
const rawToken = String(process.env.SMOKE_TOKEN || '');
const token = rawToken.replace(/[^\x21-\x7E]/g, '').replace(/^Bearer\s+/i, '').trim();
const AUTH = token ? { Authorization: 'Bearer ' + token } : {};

function get(route) {
  return new Promise((resolve) => {
    const req = http.get(
      { hostname: '127.0.0.1', port: PORT, path: route, headers: AUTH, timeout: 6000 },
      (res) => {
        let len = 0;
        res.on('data', (c) => (len += c.length));
        res.on('end', () => resolve({ route, status: res.statusCode, bytes: len }));
      }
    );
    req.on('error', (err) => resolve({ route, status: 0, bytes: 0, error: err.message }));
  });
}

(async () => {
  const routes = [
    '/',
    '/api/shops',
    '/api/dashboard',
    '/api/customers',
    '/api/suppliers',
    '/api/products',
    '/api/metal-rates',
    '/api/orders',
    '/api/claims/repairs',
    '/api/exports/gst-summary',
    '/api/exports/ledger'
  ];
  const rows = await Promise.all(routes.map(get));
  console.table(rows);
})();
