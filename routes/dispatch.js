const express = require('express');
const nodemailer = require('nodemailer');
const { pool } = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

function normalizeWaPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = '91' + digits.slice(1);
  if (digits.length === 10) digits = '91' + digits;
  return digits;
}


let mailer = null;
function getMailer() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  if (!mailer) {
    mailer = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: String(process.env.SMTP_SECURE || 'false') === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
  }
  return mailer;
}

router.post('/email', authRequired, async (req, res) => {
  const { order_id, to, subject, html } = req.body;
  const transport = getMailer();
  if (!transport) return res.status(400).json({ error: 'SMTP env vars not configured' });

  try {
    const info = await transport.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject: subject || 'Tax Invoice',
      html: html || '<p>Invoice attached.</p>'
    });
    if (order_id) {
      await pool.query(
        'INSERT INTO bill_dispatch_logs (order_id, channel, recipient, dispatched_by, status, provider_message_id) VALUES ($1,$2,$3,$4,$5,$6)',
        [order_id, 'EMAIL', to, req.user.id, 'SENT', info.messageId || '']
      );
    }
    res.json({ ok: true, messageId: info.messageId });
  } catch (err) {
    if (order_id) {
      await pool.query(
        'INSERT INTO bill_dispatch_logs (order_id, channel, recipient, dispatched_by, status, error_detail) VALUES ($1,$2,$3,$4,$5,$6)',
        [order_id, 'EMAIL', to, req.user.id, 'FAILED', err.message]
      );
    }
    res.status(502).json({ error: err.message });
  }
});

router.post('/whatsapp', authRequired, async (req, res) => {
  const { order_id, to, text, template_name, language_code, components } = req.body;
  const phoneId = process.env.WA_PHONE_NUMBER_ID;
  const token = process.env.WA_ACCESS_TOKEN;
  if (!phoneId || !token) return res.status(400).json({ error: 'WA_PHONE_NUMBER_ID or WA_ACCESS_TOKEN missing' });

  const digits = normalizeWaPhone(to);
  const version = process.env.WA_GRAPH_VERSION || 'v26.0';
  const payload = template_name
    ? {
        messaging_product: 'whatsapp',
        to: digits,
        type: 'template',
        template: { name: template_name, language: { code: language_code || 'en_US' }, components: components || [] }
      }
    : {
        messaging_product: 'whatsapp',
        to: digits,
        type: 'text',
        text: { body: text || 'Order update from shop.' }
      };

  try {
    const r = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error?.message || 'WhatsApp API error');
    const msgId = data.messages?.[0]?.id || '';
    if (order_id) {
      await pool.query(
        'INSERT INTO bill_dispatch_logs (order_id, channel, recipient, dispatched_by, status, provider_message_id) VALUES ($1,$2,$3,$4,$5,$6)',
        [order_id, 'WHATSAPP', digits, req.user.id, 'SENT', msgId]
      );
    }
    res.json({ ok: true, messageId: msgId });
  } catch (err) {
    if (order_id) {
      await pool.query(
        'INSERT INTO bill_dispatch_logs (order_id, channel, recipient, dispatched_by, status, error_detail) VALUES ($1,$2,$3,$4,$5,$6)',
        [order_id, 'WHATSAPP', digits, req.user.id, 'FAILED', err.message]
      );
    }
    res.status(502).json({ error: err.message });
  }
});

module.exports = router;