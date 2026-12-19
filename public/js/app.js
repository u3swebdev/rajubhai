(function installErpErrorBanner() {
  function showBanner(source, line, col, msg) {
    var el = document.getElementById("erpErrorBanner");
    if (!el) {
      el = document.createElement("div");
      el.id = "erpErrorBanner";
      el.style.cssText = "position:fixed;top:10px;right:10px;left:10px;z-index:9999;background:#7f1d1d;color:#fef2f2;border:1px solid #fca5a5;border-radius:10px;padding:10px 14px;font:12.5px/1.4 Consolas,monospace;display:flex;gap:12px;align-items:flex-start;justify-content:space-between;box-shadow:0 10px 25px rgba(0,0,0,.35);";
      var body = document.createElement("div");
      body.id = "erpErrorBannerText";
      body.style.cssText = "word-break:break-word;flex:1;";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Dismiss";
      btn.style.cssText = "background:#fef2f2;color:#7f1d1d;border:0;border-radius:6px;padding:4px 10px;font-weight:700;cursor:pointer;flex-shrink:0;";
      btn.onclick = function () { el.style.display = "none"; };
      el.appendChild(body);
      el.appendChild(btn);
      (document.body || document.documentElement).appendChild(el);
    }
    var txt = document.getElementById("erpErrorBannerText");
    var loc = (source || "app.js") + ":" + (line || 0) + ":" + (col || 0);
    if (txt) txt.textContent = "[ERP Error] " + loc + " -> " + String(msg || "Unknown error");
    el.style.display = "flex";
  }
  window.addEventListener("error", function (ev) {
    showBanner(ev.filename, ev.lineno, ev.colno, ev.message || (ev.error && ev.error.message));
  });
  window.addEventListener("unhandledrejection", function (ev) {
    var r = ev.reason;
    showBanner("promise", 0, 0, (r && (r.stack || r.message)) || r);
  });
})();

function waBadgeHtml(status) {
  const st = String(status || '').toUpperCase();
  if (!st) return '<span class="wa-badge">NONE</span>';
  const cls = st === 'READ' ? 'wa-read' : st === 'DELIVERED' ? 'wa-delivered' : st === 'FAILED' ? 'wa-failed' : 'wa-sent';
  return '<span class="wa-badge ' + cls + '">' + st + '</span>';
}
window.waBadgeHtml = waBadgeHtml;

const $ = (id) => document.getElementById(id);
let token = localStorage.getItem('u3s_token') || '';
let me = (() => { try { return JSON.parse(localStorage.getItem('u3s_user') || 'null'); } catch (_) { return null; } })();
let scope = localStorage.getItem('u3s_scope') || 'BOTH';
let shops = [], products = [], customers = [], suppliers = [], billItems = [], activeBill = null;

function isSuperAdmin() {
  return String((me && me.role) || '').toUpperCase() === 'SUPERADMIN';
}

function applyShopTheme(shop) {
  const s = shop || getShop();
  const label = ((s && (s.shop_code || s.shop_name)) || scope || '').toLowerCase();
  const theme = /jewel|jwl|gold|silver|ornament/.test(label) ? 'jewellery' : 'optical';
  document.documentElement.setAttribute('data-shop-theme', theme);
}

async function api(url, opts = {}) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
  if (token) headers.Authorization = 'Bearer ' + token;
  if (opts.body instanceof FormData) delete headers['Content-Type'];
  const res = await fetch('/api' + url, { ...opts, headers });
  if (res.status === 401) { logout(); throw new Error('Unauthorized'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !data.error) data.error = 'HTTP ' + res.status;
  return data;
}

function logout() {
  ['u3s_token', 'u3s_user', 'u3s_scope'].forEach((k) => localStorage.removeItem(k));
  location.reload();
}

const themeBtn = $('themeBtn') || $('themeBtn');
if (themeBtn) {
  themeBtn.onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('u3s_theme', next);
  };
}
if ($('logoutBtn')) $('logoutBtn').onclick = logout;

const savedTheme = localStorage.getItem('u3s_theme') || 'light';
document.documentElement.dataset.theme = savedTheme;

const loginForm = $('loginForm');
if (loginForm) {
  loginForm.onsubmit = async (e) => {
    e.preventDefault();
    scope = ($('loginScope') && $('loginScope').value) || 'BOTH';
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: ($('loginUser') && $('loginUser').value) || '',
        password: ($('loginPass') && $('loginPass').value) || '',
        shop_scope: scope
      })
    });
    if (data.error) return alert(data.error);
    token = data.token;
    me = data.user;
    scope = (data.user && data.user.shop_scope) || scope;
    localStorage.setItem('u3s_token', token);
    localStorage.setItem('u3s_user', JSON.stringify(me));
    localStorage.setItem('u3s_scope', scope);
    initApp();
  };
}

function getShop() {
  const sel = $('activeShopSelect') || $('shopSelect');
  if (!sel) return shops[0] || null;
  return shops.find((s) => String(s.id) === String(sel.value)) || shops[0] || null;
}
function getShopId() {
  const s = getShop();
  return s ? s.id : null;
}

function applyScope() {
  const s = getShop();
  const code = (s && s.shop_code) || (scope === 'BOTH' ? 'OPTICAL' : scope);
  const isOpt = code === 'OPTICAL';
  const isJwl = code === 'JEWELRY';
  applyShopTheme(s);

  if ($('rxCard')) $('rxCard').style.display = isOpt ? 'block' : 'none';
  if ($('navCustomers')) $('navCustomers').textContent = isOpt ? 'Clients & Rx' : 'Clients';
  if ($('metalRatesCard')) $('metalRatesCard').style.display = isJwl ? 'block' : 'none';
  if ($('exchangeWrap')) $('exchangeWrap').style.display = isJwl ? 'block' : 'none';
  if ($('itemWt')) $('itemWt').style.display = isJwl ? 'block' : 'none';
  if ($('itemMaking')) $('itemMaking').style.display = isJwl ? 'block' : 'none';

  document.querySelectorAll('#billStatus option[data-shop]').forEach((o) => {
    o.hidden = o.dataset.shop !== code;
  });
  const cat = $('prodCat');
  if (cat) {
    Array.from(cat.options).forEach((o) => {
      o.hidden = Boolean(o.dataset.shop && o.dataset.shop !== code);
    });
    const first = Array.from(cat.options).find((o) => !o.hidden);
    if (first) cat.value = first.value;
  }
}

function syncCfg() {
  const s = getShop();
  if (!s) return;
  if ($('sideShopName')) $('sideShopName').textContent = s.shop_name || '';
  const logo = $('sideLogo');
  if (logo) {
    if (s.logo_url) { logo.src = s.logo_url; logo.style.display = 'block'; }
    else { logo.style.display = 'none'; }
  }
  if ($('cfgName')) $('cfgName').value = s.shop_name || '';
  if ($('cfgTagline')) $('cfgTagline').value = s.tagline || '';
  if ($('cfgGst')) $('cfgGst').value = s.gst_number || s.gstin || '';
  if ($('cfgPhone')) $('cfgPhone').value = s.phone || '';
  if ($('cfgAddr')) $('cfgAddr').value = s.address || '';
  if ($('cfgPrefix')) $('cfgPrefix').value = s.invoice_prefix || '';
  if ($('cfgFormat')) $('cfgFormat').value = s.default_print_format || 'A4';

  if ($('saShopName')) $('saShopName').value = s.shop_name || '';
  if ($('saShopGst')) $('saShopGst').value = s.gstin || s.gst_number || '';
  if ($('saShopPhone')) $('saShopPhone').value = s.phone || '';
  if ($('saShopAddress')) $('saShopAddress').value = s.address || '';
}

function mountTopNav() {
  const main = document.querySelector('main') || document.querySelector('.main-content');
  if (!main) return;
  let bar = $('topNavBar');
  if (!bar) {
    bar = document.createElement('nav');
    bar.id = 'topNavBar';
    bar.className = 'erp-exec-bar no-print';
    bar.innerHTML = '<div class="erp-exec-tabs"></div><div class="erp-exec-meta"></div>';
    main.prepend(bar);
  }
  const tabs = bar.querySelector('.erp-exec-tabs');
  const meta = bar.querySelector('.erp-exec-meta');
  const navBtns = Array.from(document.querySelectorAll('.nav-btn')).filter((b) => !b.closest('.modal-backdrop, .modal'));
  if (navBtns.length && tabs.children.length === 0) {
    navBtns.forEach((b) => tabs.appendChild(b));
  }
  const sel = $('activeShopSelect') || $('shopSelect');
  if (sel && !meta.contains(sel)) meta.appendChild(sel);
  if (themeBtn && !meta.contains(themeBtn)) meta.appendChild(themeBtn);
  if ($('logoutBtn') && !meta.contains($('logoutBtn'))) meta.appendChild($('logoutBtn'));

  const navSa = $('navSuperadmin');
  if (navSa) navSa.style.display = isSuperAdmin() ? '' : 'none';
}

document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.tab-panel, section[id^="tab-"]').forEach((p) => { p.style.display = 'none'; });
    const panel = $('tab-' + btn.dataset.tab);
    if (panel) panel.style.display = 'block';
    if ($('pageTitle')) $('pageTitle').textContent = btn.textContent;
    if (btn.dataset.tab === 'superadmin' && isSuperAdmin()) loadSuperadminUsers();
  };
});

async function loadSuperadminUsers() {
  if (!isSuperAdmin()) return;
  const sel = $('saUserSelect');
  const res = await api('/admin/users').catch(() => null);
  const list = Array.isArray(res) ? res : (Array.isArray(res && res.users) ? res.users : []);
  if ($('usersTable') && list.length) {
    $('usersTable').innerHTML = '<table><thead><tr><th>User</th><th>Role</th><th>Status</th></tr></thead><tbody>' +
      list.map((u) => '<tr><td>' + u.username + '</td><td>' + u.role + '</td><td>' + (u.is_active === false ? 'INACTIVE' : 'ACTIVE') + '</td></tr>').join('') +
      '</tbody></table>';
  }
  if (sel) {
    const prev = sel.value;
    sel.innerHTML = '<option value="">Select User</option>' + list.map((u) =>
      '<option value="' + u.id + '" data-username="' + (u.username || '') + '">' + u.username + ' (' + u.role + ')</option>'
    ).join('');
    if (prev) sel.value = prev;
    sel.onchange = () => {
      const opt = sel.options[sel.selectedIndex];
      if (opt && opt.dataset.username && $('saNewUsername')) $('saNewUsername').value = opt.dataset.username;
    };
  }
}

async function initApp() {
  document.body.classList.remove('erp-logged-out');
  if ($('loginView')) $('loginView').style.display = 'none';
  if ($('appShell')) $('appShell').style.display = 'flex';
  mountTopNav();

  if ($('userBadge') && me) $('userBadge').textContent = (me.full_name || me.username) + ' (' + me.role + ' | ' + scope + ')';
  if ($('sideRole') && me) $('sideRole').textContent = me.role + ' - ' + scope;

  const shopsRes = await api('/shops').catch(() => []);
  shops = Array.isArray(shopsRes) ? shopsRes : (Array.isArray(shopsRes && shopsRes.shops) ? shopsRes.shops : []);
  const allowed = scope === 'BOTH' ? shops : shops.filter((s) => s.shop_code === scope);
  const sel = $('activeShopSelect') || $('shopSelect');
  if (sel) {
    sel.innerHTML = allowed.map((s) => '<option value="' + s.id + '">' + s.shop_name + (s.shop_code ? ' (' + s.shop_code + ')' : '') + '</option>').join('');
    sel.disabled = allowed.length <= 1;
    if (allowed[0]) sel.value = allowed[0].id;
    sel.onchange = () => { applyScope(); syncCfg(); loadAll(); };
  }
  applyScope();
  syncCfg();
  await loadAll();
  if (isSuperAdmin()) await loadSuperadminUsers();
}

async function loadAll() {
  const s = getShop();
  const [kpi, ordersAll, custs, supps, prodsAll, rates] = await Promise.all([
    api('/dashboard').catch(() => ({ total_sales: 0, customer_credit_due: 0, supplier_payable: 0, pending_deliveries: 0 })),
    api('/orders').catch(() => []),
    api('/customers').catch(() => []),
    api('/suppliers').catch(() => []),
    api('/products').catch(() => []),
    api('/metal-rates').catch(() => [])
  ]);
  customers = Array.isArray(custs) ? custs : [];
  suppliers = Array.isArray(supps) ? supps : [];
  const pArr = Array.isArray(prodsAll) ? prodsAll : [];
  const oArr = Array.isArray(ordersAll) ? ordersAll : [];
  products = scope === 'BOTH' ? pArr : pArr.filter((p) => p.shop_id === (s && s.id));
  const orders = scope === 'BOTH' ? oArr : oArr.filter((o) => o.shop_code === (s && s.shop_code));

  if ($('kpiGrid')) {
    $('kpiGrid').innerHTML =
      '<div class="card"><div style="color:var(--muted);font-size:12px;">Total Sales</div><div style="font-size:22px;font-weight:700;">Rs ' + Number(kpi.total_sales || 0).toFixed(2) + '</div></div>' +
      '<div class="card"><div style="color:var(--muted);font-size:12px;">Customer Udhaar Due</div><div style="font-size:22px;font-weight:700;">Rs ' + Number(kpi.customer_credit_due || 0).toFixed(2) + '</div></div>' +
      '<div class="card"><div style="color:var(--muted);font-size:12px;">Supplier Payable</div><div style="font-size:22px;font-weight:700;">Rs ' + Number(kpi.supplier_payable || 0).toFixed(2) + '</div></div>' +
      '<div class="card"><div style="color:var(--muted);font-size:12px;">Pending Lab / Delivery</div><div style="font-size:22px;font-weight:700;">' + Number(kpi.pending_deliveries || 0) + '</div></div>';
  }

  const ordHtml = '<table><thead><tr><th>Invoice</th><th>Shop</th><th>Customer</th><th>Status</th><th>WA Status</th><th>Total</th><th>Due</th><th>Bill</th></tr></thead><tbody>' +
    orders.map((o) => '<tr><td>' + o.invoice_no + '</td><td>' + o.shop_code + '</td><td>' + o.customer_name + '</td><td>' + o.order_status + '</td><td>' + waBadgeHtml(o.wa_status) + '</td><td>Rs ' + Number(o.grand_total || 0).toFixed(2) + '</td><td>Rs ' + Number(o.due_amount || 0).toFixed(2) + '</td><td><button class="btn secondary" onclick="openOrderDrawer(\'' + o.id + '\')">Details</button> <button class="btn secondary" onclick="openBill(\'' + o.id + '\')">Open</button></td></tr>').join('') +
    '</tbody></table>';
  if ($('recentOrdersTable')) $('recentOrdersTable').innerHTML = ordHtml;
  if ($('ordersList')) $('ordersList').innerHTML = ordHtml;
  if ($('billCustomer')) $('billCustomer').innerHTML = customers.map((c) => '<option value="' + c.id + '">' + c.full_name + ' (' + c.phone + ')</option>').join('');
  if ($('rxCustomer')) $('rxCustomer').innerHTML = customers.map((c) => '<option value="' + c.id + '">' + c.full_name + '</option>').join('');
  if ($('pickProduct')) $('pickProduct').innerHTML = '<option value="">-- Custom Item --</option>' + products.map((p) => '<option value="' + p.id + '">' + p.name + ' (Rs ' + p.sale_price + ')</option>').join('');
  if ($('poSupplier')) $('poSupplier').innerHTML = suppliers.map((x) => '<option value="' + x.id + '">' + x.supplier_name + '</option>').join('');
  if ($('customersTable')) $('customersTable').innerHTML = '<table><thead><tr><th>Name</th><th>Phone</th><th>Credit Due</th><th>DPDP</th></tr></thead><tbody>' + customers.map((c) => '<tr><td>' + c.full_name + '</td><td>' + c.phone + '</td><td>Rs ' + Number(c.current_credit_due || 0).toFixed(2) + '</td><td>' + (c.is_anonymized ? 'ANON' : (c.dpdp_consent === false ? 'OPT-OUT' : 'OK')) + '</td></tr>').join('') + '</tbody></table>';
  if ($('productsTable')) $('productsTable').innerHTML = '<table><thead><tr><th>SKU</th><th>Name</th><th>Category</th><th>GST</th><th>Sale</th><th>Stock</th></tr></thead><tbody>' + products.map((p) => '<tr><td>' + p.sku_barcode + '</td><td>' + p.name + '</td><td>' + p.category + '</td><td>' + p.gst_percent + '%</td><td>Rs ' + p.sale_price + '</td><td>' + p.stock_qty + '</td></tr>').join('') + '</tbody></table>';
  if ($('suppliersTable')) $('suppliersTable').innerHTML = '<table><thead><tr><th>Supplier</th><th>Phone</th><th>Payable</th></tr></thead><tbody>' + suppliers.map((x) => '<tr><td>' + x.supplier_name + '</td><td>' + (x.phone || '') + '</td><td>Rs ' + Number(x.current_payable || 0).toFixed(2) + '</td></tr>').join('') + '</tbody></table>';
  if ($('ratesList')) $('ratesList').innerHTML = (Array.isArray(rates) ? rates : []).map((r) => '<div>' + r.metal_type + ': <b>Rs ' + r.rate_per_gram + '/g</b></div>').join('');
  syncLedger();
}

function syncLedger() {
  if (!$('ledPartyType') || !$('ledPartyId')) return;
  const list = $('ledPartyType').value === 'CUSTOMER' ? customers : suppliers;
  $('ledPartyId').innerHTML = list.map((x) => '<option value="' + x.id + '">' + (x.full_name || x.supplier_name) + '</option>').join('');
}
if ($('ledPartyType')) $('ledPartyType').onchange = syncLedger;

window.openOrderDrawer = async (id) => {
  const r = await api('/orders/' + id);
  alert((r.order && r.order.invoice_no || id) + ' | Total: Rs ' + Number((r.order && r.order.grand_total) || 0).toFixed(2) + ' | Due: Rs ' + Number((r.order && r.order.due_amount) || 0).toFixed(2));
};

function renderPaperExtras(fmt) {
  const paper = $('billPaper');
  if (!paper) return;
  paper.querySelectorAll('.bill-90mm-summary, .bill-sign-block').forEach((el) => el.remove());
  paper.querySelectorAll('[data-hidden-by-90mm="1"]').forEach((el) => {
    el.style.display = '';
    el.removeAttribute('data-hidden-by-90mm');
  });

  if (fmt === '90MM') {
    const candidates = Array.from(paper.querySelectorAll('div, p')).filter((el) => {
      if (el === paper || el.querySelector('table')) return false;
      const t = (el.textContent || '').trim();
      if (!t || /GSTIN|TAX INVOICE|INVOICE No|Date:|Customer:/i.test(t)) return false;
      return t.includes('|') && /(CGST|SGST|IGST|Grand Total|Paid|Due|Disc|Exch)/i.test(t);
    });
    if (candidates.length) {
      const box = document.createElement('div');
      box.className = 'bill-90mm-summary';
      candidates.forEach((el) => {
        const parts = (el.textContent || '').split('|').map((s) => s.trim()).filter(Boolean);
        parts.forEach((part) => {
          const row = document.createElement('div');
          row.className = 'bill-90mm-row' + (/grand total/i.test(part) ? ' grand' : '');
          const idx = part.lastIndexOf(':');
          if (idx > 0) {
            row.innerHTML = '<span>' + part.slice(0, idx) + '</span><b>' + part.slice(idx + 1).trim() + '</b>';
          } else {
            row.textContent = part;
          }
          box.appendChild(row);
        });
        el.setAttribute('data-hidden-by-90mm', '1');
        el.style.display = 'none';
      });
      paper.appendChild(box);
    }
  } else {
    const shopTitle = ((activeBill && activeBill.order && activeBill.order.shop_name) || 'U3S Business Solutions');
    const block = document.createElement('div');
    block.className = 'bill-sign-block';
    block.innerHTML =
      '<div><div><b>Bank &amp; UPI Payment Details</b></div><div>UPI ID: pay-u3s@okaxis</div><div>Jurisdiction: Odisha, India</div></div>' +
      '<div class="bill-sign-box"><div><b>For ' + shopTitle.replace(/</g, '&lt;') + '</b></div><div style="color:#475569;">Authorised Signatory / Seal</div></div>';
    paper.appendChild(block);
  }
}

window.openBill = async (id) => {
  const data = await api('/orders/' + id);
  activeBill = data;
  const rawOrder = data.order || {};
  const liveShop = (Array.isArray(shops) ? shops.find((s) => String(s.id) === String(rawOrder.shop_id)) : null) || {};
  const o = Object.assign({}, rawOrder, {
    shop_name: liveShop.shop_name || rawOrder.shop_name || '',
    shop_gst: liveShop.gstin || liveShop.gst_number || rawOrder.shop_gst || rawOrder.gstin || '-',
    shop_phone: liveShop.phone || rawOrder.shop_phone || '',
    shop_address: liveShop.address || rawOrder.shop_address || '',
    tagline: liveShop.tagline || rawOrder.tagline || ''
  });
  const fmt = o.print_format || 'A4';
  const paper = $('billPaper');
  if (!paper) return;
  paper.className = 'bill-paper p-' + fmt;
  if ($('modalFormat')) $('modalFormat').value = fmt;
  paper.innerHTML =
    '<div style="display:flex;justify-content:space-between;border-bottom:1px solid #ccc;padding-bottom:8px;">' +
      '<div><b>' + (o.shop_name || '') + '</b><br/>GSTIN: ' + (o.shop_gst || o.gstin || '-') + ' | ' + (o.shop_phone || '') + '<br/>' + (o.shop_address || '') + '</div>' +
      '<div style="text-align:right;"><b>TAX INVOICE</b><br/>No: ' + (o.invoice_no || '') + '<br/>Date: ' + (o.order_date ? new Date(o.order_date).toLocaleDateString() : '') + '</div>' +
    '</div>' +
    '<div style="margin:8px 0;"><b>Customer:</b> ' + (o.customer_name || '') + ' (' + (o.customer_phone || '') + ')</div>' +
    '<table style="color:#111;"><thead><tr><th>Item</th><th>HSN</th><th>Qty</th><th>Rate</th><th>GST%</th><th>Total</th></tr></thead><tbody>' +
    (data.items || []).map((i) => '<tr><td>' + i.item_name + '</td><td>' + (i.hsn_code || '') + '</td><td>' + i.qty + '</td><td>' + i.unit_price + '</td><td>' + i.gst_percent + '%</td><td>' + i.line_total + '</td></tr>').join('') +
    '</tbody></table>' +
    '<div style="text-align:right;margin-top:8px;">CGST: Rs ' + (o.cgst_amount || 0) + ' | SGST: Rs ' + (o.sgst_amount || 0) + '<br/>Disc: Rs ' + (o.discount_amount || 0) + ' | Exch: Rs ' + (o.old_exchange_amount || 0) + '<br/><b>Grand Total: Rs ' + (o.grand_total || 0) + '</b><br/>Paid: Rs ' + (o.paid_amount || 0) + ' | Due: Rs ' + (o.due_amount || 0) + '</div>';
  renderPaperExtras(fmt);
  if ($('billModal')) $('billModal').classList.add('open');
};

if ($('modalFormat')) {
  $('modalFormat').onchange = (e) => {
    const fmt = e.target.value;
    if ($('billPaper')) $('billPaper').className = 'bill-paper p-' + fmt;
    renderPaperExtras(fmt);
  };
}
if ($('closeModalBtn')) $('closeModalBtn').onclick = () => $('billModal') && $('billModal').classList.remove('open');

if ($('saveShopProfileBtn')) {
  $('saveShopProfileBtn').onclick = async () => {
    const sid = getShopId();
    if (!sid) return alert('No active shop');
    const res = await api('/shops/' + sid + '/profile', {
      method: 'PUT',
      body: JSON.stringify({
        shop_name: ($('saShopName') && $('saShopName').value || '').trim(),
        gstin: ($('saShopGst') && $('saShopGst').value || '').trim(),
        phone: ($('saShopPhone') && $('saShopPhone').value || '').trim(),
        address: ($('saShopAddress') && $('saShopAddress').value || '').trim()
      })
    });
    if (res.error) return alert(res.error);
    await initApp();
    alert('Shop profile updated.');
  };
}

if ($('saveClientCredsBtn')) {
  $('saveClientCredsBtn').onclick = async () => {
    const userId = $('saUserSelect') && $('saUserSelect').value;
    const username = ($('saNewUsername') && $('saNewUsername').value || '').trim();
    const password = ($('saNewPassword') && $('saNewPassword').value) || '';
    if (!userId || !username) return alert('Select a user and username.');
    const res = await api('/admin/users/' + userId + '/credentials', {
      method: 'PUT',
      body: JSON.stringify({ username, password: password || undefined })
    });
    if (res.error) return alert(res.error);
    if ($('saNewPassword')) $('saNewPassword').value = '';
    await loadSuperadminUsers();
    alert('Credentials updated.');
  };
}

document.addEventListener('DOMContentLoaded', () => {
  if (token && me) {
    initApp().catch(() => {
      document.body.classList.add('erp-logged-out');
    });
  } else {
    document.body.classList.add('erp-logged-out');
  }
});

(function wireCreateUserFix() {
  const btn = document.getElementById('createUserBtn');
  if (!btn || btn.dataset.wiredCreateFix) return;
  btn.dataset.wiredCreateFix = '1';
  btn.onclick = async () => {
    const uEl = document.getElementById('newUser');
    const nEl = document.getElementById('newUserName');
    const pEl = document.getElementById('newUserPass');
    const rEl = document.getElementById('newUserRole');
    const username = (uEl && uEl.value || '').trim();
    const full_name = (nEl && nEl.value || username).trim();
    const password = (pEl && pEl.value) || '';
    const role = (rEl && rEl.value) || 'CLIENT_OWNER';
    if (!username || !password) return alert('Enter username and password.');
    const shopId = typeof getShopId === 'function' ? getShopId() : null;
    const res = await api('/users', {
      method: 'POST',
      body: JSON.stringify({ username, full_name, password, role, shop_id: shopId })
    });
    if (res && res.error) return alert(res.error);
    if (uEl) uEl.value = '';
    if (nEl) nEl.value = '';
    if (pEl) pEl.value = '';
    if (typeof loadSuperadminUsers === 'function') await loadSuperadminUsers();
    alert('User created: ' + ((res && res.user && res.user.username) || username));
  };
})();

(function wireSaveBrandingFix() {
  const btn = document.getElementById('saveShopCfgBtn');
  if (!btn || btn.dataset.wiredBrandingFix) return;
  btn.dataset.wiredBrandingFix = '1';
  btn.onclick = async () => {
    const sid = typeof getShopId === 'function' ? getShopId() : null;
    if (!sid) return alert('No active shop selected.');
    const g = (id) => {
      const el = document.getElementById(id);
      return el ? String(el.value || '').trim() : '';
    };
    const payload = {
      shop_name: g('cfgName'),
      tagline: g('cfgTagline'),
      gstin: g('cfgGst'),
      gst_number: g('cfgGst'),
      phone: g('cfgPhone'),
      address: g('cfgAddr'),
      invoice_prefix: g('cfgPrefix'),
      default_print_format: g('cfgFormat') || 'A4'
    };
    let res = await api('/shops/' + sid + '/profile', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }).catch((e) => ({ error: e.message }));

    if (res && res.error && /404|not found/i.test(String(res.error))) {
      res = await api('/shops/' + sid, {
        method: 'PUT',
        body: JSON.stringify(payload)
      }).catch((e) => ({ error: e.message }));
    }

    if (res && res.error) return alert('Save failed: ' + res.error);
    if (typeof initApp === 'function') await initApp();
    alert('Shop branding saved.');
  };
})();

(function wireSaveBrandingAllShops() {
  const btn = document.getElementById('saveShopCfgBtn');
  if (!btn) return;
  btn.dataset.wiredAllShops = '1';
  btn.onclick = async () => {
    const g = (id) => {
      const el = document.getElementById(id);
      return el ? String(el.value || '').trim() : '';
    };
    const applyAll = Boolean(document.getElementById('cfgApplyAllShops')?.checked);
    const sid = typeof getShopId === 'function' ? getShopId() : null;
    const allShops = Array.isArray(shops) ? shops : [];
    const targets = applyAll ? allShops.map((s) => s.id) : (sid ? [sid] : []);
    if (!targets.length) return alert('No active shop selected.');

    const gstVal = g('cfgGst');
    const fullPayload = {
      shop_name: g('cfgName'),
      tagline: g('cfgTagline'),
      gstin: gstVal,
      gst_number: gstVal,
      phone: g('cfgPhone'),
      address: g('cfgAddr'),
      invoice_prefix: g('cfgPrefix'),
      default_print_format: g('cfgFormat') || 'A4'
    };

    if (applyAll && targets.length > 1) {
      const ok = confirm(
        'Apply "' + (fullPayload.shop_name || 'this branding') + '" (Name, GSTIN, Phone, Address, Print Format) to ALL ' + targets.length + ' shops?'
      );
      if (!ok) return;
    }

    for (const targetId of targets) {
      const savePayload = applyAll
        ? fullPayload
        : Object.assign({}, fullPayload);
      let res = await api('/shops/' + targetId + '/profile', {
        method: 'PUT',
        body: JSON.stringify(savePayload)
      }).catch((e) => ({ error: e.message }));
      if (res && res.error && /404|not found/i.test(String(res.error))) {
        res = await api('/shops/' + targetId, {
          method: 'PUT',
          body: JSON.stringify(savePayload)
        }).catch((e) => ({ error: e.message }));
      }
      if (res && res.error) return alert('Save failed for shop ' + targetId + ': ' + res.error);
    }

    if (typeof initApp === 'function') await initApp();
    alert(applyAll ? 'Branding & print format saved across all ' + targets.length + ' shops.' : 'Shop branding saved.');
  };
})();;

(function fix90mmAndInvoiceBranding() {
  const origOpenBill = window.openBill;
  if (typeof origOpenBill !== 'function' || origOpenBill._u3sWrapped) return;

  window.openBill = async function wrappedOpenBill(id) {
    // Refresh shops list so branding edits from Superadmin Settings are never stale
    try {
      const sRes = await api('/shops');
      const latest = Array.isArray(sRes) ? sRes : (Array.isArray(sRes && sRes.shops) ? sRes.shops : null);
      if (latest && latest.length) shops = latest;
    } catch (_) {}

    await origOpenBill(id);

    const paper = document.getElementById('billPaper');
    const fmtEl = document.getElementById('modalFormat');
    if (!paper || !activeBill || !activeBill.order) return;

    const o = activeBill.order;
    const shop = (Array.isArray(shops) ? shops.find((s) => String(s.id) === String(o.shop_id)) : null) || {};
    const shopName = shop.shop_name || o.shop_name || '';
    const gst = shop.gstin || shop.gst_number || o.shop_gst || o.gstin || '-';
    const phone = shop.phone || o.shop_phone || '';
    const addr = shop.address || o.shop_address || '';
    const fmt = (fmtEl && fmtEl.value) || o.print_format || 'A4';

    // Sync header block cleanly
    const header = paper.firstElementChild;
    if (header) {
      const left = header.firstElementChild;
      if (left) {
        left.innerHTML =
          '<b>' + shopName + '</b><br/>' +
          'GSTIN: ' + gst + (phone ? ' | ' + phone : '') +
          (addr ? '<br/>' + addr : '');
      }
    }

    // Sync signatory block if present
    const signTitle = paper.querySelector('.bill-sign-box b');
    if (signTitle && shopName) signTitle.textContent = 'For ' + shopName;

    // Rebuild 90MM summary with explicit token boundaries (no jammed Disc/Paid/Grand Total)
    paper.querySelectorAll('.bill-90mm-summary').forEach((el) => el.remove());
    paper.querySelectorAll('[data-hidden-by-90mm="1"]').forEach((el) => {
      el.style.display = '';
      el.removeAttribute('data-hidden-by-90mm');
    });

    if (fmt === '90MM') {
      const rows = [
        ['CGST', 'Rs ' + Number(o.cgst_amount || 0).toFixed(2), false],
        ['SGST', 'Rs ' + Number(o.sgst_amount || 0).toFixed(2), false],
        ['Discount', 'Rs ' + Number(o.discount_amount || 0).toFixed(2), false],
        ['Exchange', 'Rs ' + Number(o.old_exchange_amount || 0).toFixed(2), false],
        ['Grand Total', 'Rs ' + Number(o.grand_total || 0).toFixed(2), true],
        ['Paid', 'Rs ' + Number(o.paid_amount || 0).toFixed(2), false],
        ['Due', 'Rs ' + Number(o.due_amount || 0).toFixed(2), false]
      ];
      const summaryDiv = Array.from(paper.querySelectorAll('div')).find((d) =>
        d !== paper && !d.querySelector('table') && /CGST|Grand Total/i.test(d.textContent || '')
      );
      if (summaryDiv) {
        summaryDiv.setAttribute('data-hidden-by-90mm', '1');
        summaryDiv.style.display = 'none';
      }
      const box = document.createElement('div');
      box.className = 'bill-90mm-summary';
      box.innerHTML = rows.map(([k, v, isGrand]) =>
        '<div class="bill-90mm-row' + (isGrand ? ' grand' : '') + '"><span>' + k + '</span><b>' + v + '</b></div>'
      ).join('');
      paper.appendChild(box);
    }
  };
  window.openBill._u3sWrapped = true;
})();

(function fixGenerateBillFlow() {
  const addBtn = document.getElementById('addItemBtn');
  const saveBtn = document.getElementById('saveOrderBtn');
  if (!saveBtn || saveBtn.dataset.wiredOrderFix) return;
  saveBtn.dataset.wiredOrderFix = '1';

  const g = (id) => document.getElementById(id);

  function renderPreview() {
    const host = g('billItemsPreview');
    if (!host) return;
    if (!Array.isArray(billItems) || !billItems.length) {
      host.innerHTML = '<div style="color:var(--muted);font-size:12px;">No line items added yet. Select an item and click + Add Item.</div>';
      return;
    }
    host.innerHTML = billItems.map((i, idx) =>
      '<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px dashed var(--border,#334155);">' +
        '<span>' + (idx + 1) + '. ' + i.item_name + ' x ' + i.qty + ' @ Rs ' + Number(i.unit_price || 0).toFixed(2) + '</span>' +
        '<button type="button" class="btn secondary" data-rm-idx="' + idx + '" style="padding:2px 8px;font-size:11px;">Remove</button>' +
      '</div>'
    ).join('');
    host.querySelectorAll('[data-rm-idx]').forEach((b) => {
      b.onclick = () => {
        billItems.splice(Number(b.dataset.rmIdx), 1);
        renderPreview();
      };
    });
  }

  if (addBtn && !addBtn.dataset.wiredAddFix) {
    addBtn.dataset.wiredAddFix = '1';
    addBtn.onclick = () => {
      const pick = g('pickProduct');
      const prod = Array.isArray(products) ? products.find((p) => String(p.id) === String(pick && pick.value)) : null;
      const qty = Math.max(1, Number((g('itemQty') && g('itemQty').value) || 1));
      const wt = Number((g('itemWt') && g('itemWt').value) || 0) || null;
      const making = Number((g('itemMaking') && g('itemMaking').value) || 0);
      billItems.push({
        product_id: prod ? prod.id : null,
        item_name: prod ? prod.name : 'Custom Item',
        hsn_code: (prod && prod.hsn_code) || '9999',
        qty,
        net_weight_g: wt,
        making_charge: making,
        unit_price: prod ? Number(prod.sale_price || 0) : 0,
        gst_percent: prod ? Number(prod.gst_percent || 0) : 0
      });
      renderPreview();
    };
  }

  saveBtn.onclick = async () => {
    try {
      if (!Array.isArray(billItems) || !billItems.length) {
        return alert('Click "+ Add Item" first so at least one line item is in the bill.');
      }
      const shopId = typeof getShopId === 'function' ? getShopId() : null;
      const customerId = g('billCustomer') && g('billCustomer').value;
      if (!shopId) return alert('No active shop selected.');
      if (!customerId) return alert('Select a customer first.');

      const payload = {
        shop_id: shopId,
        customer_id: customerId,
        order_status: (g('billStatus') && g('billStatus').value) || 'DELIVERED',
        payment_mode: (g('billPayMode') && g('billPayMode').value) || 'CASH',
        print_format: (g('billFormat') && g('billFormat').value) || 'A4',
        discount_amount: Number((g('billDisc') && g('billDisc').value) || 0),
        old_exchange_amount: Number((g('billExch') && g('billExch').value) || 0),
        paid_amount: Number((g('billPaid') && g('billPaid').value) || 0),
        delivery_date: (g('billDeliveryDate') && g('billDeliveryDate').value) || null,
        items: billItems
      };

      const prevText = saveBtn.textContent;
      saveBtn.disabled = true;
      saveBtn.textContent = 'Generating...';

      const ord = await api('/orders', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      saveBtn.disabled = false;
      saveBtn.textContent = prevText;

      if (!ord || ord.error) {
        return alert('Generate Bill failed: ' + ((ord && ord.error) || 'Unknown server error'));
      }

      const newId = ord.id || (ord.order && ord.order.id) || (ord.data && ord.data.id);
      billItems = [];
      renderPreview();
      if (typeof loadAll === 'function') await loadAll();
      if (newId && typeof window.openBill === 'function') {
        await window.openBill(newId);
      } else {
        alert('Bill created, check All Invoices table.');
      }
    } catch (err) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Generate Bill';
      alert('Generate Bill error: ' + (err && err.message ? err.message : err));
    }
  };
})();

(function wireRemainingAuditButtons() {
  const g = (id) => document.getElementById(id);
  const v = (id, fb = '') => {
    const el = g(id);
    return el ? String(el.value || '').trim() : fb;
  };
  const bind = (id, fn) => {
    const el = g(id);
    if (!el || el.dataset.auditPackBound) return;
    el.dataset.auditPackBound = '1';
    el.addEventListener('click', async (e) => {
      try {
        await fn(e, el);
      } catch (err) {
        alert((err && err.message) || 'Action failed');
      }
    });
  };

  // Auth & Nav fallbacks (for buttons without IDs)
  const signInBtn = Array.from(document.querySelectorAll('#loginView button')).find((b) => /sign in/i.test(b.textContent || ''));
  if (signInBtn && !signInBtn.dataset.auditPackBound) {
    signInBtn.dataset.auditPackBound = '1';
    signInBtn.addEventListener('click', () => {
      const form = g('loginForm');
      if (form && typeof form.requestSubmit === 'function') form.requestSubmit();
    });
  }

  const navTabMap = [
    ['Dashboard', 'dashboard'],
    ['Billing & Orders', 'billing'],
    ['Inventory & Rates', 'inventory'],
    ['Suppliers & PO', 'suppliers'],
    ['Accounts & Credit', 'accounts'],
    ['Repairs', 'repairs'],
    ['Claims & Exchange', 'claims'],
    ['Cash Drawer (Z-Report)', 'drawer'],
    ['Vendor Accounts & Refunds', 'vendors']
  ];
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    if (btn.dataset.auditNavBound) return;
    btn.dataset.auditNavBound = '1';
    const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim();
    const hit = navTabMap.find(([label]) => txt.toLowerCase().includes(label.toLowerCase()));
    if (hit && !btn.dataset.tab) btn.dataset.tab = hit[1];
  });

  // Print Bill inline/modal button fallback
  const printInline = Array.from(document.querySelectorAll('#billModal button')).find((b) => /print bill/i.test(b.textContent || ''));
  if (printInline && !printInline.dataset.auditPackBound) {
    printInline.dataset.auditPackBound = '1';
    printInline.addEventListener('click', () => window.print());
  }

  // Core CRUD & upload buttons
  bind('addCustBtn', async () => {
    const r = await api('/customers', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        full_name: v('custName'),
        phone: v('custPhone'),
        email: v('custEmail'),
        gst_number: v('custGst'),
        address: v('custAddr'),
        opening_balance: Number(v('custOpening', '0'))
      })
    });
    if (r && r.error) return alert(r.error);
    await loadAll();
    alert('Customer saved.');
  });

  bind('saveRxBtn', async () => {
    const r = await api('/prescriptions', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        customer_id: v('rxCustomer'),
        doctor_name: v('rxDoctor'),
        re_sph: v('reSph'), re_cyl: v('reCyl'), re_axis: v('reAxis'), re_add: v('reAdd'),
        le_sph: v('leSph'), le_cyl: v('leCyl'), le_axis: v('leAxis'), le_add: v('leAdd'),
        pd: v('rxPd'), lens_type: v('rxLens')
      })
    });
    if (r && r.error) return alert(r.error);
    alert('Prescription saved.');
  });

  bind('addProdBtn', async () => {
    const r = await api('/products', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        sku_barcode: v('prodSku'),
        name: v('prodName'),
        category: v('prodCat'),
        hsn_code: v('prodHsn'),
        gst_percent: Number(v('prodGst', '0')),
        purchase_price: Number(v('prodCost', '0')),
        sale_price: Number(v('prodSale', '0')),
        stock_qty: Number(v('prodStock', '0'))
      })
    });
    if (r && r.error) return alert(r.error);
    await loadAll();
    alert('Product saved.');
  });

  bind('saveRateBtn', async () => {
    const r = await api('/metal-rates', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        metal_type: v('rateType'),
        rate_per_gram: Number(v('rateVal', '0'))
      })
    });
    if (r && r.error) return alert(r.error);
    await loadAll();
    alert('Metal rate updated.');
  });

  bind('addSuppBtn', async () => {
    const r = await api('/suppliers', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        supplier_name: v('suppName'),
        phone: v('suppPhone'),
        gst_number: v('suppGst'),
        address: v('suppAddr')
      })
    });
    if (r && r.error) return alert(r.error);
    await loadAll();
    alert('Supplier saved.');
  });

  bind('savePoBtn', async () => {
    const r = await api('/purchases', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        supplier_id: v('poSupplier'),
        subtotal: Number(v('poSub', '0')),
        gst_amount: Number(v('poGst', '0')),
        paid_amount: Number(v('poPaid', '0'))
      })
    });
    if (r && r.error) return alert(r.error);
    await loadAll();
    alert('Purchase order recorded.');
  });

  bind('saveLedgerBtn', async () => {
    const r = await api('/ledger/payment', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        party_type: v('ledPartyType'),
        party_id: v('ledPartyId'),
        amount: Number(v('ledAmount', '0')),
        payment_mode: v('ledMode')
      })
    });
    if (r && r.error) return alert(r.error);
    await loadAll();
    alert('Payment recorded.');
  });

  bind('uploadLogoBtn', async () => {
    const f = g('cfgLogoFile') && g('cfgLogoFile').files && g('cfgLogoFile').files[0];
    if (!f) return alert('Choose a logo file first.');
    const fd = new FormData();
    fd.append('logo', f);
    const r = await api('/shops/' + getShopId() + '/logo', { method: 'POST', body: fd });
    if (r && r.error) return alert(r.error);
    await initApp();
    alert('Logo uploaded.');
  });

  // Repairs, Claims & Cash Drawer
  bind('saveRepairBtn', async () => {
    const r = await api('/claims/repairs', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        customer_id: v('repCustomer') || null,
        item_category: v('repCat', 'FRAME'),
        item_description: v('repDesc', 'Repair job'),
        damage_notes: v('repDamage'),
        gross_weight_g: Number(v('repWt', '0')) || null,
        estimated_cost: Number(v('repEst', '0')),
        advance_paid: Number(v('repAdv', '0')),
        assigned_to: v('repTech'),
        promised_date: v('repDate') || null
      })
    });
    if (r && r.error) return alert(r.error);
    if (typeof loadAll === 'function') await loadAll();
    alert('Repair ticket created.');
  });

  bind('saveClaimBtn', async () => {
    const r = await api('/claims/claims', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        customer_id: v('clmCustomer') || null,
        claim_type: v('clmType', 'EXCHANGE'),
        reason: v('clmReason', 'Claim'),
        warranty_months: Number(v('clmExpiry', '0')),
        exchange_weight_g: Number(v('clmWt', '0')),
        exchange_rate_per_g: Number(v('clmRate', '0')),
        replacement_product_id: v('clmReplaceProd') || null
      })
    });
    if (r && r.error) return alert(r.error);
    if (typeof loadAll === 'function') await loadAll();
    alert('Claim logged.');
  });

  bind('openShiftBtn', async () => {
    const r = await api('/shifts/open', {
      method: 'POST',
      body: JSON.stringify({ shop_id: getShopId(), opening_cash: Number(v('openCashAmt', '0')) })
    });
    if (r && r.error) return alert(r.error);
    if (g('shiftSummary')) g('shiftSummary').textContent = 'Shift active: ' + (r.shift_no || 'OPEN');
  });

  bind('addExpBtn', async () => {
    const amt = Number(v('expAmt', '0') || v('expAmtMain', '0'));
    if (!amt) return alert('Enter expense amount.');
    const r = await api('/shifts/expense', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        category: v('expCat', 'General'),
        amount: amt,
        notes: v('expNotes') || v('expPayee'),
        payment_mode: 'CASH'
      })
    });
    if (r && r.error) return alert(r.error);
    if (typeof loadAll === 'function') await loadAll();
    alert('Expense added.');
  });

  bind('closeShiftBtn', async () => {
    const r = await api('/shifts/close', {
      method: 'POST',
      body: JSON.stringify({ shop_id: getShopId(), closing_cash: Number(v('closeCashAmt', '0')) })
    });
    if (r && r.error) return alert(r.error);
    window.print();
  });

  // Exports, Accounting Journals & Vendor Ledger
  const downloadExport = async (path, fallbackName) => {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    const res = await fetch('/api' + path, { headers });
    if (!res.ok) return alert('Export failed (HTTP ' + res.status + ')');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  bind('exportCsvBtn', () => downloadExport('/exports/orders.csv?shop_id=' + encodeURIComponent(getShopId() || ''), 'orders.csv'));
  bind('exportTallyBtn', () => downloadExport('/exports/tally.xml?shop_id=' + encodeURIComponent(getShopId() || ''), 'tally-voucher.xml'));
  bind('exportGstr1Btn', () => downloadExport('/exports/gstr1-hsn.csv?shop_id=' + encodeURIComponent(getShopId() || ''), 'gstr1-hsn.csv'));
  bind('printLedgerBtn', () => window.print());
  bind('printVendorLedgerBtn', () => window.print());

  bind('saveExpMainBtn', async () => {
    const r = await api('/accounting/expenses', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        category: v('expCatMain', 'General'),
        payee_name: v('expPayee'),
        amount: Number(v('expAmtMain', '0')),
        gst_amount: Number(v('expGstMain', '0')),
        payment_mode: v('expModeMain', 'CASH'),
        notes: v('expNotesMain')
      })
    });
    if (r && r.error) return alert(r.error);
    if (typeof loadAll === 'function') await loadAll();
    alert('Expense posted.');
  });

  bind('saveJvBtn', async () => {
    const r = await api('/accounting/journal', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        narration: v('jvNarration'),
        debit_account: v('jvDebit'),
        credit_account: v('jvCredit'),
        amount: Number(v('jvAmount', '0'))
      })
    });
    if (r && r.error) return alert(r.error);
    if (typeof loadAll === 'function') await loadAll();
    alert('Journal posted.');
  });

  bind('saveVendorEntryBtn', async () => {
    const r = await api('/vendors/entries', {
      method: 'POST',
      body: JSON.stringify({
        shop_id: getShopId(),
        supplier_id: v('vendorSelect'),
        entry_type: v('vendorEntryType', 'PAYMENT'),
        amount: Number(v('vendorAmount', '0')),
        notes: v('vendorNotes')
      })
    });
    if (r && r.error) return alert(r.error);
    if (typeof loadAll === 'function') await loadAll();
    alert('Vendor entry posted.');
  });

  // Scanner, WhatsApp, Email & Drawers
  const openScan = (targetId) => {
    if (typeof openScanner === 'function') return openScanner(targetId);
    const m = g('scanModal');
    if (m) m.classList.add('open');
    else alert('Camera barcode scan requires HTTPS (localhost or Cloudflare Tunnel).');
  };
  bind('scanBillBtn', () => openScan('scanBillBtn'));
  bind('scanSkuBtn', () => openScan('scanSkuBtn'));
  bind('closeScanBtn', () => {
    if (typeof stopScanner === 'function') stopScanner();
    if (g('scanModal')) g('scanModal').classList.remove('open');
  });

  bind('shareWaBtn', async () => {
    if (!activeBill || !activeBill.order) return alert('Open an invoice first.');
    const o = activeBill.order;
    const msg = 'Invoice ' + o.invoice_no + ' from ' + o.shop_name + '. Total: Rs ' + o.grand_total + ', Due: Rs ' + o.due_amount;
    if (typeof openWaPicker === 'function') return openWaPicker({ orderId: o.id, defaultPhone: o.customer_phone, message: msg });
    const phone = String(o.customer_phone || '').replace(/\D/g, '');
    window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(msg), '_blank');
  });

  bind('shareEmailBtn', async () => {
    if (!activeBill || !activeBill.order) return alert('Open an invoice first.');
    const o = activeBill.order;
    await api('/orders/' + o.id + '/dispatch', {
      method: 'POST',
      body: JSON.stringify({ channel: 'EMAIL', recipient: o.customer_email || '' })
    }).catch(() => {});
    window.location.href = 'mailto:' + (o.customer_email || '') +
      '?subject=' + encodeURIComponent('Invoice ' + o.invoice_no) +
      '&body=' + encodeURIComponent('Total: Rs ' + o.grand_total + ' Due: Rs ' + o.due_amount);
  });

  bind('waCancelBtn', () => g('waModal') && g('waModal').classList.remove('open'));
  bind('waOpenWebBtn', () => {
    const phone = v('waPhone').replace(/\D/g, '');
    const msg = v('waMessage');
    window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(msg), '_blank');
  });
  bind('waSendApiBtn', async () => {
    if (!activeBill || !activeBill.order) return alert('Open an invoice first.');
    const r = await api('/orders/' + activeBill.order.id + '/dispatch', {
      method: 'POST',
      body: JSON.stringify({ channel: 'WHATSAPP', recipient: v('waPhone'), message: v('waMessage') })
    });
    if (r && r.error) return alert(r.error);
    if (g('waModal')) g('waModal').classList.remove('open');
    alert('WhatsApp dispatch queued.');
  });

  bind('closeDrawerBtn', () => {
    if (g('detailDrawerBackdrop')) g('detailDrawerBackdrop').classList.remove('open');
  });
})();

(function fixSingleCopyPrintAndNumber() {
  let printing = false;
  window.print = ((orig) => function guardedPrint() {
    if (printing) return;
    printing = true;
    try { return orig.apply(this, arguments); }
    finally { setTimeout(() => { printing = false; }, 600); }
  })(window.print.bind(window));

  const prevOpen = window.openBill;
  if (typeof prevOpen === 'function' && !prevOpen._u3sCleanNum) {
    window.openBill = async function cleanNumOpenBill(id) {
      await prevOpen(id);
      const paper = document.getElementById('billPaper');
      if (paper) {
        paper.innerHTML = paper.innerHTML.replace(/([A-Za-z]+)--+/g, '$1-');
      }
    };
    window.openBill._u3sCleanNum = true;
  }
})();

(function wirePrintOrientationAndFormat() {
  const modal = document.getElementById('billModal');
  if (!modal) return;

  const fmtSel = document.getElementById('modalFormat') || modal.querySelector('select');
  let orientSel = document.getElementById('modalOrientation');

  if (!orientSel && fmtSel && fmtSel.parentElement) {
    orientSel = document.createElement('select');
    orientSel.id = 'modalOrientation';
    orientSel.innerHTML = '<option value="portrait">Portrait</option><option value="landscape">Landscape</option>';
    orientSel.style.marginLeft = '6px';
    fmtSel.insertAdjacentElement('afterend', orientSel);
  }

  function applyPageRule() {
    const rawFmt = (fmtSel && fmtSel.value) || 'A4';
    const fmt = /90/i.test(rawFmt) ? '90MM' : (/A5/i.test(rawFmt) ? 'A5' : 'A4');
    const orient = (orientSel && orientSel.value) || 'portrait';
    modal.setAttribute('data-print-fmt', fmt);
    modal.setAttribute('data-print-orient', orient);

    let styleTag = document.getElementById('u3sPrintPageStyle');
    if (!styleTag) {
      styleTag = document.createElement('style');
      styleTag.id = 'u3sPrintPageStyle';
      document.head.appendChild(styleTag);
    }
    const pageSize = fmt === '90MM' ? '90mm auto' : (fmt + ' ' + orient);
    styleTag.textContent = '@media print { @page { size: ' + pageSize + '; margin: 8mm; } }';
  }

  if (fmtSel && !fmtSel.dataset.u3sFmtBound) {
    fmtSel.dataset.u3sFmtBound = '1';
    fmtSel.addEventListener('change', applyPageRule);
  }
  if (orientSel && !orientSel.dataset.u3sOrientBound) {
    orientSel.dataset.u3sOrientBound = '1';
    orientSel.addEventListener('change', applyPageRule);
  }

  const origPrint = window.print.bind(window);
  if (!origPrint._u3sOrientWrapped) {
    const wrapped = function () {
      applyPageRule();
      return origPrint.apply(this, arguments);
    };
    wrapped._u3sOrientWrapped = true;
    window.print = wrapped;
  }
/* U3S_PRO_INVOICE_JS_START */
(function u3sUpgradeInvoiceAndPrint() {
  let lock = false;
  const nativePrint = HTMLElement.prototype.click;
  window.print = function singleShotPrint() {
    if (lock) return;
    lock = true;
    try {
      const modal = document.getElementById('billModal');
      const fmtSel = document.getElementById('modalFormat');
      const orientSel = document.getElementById('modalOrientation');
      const rawFmt = (fmtSel && fmtSel.value) || 'A4';
      const fmt = /90/i.test(rawFmt) ? '90MM' : (/A5/i.test(rawFmt) ? 'A5' : 'A4');
      const orient = (orientSel && orientSel.value) || 'portrait';
      if (modal) {
        modal.setAttribute('data-print-fmt', fmt);
        modal.setAttribute('data-print-orient', orient);
      }
      let st = document.getElementById('u3sPrintPageStyle');
      if (!st) {
        st = document.createElement('style');
        st.id = 'u3sPrintPageStyle';
        document.head.appendChild(st);
      }
      st.textContent = '@media print { @page { size: ' + (fmt === '90MM' ? '90mm auto' : fmt + ' ' + orient) + '; margin: 8mm; } }';
      return window.print();
    } finally {
      setTimeout(() => { lock = false; }, 900);
    }
  };

  const prevOpen = window.openBill;
  if (typeof prevOpen === 'function' && !prevOpen._u3sPro) {
    window.openBill = async function proOpenBill(id) {
      try {
        const sRes = await api('/shops');
        const list = Array.isArray(sRes) ? sRes : (Array.isArray(sRes && sRes.shops) ? sRes.shops : null);
        if (list && list.length) shops = list;
      } catch (_) {}

      await prevOpen(id);

      const paper = document.getElementById('billPaper');
      if (!paper || !activeBill || !activeBill.order) return;

      const o = activeBill.order;
      const items = Array.isArray(activeBill.items) ? activeBill.items : [];
      const shop = (Array.isArray(shops) ? shops.find((s) => String(s.id) === String(o.shop_id)) : null) || {};

      const shopName = shop.shop_name || o.shop_name || 'U3S Business';
      const tagline = shop.tagline || o.tagline || '';
      const gst = shop.gstin || shop.gst_number || o.shop_gst || o.gstin || '-';
      const phone = shop.phone || o.shop_phone || '';
      const addr = shop.address || o.shop_address || '';
      const invNo = String(o.invoice_no || '').replace(/([A-Za-z]+)--+/g, '$1-').replace(/s*-s*-+/g, '-');
      const dt = o.created_at ? new Date(o.created_at).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN');

      const rowsHtml = items.length ? items.map((it) => {
        const qty = Number(it.qty || 1);
        const rate = Number(it.unit_price || it.rate || 0);
        const gstPct = Number(it.gst_percent || 0);
        const total = Number(it.line_total || (qty * rate * (1 + gstPct / 100)));
        return '<tr>' +
          '<td><b>' + (it.item_name || it.name || 'Item') + '</b></td>' +
          '<td>' + (it.hsn_code || '-') + '</td>' +
          '<td class="num">' + qty.toFixed(2) + '</td>' +
          '<td class="num">' + rate.toFixed(2) + '</td>' +
          '<td class="num">' + gstPct.toFixed(2) + '%</td>' +
          '<td class="num"><b>' + total.toFixed(2) + '</b></td>' +
        '</tr>';
      }).join('') : '<tr><td colspan="6" style="text-align:center;color:#64748b;">No items</td></tr>';

      const fmtMoney = (n) => 'Rs ' + Number(n || 0).toFixed(2);

      paper.innerHTML =
        '<div class="u3s-inv-card">' +
          '<div class="u3s-inv-top">' +
            '<div>' +
              '<h2 class="u3s-inv-brand">' + shopName + '</h2>' +
              (tagline ? '<div class="u3s-inv-tagline">' + tagline + '</div>' : '') +
              '<div class="u3s-inv-tagline">GSTIN: ' + gst + (phone ? ' | Tel: ' + phone : '') + '</div>' +
              (addr ? '<div class="u3s-inv-tagline">' + addr + '</div>' : '') +
            '</div>' +
            '<div class="u3s-inv-meta-box">' +
              '<div class="u3s-inv-badge">TAX INVOICE</div>' +
              '<div><b>No:</b> ' + invNo + '</div>' +
              '<div><b>Date:</b> ' + dt + '</div>' +
              '<div><b>Mode:</b> ' + (o.payment_mode || 'CASH') + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="u3s-inv-party">' +
            '<div><b>Billed To:</b> ' + (o.customer_name || 'Walk-in Customer') + (o.customer_phone ? ' (' + o.customer_phone + ')' : '') + '</div>' +
            '<div style="text-align:right;"><b>Place of Supply:</b> Odisha, India (21)</div>' +
          '</div>' +
          '<table class="u3s-inv-table">' +
            '<thead><tr>' +
              '<th style="width:36%;">Item Description</th>' +
              '<th style="width:11%;">HSN</th>' +
              '<th class="num" style="width:10%;">Qty</th>' +
              '<th class="num" style="width:14%;">Rate</th>' +
              '<th class="num" style="width:11%;">GST%</th>' +
              '<th class="num" style="width:18%;">Total</th>' +
            '</tr></thead>' +
            '<tbody>' + rowsHtml + '</tbody>' +
          '</table>' +
          '<div class="u3s-inv-bottom">' +
            '<div class="u3s-inv-bank">' +
              '<b>Bank & UPI Payment Details</b><br/>' +
              'UPI ID: pay-u3s@okaxis<br/>' +
              'Jurisdiction: Odisha, India<br/>' +
              'Goods once sold under GST norms are subject to Odisha jurisdiction.' +
            '</div>' +
            '<div class="u3s-inv-totals">' +
              '<div class="u3s-inv-tot-row"><span>CGST</span><span>' + fmtMoney(o.cgst_amount) + '</span></div>' +
              '<div class="u3s-inv-tot-row"><span>SGST</span><span>' + fmtMoney(o.sgst_amount) + '</span></div>' +
              '<div class="u3s-inv-tot-row"><span>Discount</span><span>' + fmtMoney(o.discount_amount) + '</span></div>' +
              '<div class="u3s-inv-tot-row"><span>Old Exchange</span><span>' + fmtMoney(o.old_exchange_amount) + '</span></div>' +
              '<div class="u3s-inv-tot-row grand"><span>Grand Total</span><span>' + fmtMoney(o.grand_total) + '</span></div>' +
              '<div class="u3s-inv-tot-row"><span>Paid</span><span>' + fmtMoney(o.paid_amount) + '</span></div>' +
              '<div class="u3s-inv-tot-row"><span>Balance Due</span><b>' + fmtMoney(o.due_amount) + '</b></div>' +
            '</div>' +
          '</div>' +
          '<div class="u3s-inv-sign">' +
            '<div class="u3s-inv-sign-box">' +
              '<b>For ' + shopName + '</b>' +
              '<div class="u3s-inv-sign-line">Authorised Signatory / Seal</div>' +
            '</div>' +
          '</div>' +
        '</div>';
    };
    window.openBill._u3sPro = true;
  }
})();
/* U3S_PRO_INVOICE_JS_END */


/* U3S_SERIAL_PRICE_AND_TAGLINE_START */
(function u3sWireSerialSearchAndTagline() {
  const g = (id) => document.getElementById(id);
  const pick = g('pickProduct');
  const serialInput = g('serialSearchInput');
  const priceInput = g('itemPrice');
  const addBtn = g('addItemBtn');

  function findProductByIdOrSerial(query) {
    if (!Array.isArray(products) || !products.length) return null;
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    return products.find((p) =>
      String(p.id || '').toLowerCase() === q ||
      String(p.sku_barcode || p.serial_no || p.barcode || '').toLowerCase() === q
    ) || products.find((p) =>
      String(p.sku_barcode || p.serial_no || p.barcode || '').toLowerCase().includes(q) ||
      String(p.name || '').toLowerCase().includes(q)
    ) || null;
  }

  function syncPriceFromSelected() {
    if (!pick || !priceInput) return;
    const prod = Array.isArray(products) ? products.find((p) => String(p.id) === String(pick.value)) : null;
    if (prod) {
      const val = Number(prod.sale_price ?? prod.price ?? prod.rate ?? 0);
      priceInput.value = val ? val.toFixed(2) : '';
    }
  }

  if (pick && !pick.dataset.u3sPriceBound) {
    pick.dataset.u3sPriceBound = '1';
    pick.addEventListener('change', () => {
      syncPriceFromSelected();
      const prod = Array.isArray(products) ? products.find((p) => String(p.id) === String(pick.value)) : null;
      if (serialInput && prod) serialInput.value = prod.sku_barcode || prod.serial_no || '';
    });
  }

  if (serialInput && !serialInput.dataset.u3sSerialBound) {
    serialInput.dataset.u3sSerialBound = '1';
    const runMatch = () => {
      const match = findProductByIdOrSerial(serialInput.value);
      if (!match) return;
      if (pick) {
        const opt = Array.from(pick.options).find((o) => String(o.value) === String(match.id));
        if (opt) pick.value = match.id;
      }
      if (priceInput) {
        const val = Number(match.sale_price ?? match.price ?? match.rate ?? 0);
        priceInput.value = val ? val.toFixed(2) : '';
      }
    };
    serialInput.addEventListener('input', runMatch);
    serialInput.addEventListener('change', runMatch);
  }

  if (addBtn && !addBtn.dataset.u3sPriceAdd) {
    addBtn.dataset.u3sPriceAdd = '1';
    addBtn.addEventListener('click', () => {
      setTimeout(() => {
        if (!Array.isArray(billItems) || !billItems.length || !priceInput) return;
        const enteredPrice = Number(priceInput.value);
        if (!Number.isNaN(enteredPrice) && enteredPrice > 0) {
          billItems[billItems.length - 1].unit_price = enteredPrice;
        }
      }, 0);
    }, true);
  }

  // Guard Optical tagline leak on invoice header
  const prevOpen = window.openBill;
  if (typeof prevOpen === 'function' && !prevOpen._u3sTaglineGuard) {
    window.openBill = async function guardedTaglineOpenBill(id) {
      await prevOpen(id);
      const paper = document.getElementById('billPaper');
      if (!paper || !activeBill || !activeBill.order) return;
      const o = activeBill.order;
      const shop = (Array.isArray(shops) ? shops.find((s) => String(s.id) === String(o.shop_id)) : null) || {};
      const isOptical = /OPT/i.test(String(shop.shop_code || o.shop_code || o.shop_name || ''));
      const lines = paper.querySelectorAll('.u3s-inv-tagline');
      if (isOptical && lines.length && /silver|gold-plated|ornament/i.test(lines[0].textContent || '')) {
        lines[0].textContent = 'Precision Eyewear, Lenses & Eye Care';
      }
    };
    window.openBill._u3sTaglineGuard = true;
  }
})();
/* U3S_SERIAL_PRICE_AND_TAGLINE_END */


/* U3S_BILL_CALC_SETTLEMENT_START */
(function u3sWireSettlementCalc() {
  const g = (id) => document.getElementById(id);
  const fmt = (n) => 'Rs ' + Math.max(0, Number(n || 0)).toFixed(2);

  function computeBillMath() {
    const items = Array.isArray(billItems) ? billItems : [];
    const gross = items.reduce((sum, it) => {
      const qty = Number(it.qty || 1);
      const price = Number(it.unit_price || it.rate || 0);
      const gst = Number(it.gst_percent || 0);
      const making = Number(it.making_charge || 0);
      return sum + (qty * price + making) * (1 + gst / 100);
    }, 0);

    const disc = Number((g('billDisc') && g('billDisc').value) || 0);
    const exch = Number((g('billExch') && g('billExch').value) || 0);
    const netPayable = Math.max(0, gross - disc - exch);

    const settle = (g('billSettlementType') && g('billSettlementType').value) || 'FULL';
    const paidInput = g('billPaid');
    const cashTendered = Number((g('billCashTendered') && g('billCashTendered').value) || 0);

    if (paidInput && document.activeElement !== paidInput) {
      if (settle === 'FULL') paidInput.value = netPayable.toFixed(2);
      else if (settle === 'CREDIT') paidInput.value = '0';
    }

    const paid = Number((paidInput && paidInput.value) || 0);
    const changeReturn = cashTendered > paid ? cashTendered - paid : 0;
    const due = Math.max(0, netPayable - paid);

    if (g('calcNet')) g('calcNet').textContent = fmt(netPayable);
    if (g('calcChange')) g('calcChange').textContent = fmt(changeReturn);
    if (g('calcDue')) g('calcDue').textContent = fmt(due);
  }

  ['billDisc', 'billExch', 'billPaid', 'billCashTendered', 'billSettlementType', 'addItemBtn'].forEach((id) => {
    const el = g(id);
    if (!el || el.dataset.u3sCalcBound) return;
    el.dataset.u3sCalcBound = '1';
    el.addEventListener('input', computeBillMath);
    el.addEventListener('change', computeBillMath);
    el.addEventListener('click', () => setTimeout(computeBillMath, 20));
  });

  setInterval(computeBillMath, 600);
})();
/* U3S_BILL_CALC_SETTLEMENT_END */

/* U3S_COMPLETE_BILLING_SUITE_START */
(function u3sCompleteBillingSuite() {
  const g = (id) => document.getElementById(id);
  const v = (id, fb = '') => {
    const el = g(id);
    return el ? String(el.value || '').trim() : fb;
  };
  const n = (id) => {
    const x = Number(v(id, '0'));
    return Number.isFinite(x) ? x : 0;
  };
  const fmt = (x) => 'Rs ' + Math.max(0, Number(x || 0)).toFixed(2);

  function computeSuiteTotals() {
    const items = Array.isArray(window.billItems) ? window.billItems : [];
    const gross = items.reduce((acc, it) => {
      const qty = Number(it.qty || 1);
      const price = Number(it.unit_price || it.rate || 0);
      const making = Number(it.making_charge || 0);
      const gst = Number(it.gst_percent || 0);
      return acc + (qty * price + making) * (1 + gst / 100);
    }, 0);

    const mode = v('billDiscMode', 'INR');
    const rawVal = n('billDiscVal');
    const discAmt = mode === 'PCT' ? (gross * rawVal) / 100 : rawVal;

    const activeShopId = typeof getShopId === 'function' ? getShopId() : '';
    const shopList = Array.isArray(window.shops) ? window.shops : [];
    const shop = shopList.find((s) => String(s.id) === String(activeShopId)) || {};
    const maxPct = Number(shop.max_discount_pct || 15);
    if (gross > 0 && (discAmt / gross) * 100 > maxPct && g('u3sDiscAmt')) {
      g('u3sDiscAmt').title = 'Exceeds shop default discount cap (' + maxPct + '%)';
    }

    const exch = n('billExch');
    const dav = n('billDavAmt');
    const netPayable = Math.max(0, gross - discAmt - exch);

    const settle = v('billSettlementType', 'FULL');
    const paidEl = g('billPaid');
    const splitCash = n('billSplitCash');
    const splitDig = n('billSplitDigital');

    if (paidEl && document.activeElement !== paidEl) {
      if (settle === 'FULL') paidEl.value = netPayable.toFixed(2);
      else if (settle === 'CREDIT') paidEl.value = '0.00';
      else if (settle === 'DAV') paidEl.value = dav.toFixed(2);
      else if (settle === 'SPLIT') paidEl.value = (splitCash + splitDig).toFixed(2);
    }

    const paid = paidEl ? Number(paidEl.value || 0) : 0;
    const tendered = n('billCashTendered');
    const changeRet = tendered > paid ? tendered - paid : 0;
    const due = Math.max(0, netPayable - paid);

    if (g('billDisc')) g('billDisc').value = discAmt.toFixed(2);
    if (g('u3sGross')) g('u3sGross').textContent = fmt(gross);
    if (g('u3sDiscAmt')) g('u3sDiscAmt').textContent = fmt(discAmt);
    if (g('u3sNetPay')) g('u3sNetPay').textContent = fmt(netPayable);
    if (g('u3sChange')) g('u3sChange').textContent = fmt(changeRet);
    if (g('u3sDue')) g('u3sDue').textContent = fmt(due);

    return { gross, discAmt, netPayable, paid, tendered, changeRet, due, settle, dav };
  }

  const origFetch = window.fetch.bind(window);
  if (!origFetch._u3sOrderPatched) {
    const wrappedFetch = async function patchedFetch(input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (init && String(init.method || 'GET').toUpperCase() === 'POST' && /\/api\/orders\/?$/.test(url) && typeof init.body === 'string') {
        try {
          const calc = computeSuiteTotals();
          const payload = JSON.parse(init.body);
          const itemExt = {
            serial_no: v('serialSearchInput') || null,
            metal_type: v('jwlMetalType') || null,
            purity_karat: v('jwlPurity') || null,
            huid_code: v('jwlHuid') || null,
            gross_weight_g: v('jwlGrossWt') || null,
            stone_weight_g: v('jwlStoneWt') || null,
            net_weight_g: v('jwlNetWt') || null,
            making_charge: n('itemMaking'),
            va_percent: n('jwlVaPct'),
            rx_re_sph: v('rxReSph') || null,
            rx_re_cyl: v('rxReCyl') || null,
            rx_re_axis: v('rxReAxis') || null,
            rx_re_add: v('rxReAdd') || null,
            rx_le_sph: v('rxLeSph') || null,
            rx_le_cyl: v('rxLeCyl') || null,
            rx_le_axis: v('rxLeAxis') || null,
            rx_le_add: v('rxLeAdd') || null,
            rx_pd: v('rxPd') || null,
            lens_coating: v('rxCoating') || null
          };
          payload.settlement_type = calc.settle;
          payload.discount_mode = v('billDiscMode', 'INR');
          payload.discount_value = n('billDiscVal');
          payload.discount_amount = Number(calc.discAmt.toFixed(2));
          payload.discount_reason = v('billDiscReason') || null;
          payload.exchange_purity = v('exchPurity') || null;
          payload.exchange_deduction_pct = n('exchDedPct');
          payload.dav_advance_amount = calc.dav;
          payload.dav_receipt_no = v('billDavReceipt') || null;
          payload.credit_due_date = v('billCreditDueDate') || null;
          payload.due_reminder_date = v('billReminderDate') || null;
          payload.cash_tendered = calc.tendered;
          payload.change_returned = Number(calc.changeRet.toFixed(2));
          payload.split_cash_amount = n('billSplitCash');
          payload.split_digital_amount = n('billSplitDigital');
          payload.print_orientation = (g('modalOrientation') && g('modalOrientation').value) || 'portrait';
          if (Array.isArray(payload.items)) {
            payload.items = payload.items.map((it) => Object.assign({}, itemExt, it));
          }
          init = Object.assign({}, init, { body: JSON.stringify(payload) });
        } catch (_) {}
      }
      return origFetch(input, init);
    };
    wrappedFetch._u3sOrderPatched = true;
    window.fetch = wrappedFetch;
  }
  ['billSettlementType', 'billDiscMode', 'billDiscVal', 'billExch', 'billDavAmt', 'billPaid', 'billCashTendered', 'billSplitCash', 'billSplitDigital', 'addItemBtn']
    .forEach((id) => {
      const el = g(id);
      if (!el || el.dataset.u3sSuiteBound) return;
      el.dataset.u3sSuiteBound = '1';
      el.addEventListener('input', computeSuiteTotals);
      el.addEventListener('change', computeSuiteTotals);
      el.addEventListener('click', () => setTimeout(computeSuiteTotals, 25));
    });
  setInterval(computeSuiteTotals, 600);
})();
/* U3S_COMPLETE_BILLING_SUITE_END */



/* U3S_SYSTEM_PRINT_BUTTON_AUDIT_START */
(function u3sSystemPrintAndButtonAudit() {
  function syncPrintPageCss() {
    const modal = document.getElementById('billModal');
    const fmtEl = document.getElementById('modalFormat') || document.getElementById('billFormat');
    const oriEl = document.getElementById('modalOrientation');
    const rawFmt = (fmtEl && fmtEl.value) || 'A4';
    const fmt = /90/i.test(rawFmt) ? '90MM' : (/A5/i.test(rawFmt) ? 'A5' : 'A4');
    const orient = (oriEl && oriEl.value) || 'portrait';

    if (modal) {
      modal.setAttribute('data-print-fmt', fmt);
      modal.setAttribute('data-print-orient', orient);
    }
    let styleEl = document.getElementById('u3sPrintPageStyle');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'u3sPrintPageStyle';
      document.head.appendChild(styleEl);
    }
    const pageSize = fmt === '90MM' ? '90mm auto' : (fmt + ' ' + orient);
    styleEl.textContent = '@media print { @page { size: ' + pageSize + '; margin: 8mm; } }';
  }

  window.addEventListener('beforeprint', syncPrintPageCss);

  function bindModalButtons() {
    const printBtn = document.getElementById('printBillBtn') ||
      Array.from(document.querySelectorAll('#billModal button')).find((b) => /print bill/i.test(b.textContent || ''));
    if (printBtn && !printBtn.dataset.u3sDirectPrint) {
      printBtn.dataset.u3sDirectPrint = '1';
      printBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        syncPrintPageCss();
        setTimeout(() => {
          try { window.print(); } catch (err) { console.error('Print failed:', err); }
        }, 40);
      }, true);
    }

    const closeBtn = document.getElementById('closeModalBtn') ||
      Array.from(document.querySelectorAll('#billModal button')).find((b) => /^close$/i.test((b.textContent || '').trim()));
    if (closeBtn && !closeBtn.dataset.u3sCloseBound) {
      closeBtn.dataset.u3sCloseBound = '1';
      closeBtn.addEventListener('click', () => {
        const modal = document.getElementById('billModal');
        if (modal) {
          modal.classList.remove('open');
          modal.style.display = 'none';
        }
      });
    }
  }

  // Audit all visible buttons for missing handlers (logs once in console)
  const expectedIds = [
    'saveOrderBtn', 'addItemBtn', 'scanBillBtn', 'printBillBtn',
    'shareWaBtn', 'shareEmailBtn', 'closeModalBtn', 'themeBtn', 'logoutBtn'
  ];
  const missing = expectedIds.filter((id) => !document.getElementById(id));
  if (missing.length) {
    console.warn('[U3S Button Audit] IDs not found in DOM:', missing.join(', '));
  }

  bindModalButtons();
  setInterval(bindModalButtons, 800);
})();
/* U3S_SYSTEM_PRINT_BUTTON_AUDIT_END */



/* U3S_GRID_STABILIZER_START */
(function u3sStabilizeFormGrid() {
  function cleanDuplicateLabels() {
    document.querySelectorAll('span[data-u3s-lbl], span[data-lbl]').forEach((sp) => {
      const ctrl = sp.querySelector('input, select');
      if (ctrl && sp.parentElement) {
        sp.replaceWith(ctrl);
      }
    });
    document.querySelectorAll('#u3sBillingSuite label, .card label, form label').forEach((lbl) => {
      const nested = lbl.querySelectorAll('label');
      nested.forEach((nLbl) => {
        while (nLbl.firstChild) nLbl.parentNode.insertBefore(nLbl.firstChild, nLbl);
        nLbl.remove();
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', cleanDuplicateLabels, { once: true });
  } else {
    cleanDuplicateLabels();
  }
})();
/* U3S_GRID_STABILIZER_END */

/* U3S_AUTO_CALC_AND_PRINT_START */
(function u3sSyncedCalcAndPrint() {
  const byId = (id) => document.getElementById(id);
  const num = (el) => {
    if (!el) return 0;
    const v = parseFloat(String(el.value || '').replace(/[^0-9.-]/g, ''));
    return Number.isFinite(v) ? v : 0;
  };
  const rs = (n) => 'Rs ' + Math.max(0, Number(n || 0)).toFixed(2);

  function findSummaryContainer() {
    const direct = byId('u3sCalcSummary');
    if (direct) return direct;
    const suite = byId('u3sBillingSuite') || document;
    const nodes = suite.querySelectorAll('div, p, span');
    for (const el of nodes) {
      if (el.children.length === 0 && /Gross:s*Rs/i.test(el.textContent || '') && /Balance Due:/i.test(el.textContent || '')) {
        return el;
      }
    }
    return null;
  }

  function syncPaymentAndSettlement(sourceEl) {
    const payMode = byId('billPayMode') || byId('paymentMode');
    const settle = byId('billSettlementType');
    if (!payMode || !settle) return;
    if (sourceEl === payMode) {
      const val = String(payMode.value || '').toLowerCase();
      if (val.includes('split')) settle.value = 'SPLIT';
      else if (val.includes('credit') || val.includes('udhaar')) settle.value = 'CREDIT';
      else if (val.includes('dav')) settle.value = 'DAV';
      else settle.value = 'FULL';
    } else if (sourceEl === settle) {
      const val = String(settle.value || '').toUpperCase();
      if (val === 'SPLIT' && !/split/i.test(payMode.value)) {
        const opt = [...payMode.options].find((o) => /split/i.test(o.value || o.text));
        if (opt) payMode.value = opt.value;
      }
    }
  }

  function recalcAll() {
    const items = Array.isArray(window.billItems) ? window.billItems : [];
    let gross = 0;
    if (items.length > 0) {
      gross = items.reduce((acc, it) => {
        const q = parseFloat(it.qty || it.quantity || 1) || 1;
        const r = parseFloat(it.unit_price || it.rate || it.price || 0) || 0;
        const m = parseFloat(it.making_charge || 0) || 0;
        return acc + (q * r) + m;
      }, 0);
    } else {
      const rate = num(byId('itemPrice'));
      const qty = num(byId('itemQty')) || 1;
      const making = num(byId('itemMaking'));
      if (rate > 0) gross = (rate * qty) + making;
    }

    const discModeEl = byId('billDiscMode');
    const discMode = String((discModeEl && discModeEl.value) || 'INR').toUpperCase();
    const discVal = num(byId('billDiscVal')) || num(byId('billDisc'));
    const discAmt = (discMode.includes('%') || discMode.includes('PCT') || discMode.includes('PERCENT'))
      ? (gross * Math.min(100, Math.max(0, discVal))) / 100
      : Math.max(0, discVal);

    const exch = Math.max(0, num(byId('billExch')));
    const netPayable = Math.max(0, gross - discAmt - exch);

    const dav = Math.max(0, num(byId('billDavAmt')));
    const splitCash = Math.max(0, num(byId('billSplitCash')));
    const splitDigital = Math.max(0, num(byId('billSplitDigital')));
    const paid = Math.max(0, num(byId('billPaid')));
    const tendered = Math.max(0, num(byId('billCashTendered')));

    const creditApplied = dav + splitCash + splitDigital + paid;
    const effectivePaid = creditApplied > 0 ? creditApplied : tendered;
    const changeReturn = tendered > 0
      ? Math.max(0, (tendered + dav + splitDigital) - netPayable)
      : Math.max(0, effectivePaid - netPayable);
    const balanceDue = Math.max(0, netPayable - Math.max(effectivePaid, tendered > 0 ? (tendered + dav + splitDigital) : effectivePaid));

    const box = findSummaryContainer();
    if (box) {
      box.innerHTML =
        'Gross: <strong>' + rs(gross) + '</strong> &nbsp; ' +
        'Discount: <strong>' + rs(discAmt) + '</strong> &nbsp; ' +
        'Net Payable: <strong>' + rs(netPayable) + '</strong> &nbsp; ' +
        'Change Return: <strong>' + rs(changeReturn) + '</strong> &nbsp; ' +
        'Balance Due: <strong>' + rs(balanceDue) + '</strong>';
    }
  }

  document.addEventListener('input', (e) => {
    if (e.target && e.target.closest && (e.target.closest('#u3sBillingSuite') || e.target.closest('form'))) {
      recalcAll();
    }
  }, true);

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'billPayMode' || t.id === 'billSettlementType') {
      syncPaymentAndSettlement(t);
    }
    recalcAll();
  }, true);

  document.addEventListener('click', (e) => {
    const printBtn = e.target && e.target.closest ? e.target.closest('#printBillBtn') : null;
    if (printBtn && typeof window.print === 'function') {
      window.print();
      return;
    }
    if (e.target && e.target.closest && e.target.closest('#addItemBtn, #saveOrderBtn')) {
      setTimeout(recalcAll, 50);
    }
  }, true);

  recalcAll();
})();
/* U3S_AUTO_CALC_AND_PRINT_END */
});

/* U3S_CLEAN_RUNTIME_START */
(function u3sCleanRuntime() {
  const STAGES = ['SENT', 'IN_WORK', 'QC', 'READY', 'DELIVERED'];
  const byId = (id) => document.getElementById(id);
  let loadedOnce = false;

  function getToken() {
    return (
      localStorage.getItem('u3s_token') ||
      sessionStorage.getItem('u3s_token') ||
      window.authToken ||
      ''
    );
  }

  function authHeaders(extra) {
    const t = getToken();
    return Object.assign({}, extra || {}, t ? { Authorization: 'Bearer ' + t } : {});
  }

  async function hydrateCustomersAndCustom() {
    const billCust = byId('billCustomer');
    let custOpts = billCust ? [...billCust.options].filter((o) => o.value) : [];

    if (!custOpts.length && getToken()) {
      try {
        const res = await fetch('/api/customers', { headers: authHeaders() });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : (Array.isArray(data.customers) ? data.customers : []);
          custOpts = list.map((c) => ({
            value: c.id,
            textContent: c.full_name || c.name || c.phone || c.id
          }));
          if (billCust && custOpts.length) {
            billCust.innerHTML = '<option value="">Select Customer</option>' +
              custOpts.map((o) => '<option value="' + o.value + '">' + o.textContent + '</option>').join('');
          }
        }
      } catch (_) {}
    }

    const dl = byId('customerAutocompleteList');
    if (dl && custOpts.length) {
      dl.innerHTML = custOpts
        .map((o) => '<option value="' + String(o.textContent || '').replace(/"/g, '&quot;') + '" data-id="' + o.value + '"></option>')
        .join('');
    }

    const itemSel = byId('pickProduct') || byId('billItemSelect');
    if (itemSel && ![...itemSel.options].some((o) => o.value === 'CUSTOM')) {
      const opt = document.createElement('option');
      opt.value = 'CUSTOM';
      opt.textContent = 'Custom (Power Glass / Sunglass / Jewellery / Article)';
      itemSel.appendChild(opt);
    }

    for (const secId of ['tab-repairs', 'tab-claims']) {
      const sec = byId(secId);
      if (!sec) continue;
      sec.querySelectorAll('select').forEach((sel) => {
        const isCust = /customer|client/i.test(sel.id + ' ' + (sel.getAttribute('aria-label') || ''));
        if (isCust && sel.options.length <= 1 && custOpts.length) {
          sel.innerHTML = '<option value="">Select Customer</option>' +
            custOpts.map((o) => '<option value="' + o.value + '">' + o.textContent + '</option>').join('');
        }
        if (sel.options.length > 0 && !String(sel.options[0].textContent || '').trim()) {
          sel.options[0].textContent = isCust ? 'Select Customer' : 'Select Type';
        }
      });
    }
  }

  function renderRepairQueue(rows) {
    const repSec = byId('tab-repairs');
    if (!repSec) return;
    const h = [...repSec.querySelectorAll('h2, h3, h4')].find((el) => /repair queue/i.test(el.textContent || ''));
    const card = h ? h.closest('.card, section, div') : null;
    if (!card) return;

    let tbody = byId('u3sRepairQueueBody');
    if (!tbody) {
      const wrap = document.createElement('div');
      wrap.style.overflowX = 'auto';
      wrap.innerHTML =
        '<table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:13px;">' +
        '<thead><tr><th style="text-align:left;padding:6px;">Ticket</th><th style="text-align:left;padding:6px;">Customer</th><th style="text-align:left;padding:6px;">Type</th><th style="text-align:left;padding:6px;">Est. Cost</th><th style="text-align:left;padding:6px;">Bill</th></tr></thead>' +
        '<tbody id="u3sRepairQueueBody"></tbody></table>';
      card.appendChild(wrap);
      tbody = byId('u3sRepairQueueBody');
    }

    if (!Array.isArray(rows) || !rows.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="padding:8px;color:#64748b;">No open repair tickets yet.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map((t) => {
      const code = t.ticket_no || t.id || 'REP';
      const cust = t.customer_name || '-';
      const kind = t.item_type || t.item_category || 'Repair';
      const cost = t.estimated_cost || t.amount || 0;
      return (
        '<tr><td style="padding:6px;">' + code + '</td>' +
        '<td style="padding:6px;">' + cust + '</td>' +
        '<td style="padding:6px;">' + kind + '</td>' +
        '<td style="padding:6px;">Rs ' + cost + '</td>' +
        '<td style="padding:6px;"><button type="button" class="btn u3s-repair-bill-btn" data-rep-code="' + code + '" data-rep-cust="' + cust + '" data-rep-cost="' + cost + '">Repair Bill</button></td></tr>'
      );
    }).join('');
  }

  async function loadWorkshopAndRepairs(force) {
    const wsBox = byId('u3sWorkshopJobsList');
    const token = getToken();
    if (!token) {
      if (wsBox) wsBox.textContent = 'Sign in to load workshop jobs.';
      return;
    }
    if (loadedOnce && !force) return;
    try {
      const [ordRes, repRes] = await Promise.all([
        fetch('/api/orders', { headers: authHeaders() }),
        fetch('/api/claims/repairs', { headers: authHeaders() }).catch(() => null)
      ]);
      if (ordRes.status === 401) {
        if (wsBox) wsBox.textContent = 'Sign in to load workshop jobs.';
        return;
      }
      loadedOnce = true;
      if (wsBox && ordRes.ok) {
        const data = await ordRes.json();
        const list = Array.isArray(data) ? data : (Array.isArray(data.orders) ? data.orders : []);
        const jobs = list.filter((o) => String(o.order_status || '').toUpperCase() !== 'DELIVERED').slice(0, 15);
        wsBox.innerHTML = jobs.length
          ? '<table style="width:100%;border-collapse:collapse;"><thead><tr><th style="text-align:left;padding:6px;">Invoice</th><th style="text-align:left;padding:6px;">Customer</th><th style="text-align:left;padding:6px;">Stage</th><th style="text-align:left;padding:6px;">Update</th><th style="text-align:left;padding:6px;">Share</th></tr></thead><tbody>' +
            jobs.map((j) => {
              const cur = STAGES.includes(String(j.order_status || '').toUpperCase()) ? String(j.order_status).toUpperCase() : 'SENT';
              const opts = STAGES.map((s) => '<option value="' + s + '"' + (s === cur ? ' selected' : '') + '>' + s + '</option>').join('');
              return '<tr><td style="padding:6px;">' + (j.invoice_no || j.id) + '</td><td style="padding:6px;">' + (j.customer_name || '-') + '</td><td style="padding:6px;">' + cur + '</td><td style="padding:6px;"><select data-u3s-job-id="' + j.id + '" aria-label="Workshop stage">' + opts + '</select></td><td style="padding:6px;"><button type="button" class="btn u3s-ws-wa-btn" data-inv="' + String(j.invoice_no || j.id || '').replace(/"/g, '&quot;') + '" data-cust="' + String(j.customer_name || 'Customer').replace(/"/g, '&quot;') + '" data-stage="' + cur + '" data-phone="' + String(j.customer_phone || j.phone || '').replace(/\D/g, '') + '">WhatsApp</button></td></tr>';
            }).join('') + '</tbody></table>'
          : 'No active workshop jobs in queue.';
      }
      if (repRes && repRes.ok) {
        const rData = await repRes.json();
        const rows = Array.isArray(rData) ? rData : (Array.isArray(rData && rData.repairs) ? rData.repairs : []);
        renderRepairQueue(rows);
      }
    } catch (_) {
      if (wsBox) wsBox.textContent = 'Sign in to load workshop jobs.';
    }
  }

  async function downloadCsv(path, filename) {
    const shopSel = byId('shopSelect') || byId('activeShopSelect');
    const qs = shopSel && shopSel.value ? '?shop_id=' + encodeURIComponent(shopSel.value) : '';
    const res = await fetch(path + qs, { headers: authHeaders() });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  document.addEventListener('click', (e) => {
    if (!e.target) return;
    if (e.target.closest && e.target.closest('[role="tab"], .tab, .nav-tab, button, a')) {
      setTimeout(() => { hydrateCustomersAndCustom(); loadWorkshopAndRepairs(false); }, 120);
    }
    if (e.target.id === 'u3sExportGstBtn') downloadCsv('/api/exports/gst-summary', 'odisha-gst-summary.csv');
    if (e.target.id === 'u3sExportLedgerBtn') downloadCsv('/api/exports/ledger', 'erp-ledger-export.csv');
    const repBtn = e.target.closest ? e.target.closest('.u3s-repair-bill-btn') : null;
    if (repBtn) {
      const modal = byId('billModal');
      const body = modal && (modal.querySelector('#billPreview, .bill-preview, .modal-body') || modal);
      if (body) {
        body.querySelectorAll('.u3s-repair-receipt-banner').forEach((n) => n.remove());
        const banner = document.createElement('div');
        banner.className = 'u3s-repair-receipt-banner';
        banner.style.cssText = 'padding:10px;border:1px dashed #64748b;margin-bottom:10px;font-size:12px;';
        banner.textContent = 'REPAIR BILL | Ticket: ' + (repBtn.dataset.repCode || '-') + ' | Customer: ' + (repBtn.dataset.repCust || '-') + ' | Amount: Rs ' + (repBtn.dataset.repCost || '0');
        body.prepend(banner);
      }
      if (modal) modal.style.display = 'block';
      if (typeof window.print === 'function') window.print();
    }
  });

  window.addEventListener('u3s:auth-ready', () => {
    loadedOnce = false;
    hydrateCustomersAndCustom();
    loadWorkshopAndRepairs(true);
  });

  setInterval(() => {
    if (getToken() && !loadedOnce) {
      hydrateCustomersAndCustom();
      loadWorkshopAndRepairs(false);
    }
  }, 1500);
})();
/* U3S_CLEAN_RUNTIME_END */

/* U3S_MODAL_PRO_JS_START */
(function u3sModalProJs() {
  const byId = (id) => document.getElementById(id);

  function closeBillModal() {
    const modal = byId('billModal');
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.style.display = 'none';
    const slot = byId('u3sModalReceiptSlot');
    if (slot) slot.innerHTML = '';
  }

  function ensureSingleBox(modal) {
    // Hide any legacy/duplicate children so only .u3s-modal-box renders
    [...modal.children].forEach((ch) => {
      if (!ch.classList || !ch.classList.contains('u3s-modal-box')) {
        ch.setAttribute('data-u3s-legacy', '1');
        ch.style.setProperty('display', 'none', 'important');
      }
    });

    let box = modal.querySelector('.u3s-modal-box');
    if (box) return box;

    box = document.createElement('div');
    box.className = 'u3s-modal-box';

    const top = document.createElement('div');
    top.className = 'u3s-modal-top';
    top.innerHTML = '<strong>Invoice &amp; Repair Receipt</strong>';

    const xBtn = document.createElement('button');
    xBtn.type = 'button';
    xBtn.className = 'u3s-modal-close-x';
    xBtn.setAttribute('aria-label', 'Close modal');
    xBtn.textContent = '?';
    xBtn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); closeBillModal(); });
    top.appendChild(xBtn);

    const slot = document.createElement('div');
    slot.id = 'u3sModalReceiptSlot';
    slot.className = 'u3s-pro-receipt';

    const footer = document.createElement('div');
    footer.className = 'u3s-pro-footer-bar';

    const credit = document.createElement('span');
    credit.style.fontSize = '12px';
    credit.style.opacity = '0.78';
    credit.textContent = 'Designed & Developed by U3S Business Solutions';

    const actions = document.createElement('div');
    actions.className = 'u3s-pro-actions';

    const fmtSel = document.createElement('select');
    fmtSel.id = 'u3sPrintFormatSel';
    fmtSel.setAttribute('aria-label', 'Print Format');
    fmtSel.innerHTML = '<option value="A4">A4</option><option value="A5">A5</option><option value="90MM">90mm Thermal</option>';

    const printBtn = document.createElement('button');
    printBtn.type = 'button';
    printBtn.className = 'btn';
    printBtn.textContent = 'Print Bill';
    printBtn.addEventListener('click', () => window.print());

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); closeBillModal(); });

    actions.append(fmtSel, printBtn, closeBtn);
    footer.append(credit, actions);
    box.append(top, slot, footer);
    modal.appendChild(box);
    return box;
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t) return;

    const repBtn = t.closest ? t.closest('.u3s-repair-bill-btn') : null;
    if (repBtn) {
      e.preventDefault();
      e.stopPropagation();
      const modal = byId('billModal');
      if (!modal) return;
      const box = ensureSingleBox(modal);
      const slot = box.querySelector('#u3sModalReceiptSlot');
      const shopSel = byId('shopSelect') || byId('activeShopSelect');
      const shopName = shopSel && shopSel.selectedOptions && shopSel.selectedOptions[0]
        ? shopSel.selectedOptions[0].textContent.trim()
        : 'Image Jewellery & Opticals';

      slot.innerHTML =
        '<div class="u3s-pro-receipt-head">' +
          '<div><h3 style="margin:0;font-size:18px;">REPAIR JOB RECEIPT</h3><div style="font-size:12px;opacity:0.75;">Odisha, India Jurisdiction</div></div>' +
          '<div style="text-align:right;font-weight:600;">' + shopName + '</div>' +
        '</div>' +
        '<div class="u3s-pro-grid">' +
          '<div class="u3s-pro-kv"><small>Ticket No</small><strong>' + (repBtn.dataset.repCode || '-') + '</strong></div>' +
          '<div class="u3s-pro-kv"><small>Customer</small><strong>' + (repBtn.dataset.repCust || '-') + '</strong></div>' +
          '<div class="u3s-pro-kv"><small>Estimated / Bill Amount</small><strong>Rs ' + (repBtn.dataset.repCost || '0') + '</strong></div>' +
          '<div class="u3s-pro-kv"><small>Status</small><strong>Active Job Ticket</strong></div>' +
        '</div>' +
        '<div style="font-size:12px;opacity:0.8;">Terms: Retain this receipt for workshop handover and warranty verification.</div>';

      modal.style.display = 'flex';
      modal.classList.add('is-open');
      return;
    }

    const modal = byId('billModal');
    if (modal && modal.classList.contains('is-open')) {
      const closeHit = t === modal || (t.closest && t.closest('.u3s-modal-close-x, [data-close-modal], .modal-close, #closeBillModalBtn'));
      if (closeHit || (t.tagName === 'BUTTON' && /^close$/i.test((t.textContent || '').trim()) && modal.contains(t))) {
        e.preventDefault();
        closeBillModal();
      }
    }
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeBillModal();
  });

  // System-wide button & modal check helper (console-callable)
  window.u3sAuditButtons = function u3sAuditButtons() {
    const btns = [...document.querySelectorAll('button, [role="button"]')];
    const dead = btns.filter((b) => {
      const r = b.getBoundingClientRect();
      const hidden = r.width === 0 || r.height === 0;
      const noHandler = !b.onclick && !b.getAttribute('onclick') && b.type !== 'submit';
      return !hidden && noHandler && !b.dataset.u3sBound;
    });
    return { total: btns.length, potentiallyUnbound: dead.map((b) => (b.textContent || b.id || 'btn').trim()) };
  };
})();
/* U3S_MODAL_PRO_JS_END */

/* U3S_SHARE_BUTTONS_START */
(function u3sModalShareButtons() {
  const byId = (id) => document.getElementById(id);

  function buildShareText(modal) {
    const slot = modal && modal.querySelector('#u3sModalReceiptSlot');
    const raw = slot ? (slot.innerText || '').replace(/s+/g, ' ').trim() : '';
    const shopSel = byId('shopSelect') || byId('activeShopSelect');
    const shopName = shopSel && shopSel.selectedOptions && shopSel.selectedOptions[0]
      ? shopSel.selectedOptions[0].textContent.trim()
      : 'Image Jewellery & Opticals';
    return shopName + ' - ' + (raw || 'Invoice / Repair Receipt') + ' (Odisha, India)';
  }

  function ensureShareButtons() {
    const modal = byId('billModal');
    const actions = modal && modal.querySelector('.u3s-pro-actions');
    if (!modal || !actions) return;

    if (!actions.querySelector('#u3sShareWhatsAppBtn')) {
      const waBtn = document.createElement('button');
      waBtn.type = 'button';
      waBtn.id = 'u3sShareWhatsAppBtn';
      waBtn.className = 'btn';
      waBtn.textContent = 'Share WhatsApp';
      waBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const text = encodeURIComponent(buildShareText(modal));
        window.open('https://wa.me/?text=' + text, '_blank', 'noopener,noreferrer');
      });
      actions.insertBefore(waBtn, actions.lastElementChild || null);
    }

    if (!actions.querySelector('#u3sShareEmailBtn')) {
      const mailBtn = document.createElement('button');
      mailBtn.type = 'button';
      mailBtn.id = 'u3sShareEmailBtn';
      mailBtn.className = 'btn';
      mailBtn.textContent = 'Share Email';
      mailBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const bodyText = buildShareText(modal);
        const subject = encodeURIComponent('Receipt - ' + (bodyText.split(' - ')[0] || 'U3S ERP'));
        const body = encodeURIComponent(bodyText);
        window.location.href = 'mailto:?subject=' + subject + '&body=' + body;
      });
      actions.insertBefore(mailBtn, actions.lastElementChild || null);
    }
  }

  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('.u3s-repair-bill-btn, [data-open-bill], .open-bill-btn')) {
      setTimeout(ensureShareButtons, 60);
    }
  }, true);

  setTimeout(ensureShareButtons, 800);
})();
/* U3S_SHARE_BUTTONS_END */

/* U3S_WS_WA_SHARE_START */
(function u3sWorkshopWhatsAppShare() {
  const byId = (id) => document.getElementById(id);

  document.addEventListener('change', (e) => {
    const sel = e.target && e.target.matches ? (e.target.matches('select[data-u3s-job-id]') ? e.target : null) : null;
    if (!sel) return;
    const row = sel.closest('tr');
    if (!row) return;
    const stageCell = row.children[2];
    if (stageCell) stageCell.textContent = sel.value;
    const btn = row.querySelector('.u3s-ws-wa-btn');
    if (btn) btn.dataset.stage = sel.value;
  });

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.u3s-ws-wa-btn') : null;
    if (!btn) return;
    e.preventDefault();
    const shopSel = byId('shopSelect') || byId('activeShopSelect');
    const shopName = shopSel && shopSel.selectedOptions && shopSel.selectedOptions[0]
      ? shopSel.selectedOptions[0].textContent.trim()
      : 'Image Jewellery & Opticals';
    const inv = btn.dataset.inv || '-';
    const cust = btn.dataset.cust || 'Customer';
    const stage = btn.dataset.stage || 'UPDATED';
    const rawPhone = String(btn.dataset.phone || '').replace(/\D/g, '');
    const phone = rawPhone.length === 10 ? '91' + rawPhone : rawPhone;
    const msg =
      'Hello ' + cust + ',\n' +
      'Your order/workshop job status at *' + shopName + '*:\n' +
      'Invoice: ' + inv + '\n' +
      'Current Stage: *' + stage + '*\n' +
      'Thank you!';
    const url = (phone ? 'https://wa.me/' + phone : 'https://wa.me/') + '?text=' + encodeURIComponent(msg);
    window.open(url, '_blank', 'noopener,noreferrer');
  });
})();
/* U3S_WS_WA_SHARE_END */

/* U3S_ITEM4_5_START */
(function u3sRepairBillAndPrintFormats() {
  const byId = (id) => document.getElementById(id);

  function fmtPhone(raw) {
    const d = String(raw || '').replace(/\D/g, '');
    if (!d) return '';
    return d.length === 10 ? '91' + d : d;
  }

  function applyPrintFormatAttr() {
    const modal = byId('billModal');
    const sel = byId('u3sPrintFormatSel');
    if (!modal || !sel) return;
    const mode = sel.value || 'A4';
    modal.setAttribute('data-print-format', mode);
    document.body.setAttribute('data-u3s-print-format', mode);
  }

  function hydrateRepairBillData(btn, rows) {
    if (!btn) return;
    const code = btn.dataset.repCode || '';
    const match = Array.isArray(rows)
      ? rows.find((r) => String(r.ticket_no || r.id || '') === String(code))
      : null;
    if (!match) return;
    if (match.customer_phone) btn.dataset.repPhone = match.customer_phone;
    if (match.customer_email) btn.dataset.repEmail = match.customer_email;
    if (match.advance_paid != null) btn.dataset.repAdvance = String(match.advance_paid);
    if (match.balance_due != null) btn.dataset.repBalance = String(match.balance_due);
    if (match.due_amount != null && !btn.dataset.repBalance) btn.dataset.repBalance = String(match.due_amount);
    if (match.damage_notes || match.item_description) {
      btn.dataset.repNotes = String(match.damage_notes || match.item_description);
    }
    if (match.gstin) btn.dataset.repGstin = String(match.gstin);
    if (match.hsn_code) btn.dataset.repHsn = String(match.hsn_code);
  }

  const origFetch = window.fetch;
  if (origFetch && !window.__u3sRepairFetchHooked) {
    window.__u3sRepairFetchHooked = true;
    window.fetch = async function (...args) {
      const res = await origFetch.apply(this, args);
      const url = String((args[0] && args[0].url) || args[0] || '');
      if (url.includes('/api/claims/repairs') && res.ok) {
        try {
          const clone = res.clone();
          const data = await clone.json();
          const rows = Array.isArray(data) ? data : (Array.isArray(data && data.repairs) ? data.repairs : []);
          window.__u3sLatestRepairs = rows;
          setTimeout(() => {
            document.querySelectorAll('.u3s-repair-bill-btn').forEach((b) => hydrateRepairBillData(b, rows));
          }, 120);
        } catch (_) {}
      }
      return res;
    };
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t) return;

    const repBtn = t.closest ? t.closest('.u3s-repair-bill-btn') : null;
    if (repBtn) {
      hydrateRepairBillData(repBtn, window.__u3sLatestRepairs || []);
      setTimeout(() => {
        const modal = byId('billModal');
        const slot = modal && modal.querySelector('#u3sModalReceiptSlot');
        if (!modal || !slot) return;

        const ticket = repBtn.dataset.repCode || '-';
        const cust = repBtn.dataset.repCust || '-';
        const amt = Number(repBtn.dataset.repCost || 0);
        const adv = Number(repBtn.dataset.repAdvance || 0);
        const bal = repBtn.dataset.repBalance !== undefined ? Number(repBtn.dataset.repBalance) : Math.max(0, amt - adv);
        const notes = repBtn.dataset.repNotes || 'Standard repair / servicing';
        const gstin = repBtn.dataset.repGstin || 'Odisha GST (As per shop profile)';
        const hsn = repBtn.dataset.repHsn || '9987 / 7113';
        const phone = fmtPhone(repBtn.dataset.repPhone || '');
        const email = (repBtn.dataset.repEmail || '').trim();
        const shopSel = byId('shopSelect') || byId('activeShopSelect');
        const shopName = shopSel && shopSel.selectedOptions && shopSel.selectedOptions[0]
          ? shopSel.selectedOptions[0].textContent.trim()
          : 'Image Jewellery & Opticals';

        slot.innerHTML =
          '<div class="u3s-pro-receipt-head">' +
            '<div><h3 style="margin:0;font-size:18px;">REPAIR JOB RECEIPT</h3><div style="font-size:12px;opacity:0.78;">Odisha, India Jurisdiction | GSTIN: ' + gstin + ' | HSN: ' + hsn + '</div></div>' +
            '<div style="text-align:right;font-weight:600;">' + shopName + '</div>' +
          '</div>' +
          '<div class="u3s-pro-grid">' +
            '<div class="u3s-pro-kv"><small>Ticket No</small><strong>' + ticket + '</strong></div>' +
            '<div class="u3s-pro-kv"><small>Customer</small><strong>' + cust + '</strong></div>' +
            '<div class="u3s-pro-kv"><small>Estimated / Advance / Balance</small><strong>Rs ' + amt.toFixed(2) + ' / Rs ' + adv.toFixed(2) + ' / Rs ' + bal.toFixed(2) + '</strong></div>' +
            '<div class="u3s-pro-kv"><small>Item &amp; Fault Notes</small><strong>' + notes + '</strong></div>' +
          '</div>' +
          '<div style="font-size:12px;opacity:0.82;">Contact: ' + (phone || 'Not on file') + (email ? ' | ' + email : '') + ' | Retain receipt for handover &amp; warranty.</div>';

        const summary = shopName + ' | Ticket: ' + ticket + ' | Customer: ' + cust + ' | Notes: ' + notes + ' | Total: Rs ' + amt.toFixed(2) + ' | Adv: Rs ' + adv.toFixed(2) + ' | Bal: Rs ' + bal.toFixed(2) + ' | GSTIN: ' + gstin + ' | HSN: ' + hsn;
        const waBtn = byId('u3sShareWhatsAppBtn');
        if (waBtn) {
          waBtn.onclick = (ev) => {
            ev.preventDefault();
            const base = phone ? 'https://wa.me/' + phone : 'https://wa.me/';
            window.open(base + '?text=' + encodeURIComponent(summary), '_blank', 'noopener,noreferrer');
          };
        }
        const mailBtn = byId('u3sShareEmailBtn');
        if (mailBtn) {
          mailBtn.onclick = (ev) => {
            ev.preventDefault();
            const subj = encodeURIComponent('Repair Receipt ' + ticket + ' - ' + shopName);
            const to = encodeURIComponent(email);
            window.location.href = 'mailto:' + to + '?subject=' + subj + '&body=' + encodeURIComponent(summary);
          };
        }
        applyPrintFormatAttr();
      }, 40);
    }

    if (t.id === 'u3sPrintFormatSel') applyPrintFormatAttr();
  }, true);

  document.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'u3sPrintFormatSel') applyPrintFormatAttr();
  });

  const origPrint = window.print.bind(window);
  window.print = function () {
    applyPrintFormatAttr();
    return origPrint();
  };
})();
/* U3S_ITEM4_5_END */
