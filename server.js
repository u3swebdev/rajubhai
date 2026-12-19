const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
require('dotenv').config();

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', require('./routes/api'));
app.use('/api/dispatch', require('./routes/dispatch'));
app.use('/api/claims', require('./routes/claims'));
app.use('/api/shifts', require('./routes/shifts'));
app.use('/api/accounting', require('./routes/accounting'));
app.use('/api/compliance', require('./routes/compliance'));
app.use('/api/vendors', require('./routes/vendors'));
app.use((req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const PORT = process.env.PORT || 4070;
app.listen(PORT, () => console.log('U3S Clean Dual-Shop ERP running at http://localhost:' + PORT));

/* U3S_POOL_HARDEN */
process.on('unhandledRejection', (err) => {
  console.error('[U3S unhandledRejection]', err && err.message ? err.message : err);
});
