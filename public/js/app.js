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

const themeBtn = $('themeBtn') || $('themeToggleBtn');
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
  const o = data.order || {};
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
  if (!btn || btn.dataset.wiredAllShops) return;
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

    for (const targetId of targets) {
      const savePayload = applyAll
        ? { default_print_format: payload.default_print_format, tagline: payload.tagline || undefined }
        : payload;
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
    alert(applyAll ? 'Default print format applied across all shops.' : 'Shop branding saved.');
  };
})();
