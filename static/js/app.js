/* ============================================================
   JalSetu app — auth, routing, booking, live tracking, dashboards
   ============================================================ */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const WARDS = ['Patia', 'Chandrasekharpur', 'Jaydev Vihar', 'Saheed Nagar', 'Nayapalli', 'Khandagiri', 'Old Town', 'Tamando'];
const SIZE_LIST = [1000, 2000, 5000];
const BASE_PRICE = { 1000: 480, 2000: 850, 5000: 1900 };
const SLOTS = ['Today 4-6 PM', 'Today 6-8 PM', 'Tomorrow 8-10 AM', 'Tomorrow 4-6 PM'];
const PAYMENTS = ['UPI', 'Cash on delivery'];
const OWNER_PAYEE = { name: 'Priyabrata Biswal', phone: '7735911506', upi_id: '7735911506@ibl' };
const CATEGORIES = ['Late delivery', 'Quantity short', 'Water quality', 'Billing issue', 'App problem', 'Other'];
const WARD_AREAS = {
  'Patia': [20.3550, 85.8170], 'Chandrasekharpur': [20.3210, 85.8180],
  'Jaydev Vihar': [20.3010, 85.8260], 'Saheed Nagar': [20.2930, 85.8440],
  'Nayapalli': [20.2970, 85.8180], 'Khandagiri': [20.2530, 85.7780],
  'Old Town': [20.2400, 85.8390], 'Tamando': [20.2500, 85.7200]
};
const DEPOT_LL = [20.3495, 85.8090];

const STATUS_META = {
  pending: ['Finding tanker', 'warn'], assigned: ['Assigned', 'info'],
  en_route: ['On the way', 'live'], delivered: ['Delivered', 'ok'], cancelled: ['Cancelled', 'muted']
};
const TANKER_STATUS = {
  available: ['Available', 'ok'], assigned: ['Assigned', 'warn'],
  on_trip: ['On trip', 'live'], offline: ['Offline', 'muted']
};

const ICONS = {
  overview: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1v-7.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  book: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11Z" stroke="currentColor" stroke-width="1.7"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  bookings: '<path d="M7 3h10a1 1 0 0 1 1 1v17l-6-4-6 4V4a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  fleet: '<path d="M3 16V8a1 1 0 0 1 1-1h9v9H3Zm10-6h4l3 3v3h-7v-6Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="7" cy="17.5" r="1.9" stroke="currentColor" stroke-width="1.5"/><circle cx="17" cy="17.5" r="1.9" stroke="currentColor" stroke-width="1.5"/>',
  support: '<path d="M4 12a8 8 0 0 1 16 0v4a2 2 0 0 1-2 2h-2v-6h4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M4 12v4a2 2 0 0 0 2 2h2v-6H4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  trips: '<path d="M5 19c3-1 3-6 7-6s4 5 7 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="5" cy="6" r="2" stroke="currentColor" stroke-width="1.6"/><circle cx="19" cy="6" r="2" stroke="currentColor" stroke-width="1.6"/><path d="M7 6h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  chart: '<path d="M4 19V9m5 10V5m5 14v-7m5 7V8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  complaints: '<path d="M12 4 3 20h18L12 4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 10v4m0 2.5v.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  bell: '<path d="M18 15.5V11a6 6 0 1 0-12 0v4.5L4.5 18h15L18 15.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'
};

const S = {
  user: null, page: null, maps: {}, charts: {}, timers: [],
  bookings: [], overview: null, notifTimer: null, sortKey: 'all'
};

/* ------------------------------ helpers ------------------------------ */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
const litres = (n) => Number(n || 0).toLocaleString('en-IN') + ' L';
const initials = (name) => String(name || '?').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function ago(iso) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  return Math.floor(diff / 86400) + 'd ago';
}
const chip = (status) => {
  const meta = STATUS_META[status] || [status, 'dark'];
  return `<span class="status ${meta[1]}">${meta[0]}</span>`;
};
const tchip = (status) => {
  const meta = TANKER_STATUS[status] || [status, 'dark'];
  return `<span class="status ${meta[1]}">${meta[0]}</span>`;
};

function toast(message, type = '') {
  const root = $('#toastRoot');
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 3400);
  setTimeout(() => el.remove(), 3800);
}

function clearTimers() {
  S.timers.forEach((t) => clearInterval(t));
  S.timers = [];
  if (S.trackPoll) { clearInterval(S.trackPoll); S.trackPoll = null; }
}
function destroyCharts() {
  Object.values(S.charts).forEach((c) => { try { c.destroy(); } catch (_) {} });
  S.charts = {};
}

/* ------------------------------ api ------------------------------ */
async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('js_token');
  if (token) headers.Authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch('/api' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (_) {
    throw new Error('Network error. Please check your connection.');
  }
  let data = null;
  try { data = await res.json(); } catch (_) { /* no body */ }
  if (!res.ok) {
    const detail = data && data.detail;
    const message = typeof detail === 'string' ? detail : 'Please check the form and try again.';
    const err = new Error(message);
    err.status = res.status;
    if (res.status === 401 && !path.startsWith('/auth')) logout(true);
    throw err;
  }
  return data;
}

/* ------------------------------ session ------------------------------ */
function setSession(payload) {
  localStorage.setItem('js_token', payload.token);
  localStorage.setItem('js_user', JSON.stringify(payload.user));
  S.user = payload.user;
}
function logout(silent) {
  localStorage.removeItem('js_token');
  localStorage.removeItem('js_user');
  S.user = null;
  clearTimers();
  clearInterval(S.notifTimer);
  destroyCharts();
  closeModal();
  if (!silent) toast('Signed out.');
  showAuth();
}

/* ------------------------------ maps ------------------------------ */
function baseMap(elId, center, zoom = 12.6) {
  const el = document.getElementById(elId);
  if (!el) return null;
  if (S.maps[elId]) { S.maps[elId].remove(); delete S.maps[elId]; }
  const map = L.map(el, { zoomControl: false, attributionControl: false }).setView(center, zoom);
  L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'], maxZoom: 20, attribution: '© Google'
  }).addTo(map);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  S.maps[elId] = map;
  setTimeout(() => map.invalidateSize(), 160);
  return map;
}

function truckIcon(hue) {
  return L.divIcon({
    className: 'vehicle-marker',
    html: `<div class="vehicle" style="--h:${hue}"><svg viewBox="0 0 24 24" fill="none"><path d="M3 16V8a1 1 0 0 1 1-1h9v9H3Zm10-6h4l3 3v3h-7v-6Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="7" cy="17.5" r="1.8" stroke="currentColor" stroke-width="1.4"/><circle cx="17" cy="17.5" r="1.8" stroke="currentColor" stroke-width="1.4"/></svg></div>`,
    iconSize: [36, 36], iconAnchor: [18, 18]
  });
}

function drawTrack(elId, track) {
  const map = baseMap(elId, [track.origin.lat, track.origin.lng], 12.8);
  if (!map) return null;
  const route = track.polyline.map((p) => [p[0], p[1]]);
  L.polyline(route, { color: '#22d3ee', weight: 3, dashArray: '6 9', opacity: 0.9 }).addTo(map);
  L.circleMarker(route[0], { radius: 6, color: '#34d399', weight: 2, fillColor: '#34d399', fillOpacity: 0.4 })
    .addTo(map).bindTooltip('JalSetu Depot', { direction: 'top', className: 'map-label' });
  L.circleMarker(route[route.length - 1], { radius: 7, color: '#f472b6', weight: 2, fillColor: '#f472b6', fillOpacity: 0.35 })
    .addTo(map).bindTooltip('Your address', { direction: 'top', className: 'map-label' });
  const marker = L.marker([track.position.lat, track.position.lng], { icon: truckIcon(190) }).addTo(map);
  map.fitBounds(L.latLngBounds(route).pad(0.35));
  return { map, marker };
}

function drawDestMap(elId, origin, dest, label = 'Customer location') {
  if (!origin || !dest) return null;
  const map = baseMap(elId, [dest.lat, dest.lng], 12.8);
  if (!map) return null;
  L.polyline([[origin.lat, origin.lng], [dest.lat, dest.lng]],
    { color: '#22d3ee', weight: 2.5, dashArray: '4 10', opacity: 0.7 }).addTo(map);
  L.circleMarker([origin.lat, origin.lng], { radius: 6, color: '#34d399', weight: 2, fillColor: '#34d399', fillOpacity: 0.4 })
    .addTo(map).bindTooltip('JalSetu Depot', { direction: 'top', className: 'map-label' });
  L.circleMarker([dest.lat, dest.lng], { radius: 8, color: '#f472b6', weight: 2, fillColor: '#f472b6', fillOpacity: 0.35 })
    .addTo(map).bindTooltip(label, { direction: 'top', className: 'map-label' });
  map.fitBounds(L.latLngBounds([[origin.lat, origin.lng], [dest.lat, dest.lng]]).pad(0.4));
  return { map };
}

function drawFleetMap(elId, fleet) {
  const map = baseMap(elId, DEPOT_LL, 12.3);
  if (!map) return null;
  const markers = {};
  Object.entries(WARD_AREAS).forEach(([name, coords]) => {
    L.circleMarker(coords, { radius: 4.5, color: '#22d3ee', weight: 1.2, fillColor: '#22d3ee', fillOpacity: 0.2 })
      .addTo(map).bindTooltip(name, { direction: 'top', className: 'map-label' });
  });
  fleet.forEach((t) => {
    const marker = L.marker([t.lat, t.lng], { icon: truckIcon(t.hue) }).addTo(map);
    marker.bindPopup(`<b>${esc(t.name)}</b><br>${esc(t.reg_no)}<br>${litres(t.capacity_l)} · ★ ${t.rating}<br>${tchip(t.status)}`);
    markers[t.id] = marker;
  });
  return { map, markers };
}

/* ------------------------------ modal ------------------------------ */
function openModal(html, { wide = false } = {}) {
  document.removeEventListener('keydown', escHandler);
  $('#modalRoot').innerHTML = `<div class="modal-overlay" id="modalOverlay"><div class="modal ${wide ? 'wide' : ''}">${html}</div></div>`;
  const overlay = $('#modalOverlay');
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
  $$('#modalRoot [data-close]').forEach((b) => b.addEventListener('click', closeModal));
  document.addEventListener('keydown', escHandler);
  setTimeout(() => {
    Object.values(S.maps).forEach((m) => { try { m.invalidateSize(); } catch (_) {} });
  }, 180);
}
function escHandler(e) { if (e.key === 'Escape') closeModal(); }
function closeModal() {
  if (S.trackPoll) { clearInterval(S.trackPoll); S.trackPoll = null; }
  $('#modalRoot').innerHTML = '';
  document.removeEventListener('keydown', escHandler);
}

/* ------------------------------ auth screen ------------------------------ */
function showAuth() {
  $('#shell').classList.add('hidden');
  $('#authScreen').classList.remove('hidden');
  const wardSelect = $('#regWard');
  if (wardSelect && !wardSelect.options.length) {
    wardSelect.innerHTML = WARDS.map((w) => `<option value="${w}">${w}</option>`).join('');
  }
  $('#loginPane').classList.remove('hidden');
  $('#registerPane').classList.add('hidden');
}

function roleLabel(role) { return { admin: 'Shop owner', driver: 'Staff' }[role] || 'Customer'; }

function showShell() {
  $('#authScreen').classList.add('hidden');
  $('#shell').classList.remove('hidden');
  buildSidebar();
  const hue = 190;
  const avatar = $('#avatarBtn');
  avatar.textContent = initials(S.user.name);
  avatar.style.background = `linear-gradient(140deg, hsl(${hue} 70% 30%), #1e3a8a)`;
  $('#roleChip').textContent = roleLabel(S.user.role);
  $('#roleChip').style.setProperty('--h', hue);
  go('overview');
  loadNotifications(true);
  clearInterval(S.notifTimer);
  S.notifTimer = setInterval(() => loadNotifications(false), 30000);
}

function buildSidebar() {
  const nav = {
    citizen: [
      ['overview', 'Overview', 'overview'], ['book', 'Book water', 'book'],
      ['bookings', 'My bookings', 'bookings'], ['fleet', 'Live fleet', 'fleet'], ['support', 'Support', 'support']
    ],
    driver: [
      ['overview', 'Driver hub', 'overview'], ['trips', 'My trips', 'trips'], ['support', 'Support', 'support']
    ],
    admin: [
      ['overview', 'Order desk', 'chart'], ['bookings', 'All orders', 'bookings'],
      ['fleet', 'My fleet', 'fleet'], ['complaints', 'Complaints', 'complaints']
    ]
  }[S.user.role] || [];
  $('#sideNav').innerHTML = nav.map(([page, label, icon]) =>
    `<button data-page="${page}"><svg viewBox="0 0 24 24" fill="none">${ICONS[icon]}</svg>${label}</button>`
  ).join('');
  $$('#sideNav button').forEach((b) => b.addEventListener('click', () => {
    go(b.dataset.page);
    closeSidebar();
  }));
  $('#sideUser').innerHTML = `
    <span class="avatar" style="width:34px;height:34px;flex:0 0 34px">${initials(S.user.name)}</span>
    <span><span class="u-name">${esc(S.user.name)}</span><br><span class="u-role">${esc(roleLabel(S.user.role))} · ${esc(S.user.ward)}</span></span>`;
}

/* ------------------------------ router ------------------------------ */
const PAGE_META = {
  overview: { citizen: ['Overview', 'Your water, on the map.', citizenOverview], driver: ['Driver hub', 'Jobs, trips and earnings at a glance.', driverDashboard], admin: ['Order desk', 'Every order, customer and location — your shop in one console.', adminOverview] },
  book: { citizen: ['Book water', 'Fixed price, verified tanker, live tracking.', citizenBook] },
  bookings: { citizen: ['My bookings', 'Every delivery, with live status.', citizenBookings], admin: ['All orders', 'Every order your shop has received.', adminBookings] },
  fleet: { citizen: ['Live fleet', 'Tankers moving around Bhubaneswar.', citizenFleet], admin: ['My fleet', 'Availability, ratings and owners.', adminFleet] },
  support: { citizen: ['Support', 'Raise a complaint, track resolution.', citizenSupport], driver: ['Support', 'Raise an issue with the water desk.', citizenSupport] },
  trips: { driver: ['My trips', 'Everything your tankers have run.', driverTrips] },
  complaints: { admin: ['Complaints', 'Customer issues awaiting action.', adminComplaints] }
};

function go(page) {
  const meta = PAGE_META[page] && PAGE_META[page][S.user.role];
  if (!meta) return;
  S.page = page;
  $$('#sideNav button').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  $('#pageTitle').textContent = meta[0];
  $('#pageSub').textContent = meta[1];
  renderPage();
}

async function renderPage() {
  clearTimers();
  destroyCharts();
  const meta = PAGE_META[S.page][S.user.role];
  const view = $('#view');
  view.innerHTML = '<div class="panel"><p class="muted small">Loading…</p></div>';
  try {
    await meta[2]();
  } catch (err) {
    view.innerHTML = `<div class="panel empty"><div class="empty-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M12 8v5m0 3v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6"/></svg></div><h3>Could not load this view</h3><p>${esc(err.message)}</p><button class="btn btn-outline btn-sm" onclick="location.reload()">Reload</button></div>`;
  }
}

/* ============================================================
   CITIZEN
   ============================================================ */
async function citizenOverview() {
  const bookings = await api('/bookings');
  S.bookings = bookings;
  const active = bookings.find((b) => b.status === 'en_route') || bookings.find((b) => b.status === 'assigned') || bookings.find((b) => b.status === 'pending');
  const delivered = bookings.filter((b) => b.status === 'delivered');
  const liters = delivered.reduce((s, b) => s + b.liters, 0);
  const spent = delivered.reduce((s, b) => s + b.amount, 0);

  const hero = active ? `
    <div class="grid cols-2-1">
      <section class="panel pad-lg">
        <div class="track-title">${chip(active.status)}<span class="bc-code mono">${esc(active.code)}</span></div>
        <h2 style="margin-top:12px;font-size:23px">${active.status === 'pending' ? 'Waiting for the shop to accept' : `${active.tanker ? esc(active.tanker.name) : 'Tanker'} <span class="muted" style="font-weight:400">${active.status === 'en_route' ? 'is on the way' : 'is assigned'}</span>`}</h2>
        <p class="muted small" style="margin-top:6px">${esc(active.address)} · ${litres(active.liters)}</p>
        <div class="eta-big" style="margin-top:18px"><b id="ovEta">${active.track ? active.track.eta_min : '—'}</b><span>${active.status === 'pending' ? 'your order is with the shop' : 'min estimated arrival'}</span></div>
        <div class="progress" style="margin-top:12px"><i id="ovProg" style="width:${Math.round(((active.track && active.track.progress) || 0) * 100)}%"></i></div>
        <div class="progress-labels"><span>JalSetu depot</span><span>Your address</span></div>
        <div class="track-facts" style="margin-top:16px">
          <div class="fact"><span>Tanker</span><b>${active.tanker ? esc(active.tanker.name) + ' · ' + esc(active.tanker.reg_no) : '—'}</b></div>
          ${active.driver && active.driver.name ? `<div class="fact"><span>Delivery driver</span><b>${esc(active.driver.name)}<br><a href="tel:${esc(active.driver.phone || '')}" style="color:var(--aqua-2)">${esc(active.driver.phone || '—')}</a></b></div>` : ''}
          <div class="fact"><span>Slot</span><b>${esc(active.slot)}</b></div>
          <div class="fact"><span>Amount</span><b>${money(active.amount)}</b></div>
          <div class="fact"><span>Delivery OTP</span><b class="mono">${esc(active.otp)}</b></div>
        </div>
        <div class="btn-row" style="margin-top:18px">
          <button class="btn btn-primary btn-sm" data-open="${active.id}">Open live tracking</button>
          <button class="btn btn-outline btn-sm" data-go="bookings">All bookings</button>
        </div>
      </section>
      <div class="map-card"><div class="map-shell" id="ovMap"></div></div>
    </div>`
    : `<section class="panel empty"><div class="empty-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11Z" stroke="currentColor" stroke-width="1.6"/></svg></div>
        <h3>No live delivery right now</h3><p>Your tap is quiet — book a verified tanker and follow it here on the map.</p>
        <button class="btn btn-primary btn-sm" data-go="book">Book water now</button></section>`;

  $('#view').innerHTML = `
    <div class="panel" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
      <div><span class="kicker">Namaskar</span><h2 style="font-size:22px;margin-top:4px">${esc(S.user.name.split(' ')[0])}, how is the water situation today?</h2>
      <p class="muted small" style="margin-top:4px">Ward ${esc(S.user.ward)} · Summer 2026 pilot</p></div>
      <button class="btn btn-primary" data-go="book">Book a tanker</button>
    </div>
    ${hero}
    <div class="quick-grid">
      <button class="quick-card" data-go="book"><span class="quick-icon"><svg viewBox="0 0 24 24" fill="none">${ICONS.book}</svg></span><span><b>Book water</b><span>Fixed price in 60 seconds</span></span></button>
      <button class="quick-card" data-go="fleet"><span class="quick-icon"><svg viewBox="0 0 24 24" fill="none">${ICONS.fleet}</svg></span><span><b>Live fleet</b><span>See tankers near your ward</span></span></button>
      <button class="quick-card" data-go="support"><span class="quick-icon"><svg viewBox="0 0 24 24" fill="none">${ICONS.support}</svg></span><span><b>Support</b><span>Complaints &amp; resolutions</span></span></button>
    </div>
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Deliveries received</div><div class="kpi-value">${delivered.length}</div><div class="kpi-sub">all time</div></div>
      <div class="kpi"><div class="kpi-label">Water received</div><div class="kpi-value">${(liters / 1000).toFixed(1)}k L</div><div class="kpi-sub">${litres(liters)}</div></div>
      <div class="kpi"><div class="kpi-label">Total spent</div><div class="kpi-value">${money(spent)}</div><div class="kpi-sub">across ${delivered.length} invoices</div></div>
    </div>
    <section class="panel">
      <div class="panel-head"><h2>Recent activity</h2><button class="linkbtn" data-go="bookings">View all</button></div>
      <div class="booking-list">${bookings.slice(0, 4).map(compactBooking).join('') || '<p class="muted small">No bookings yet.</p>'}</div>
    </section>`;

  if (active) {
    const refs = active.track ? drawTrack('ovMap', active.track) : null;
    S.timers.push(setInterval(async () => {
      try {
        const fresh = await api('/bookings/' + active.id);
        if (fresh.status !== active.status) {
          if (fresh.status === 'delivered') toast('Your water has been delivered. Please rate the trip.', 'success');
          if (S.page === 'overview') renderPage();
          return;
        }
        const etaEl = $('#ovEta'), progEl = $('#ovProg');
        if (!etaEl || !progEl || !fresh.track) return;
        etaEl.textContent = fresh.track.eta_min;
        progEl.style.width = Math.round(fresh.track.progress * 100) + '%';
        if (refs) refs.marker.setLatLng([fresh.track.position.lat, fresh.track.position.lng]);
      } catch (_) { /* ignore transient */ }
    }, 5000));
  }
}

function compactBooking(b) {
  return `<div class="booking-card" data-open="${b.id}">
    <div class="bc-top"><span class="bc-code mono">${esc(b.code)}</span>${chip(b.status)}</div>
    <div class="bc-main">
      <div><div class="bc-title">${litres(b.liters)} <span>· ${esc(b.ward)}</span></div>
        <div class="bc-meta"><span>${fmtDate(b.created_at)}</span><span>${b.tanker ? esc(b.tanker.name) : 'Awaiting acceptance'}</span></div></div>
      <div class="bc-amount">${money(b.amount)}</div>
    </div>
  </div>`;
}

async function citizenBook() {
  let liters = 2000, slot = SLOTS[0], payment = PAYMENTS[0], quoteData = null;
  $('#view').innerHTML = `
    <div class="book-grid">
      <section class="panel pad-lg">
        <div class="panel-head"><div><h2>Book a water tanker</h2><p class="muted small">The shop accepts your order and assigns a verified tanker. Track it live.</p></div></div>
        <form class="form" id="bookForm" novalidate>
          <div class="form-row">
            <label>Ward<select id="bookWard">${WARDS.map((w) => `<option ${w === S.user.ward ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
            <label>Payment<input value="UPI to 7735911506 · or cash at delivery" disabled /></label>
          </div>
          <label>Delivery address<textarea id="bookAddress" placeholder="House / plot number, street, landmark" maxlength="200"></textarea></label>
          <div>
            <span class="form-note" style="display:block;margin-bottom:8px">Tank size</span>
            <div class="size-grid" id="sizeGrid">
              ${SIZE_LIST.map((s) => `<button type="button" class="size-option ${s === liters ? 'selected' : ''}" data-size="${s}"><b>${s.toLocaleString('en-IN')} L</b><span>from ${money(BASE_PRICE[s])}</span></button>`).join('')}
            </div>
          </div>
          <div>
            <span class="form-note" style="display:block;margin-bottom:8px">Delivery slot</span>
            <div class="pill-options" id="slotPills">${SLOTS.map((s) => `<button type="button" class="pill-option ${s === slot ? 'selected' : ''}" data-slot="${s}">${s}</button>`).join('')}</div>
          </div>
          <div>
            <span class="form-note" style="display:block;margin-bottom:8px">Payment preference</span>
            <div class="pill-options" id="payPills">${PAYMENTS.map((p) => `<button type="button" class="pill-option ${p === payment ? 'selected' : ''}" data-pay="${p}">${p}</button>`).join('')}</div>
            <p class="form-note" style="margin-top:8px">Online UPI payments go to <b>${OWNER_PAYEE.name} · ${OWNER_PAYEE.phone}</b>. No card details are stored.</p>
          </div>
          <button class="btn btn-primary btn-block" id="bookBtn" disabled>Confirm booking</button>
          <p class="form-note">The delivery OTP appears on your booking — share it only when the water arrives.</p>
        </form>
      </section>
      <aside class="quote-card">
        <div class="panel">
          <div class="panel-head"><h3>Your quote</h3><span class="status info">Live</span></div>
          <div id="quoteBody"><p class="quote-hint">Enter your delivery address to see the exact price, distance and ETA before you book.</p></div>
          <p class="quote-hint" style="margin-top:14px">Prices include water, road distance and 5% GST. No hidden charges at the gate.</p>
        </div>
      </aside>
    </div>`;

  const quoteBody = $('#quoteBody');
  const bookBtn = $('#bookBtn');
  let debounce = null;

  function paintSelections() {
    $$('#sizeGrid .size-option').forEach((b) => b.classList.toggle('selected', Number(b.dataset.size) === liters));
    $$('#slotPills .pill-option').forEach((b) => b.classList.toggle('selected', b.dataset.slot === slot));
    $$('#payPills .pill-option').forEach((b) => b.classList.toggle('selected', b.dataset.pay === payment));
  }

  async function refreshQuote() {
    const ward = $('#bookWard').value;
    const address = $('#bookAddress').value.trim();
    if (address.length < 5) {
      quoteData = null;
      bookBtn.disabled = true;
      quoteBody.innerHTML = '<p class="quote-hint">Enter your delivery address to see the exact price, distance and ETA before you book.</p>';
      return;
    }
    try {
      quoteData = await api('/quote', { method: 'POST', body: { ward, liters, address } });
      quoteBody.innerHTML = `
        <div class="quote-line"><span>${litres(liters)} water</span><b>${money(quoteData.water_charge)}</b></div>
        <div class="quote-line"><span>Delivery · ${quoteData.distance_km} km</span><b>${money(quoteData.delivery_charge)}</b></div>
        <div class="quote-line"><span>GST (5%)</span><b>${money(quoteData.gst)}</b></div>
        <div class="quote-total"><span>Total payable</span><b>${money(quoteData.total)}</b></div>
        <div class="info-strip" style="margin-top:14px"><b>ETA ≈ ${quoteData.eta_min} min</b> from JalSetu depot after pickup.</div>`;
      bookBtn.disabled = false;
    } catch (err) {
      bookBtn.disabled = true;
      quoteBody.innerHTML = `<p class="quote-hint">${esc(err.message)}</p>`;
    }
  }

  $$('#sizeGrid .size-option').forEach((b) => b.addEventListener('click', () => {
    liters = Number(b.dataset.size); paintSelections(); refreshQuote();
  }));
  $('#slotPills').addEventListener('click', (e) => {
    const b = e.target.closest('[data-slot]'); if (!b) return;
    slot = b.dataset.slot; paintSelections();
  });
  $('#payPills').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pay]'); if (!b) return;
    payment = b.dataset.pay; paintSelections();
  });
  $('#bookWard').addEventListener('change', refreshQuote);
  $('#bookAddress').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(refreshQuote, 350); });

  bookBtn.addEventListener('click', async () => {
    if (!quoteData) return;
    bookBtn.disabled = true;
    bookBtn.textContent = 'Reserving your tanker…';
    try {
      const booking = await api('/bookings', {
        method: 'POST',
        body: { ward: $('#bookWard').value, liters, address: $('#bookAddress').value.trim(), slot, payment }
      });
      toast(`${booking.code} confirmed · ${booking.tanker ? booking.tanker.name + ' assigned' : 'finding a tanker'}`, 'success');
      go('bookings');
      setTimeout(() => openBookingModal(booking.id), 350);
    } catch (err) {
      toast(err.message, 'error');
      bookBtn.disabled = false;
      bookBtn.textContent = 'Confirm booking';
    }
  });
}

async function citizenBookings() {
  const bookings = await api('/bookings');
  S.bookings = bookings;
  const filters = [['all', 'All'], ['active', 'Active'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']];
  $('#view').innerHTML = `
    <div class="toolbar">
      ${filters.map(([k, label]) => `<button class="pill-option ${S.sortKey === k ? 'selected' : ''}" data-filter="${k}">${label}</button>`).join('')}
      <span class="muted small" style="margin-left:auto">${bookings.length} bookings</span>
    </div>
    <div class="booking-list" id="bookList"></div>`;

  function paint() {
    const list = bookings.filter((b) => {
      if (S.sortKey === 'all') return true;
      if (S.sortKey === 'active') return ['pending', 'assigned', 'en_route'].includes(b.status);
      return b.status === S.sortKey;
    });
    const wrap = $('#bookList');
    wrap.innerHTML = list.length ? list.map((b) => {
      const actions = [];
      if (['assigned', 'en_route'].includes(b.status)) actions.push(`<button class="btn btn-soft btn-sm" data-open="${b.id}">Track</button>`);
      if (['pending', 'assigned'].includes(b.status)) actions.push(`<button class="btn btn-danger btn-sm" data-cancel="${b.id}">Cancel</button>`);
      if (b.status === 'delivered' && !b.rating) actions.push(`<button class="btn btn-soft btn-sm" data-rate="${b.id}">Rate delivery</button>`);
      return `<article class="booking-card" data-open="${b.id}">
        <div class="bc-top"><span class="bc-code mono">${esc(b.code)}</span>${chip(b.status)}</div>
        <div class="bc-main">
          <div><div class="bc-title">${litres(b.liters)} <span>· ${esc(b.ward)}</span></div>
            <div class="bc-meta"><span>${esc(b.address)}</span><span>${fmtDate(b.created_at)}</span><span>${b.tanker ? esc(b.tanker.name) + ' · ' + esc(b.tanker.reg_no) : 'Awaiting acceptance'}</span></div></div>
          <div class="bc-amount">${money(b.amount)}</div>
        </div>
        ${actions.length ? `<div class="bc-actions">${actions.join('')}</div>` : ''}
      </article>`;
    }).join('') : '<div class="panel empty"><h3>Nothing here yet</h3><p>Bookings in this filter will appear here.</p><button class="btn btn-primary btn-sm" data-go="book">Book water</button></div>';
  }
  paint();

  $$('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    S.sortKey = b.dataset.filter;
    $$('[data-filter]').forEach((x) => x.classList.toggle('selected', x === b));
    paint();
  }));

  $('#bookList').addEventListener('click', async (e) => {
    const cancel = e.target.closest('[data-cancel]');
    const rate = e.target.closest('[data-rate]');
    if (cancel) {
      e.stopPropagation();
      if (!confirm('Cancel this booking? No amount will be charged.')) return;
      try { await api('/bookings/' + cancel.dataset.cancel + '/cancel', { method: 'POST' }); toast('Booking cancelled.'); renderPage(); }
      catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (rate) {
      e.stopPropagation();
      openRateModal(bookings.find((b) => b.id === Number(rate.dataset.rate)));
      return;
    }
    const card = e.target.closest('[data-open]');
    if (card) { openBookingModal(Number(card.dataset.open)); e.stopPropagation(); }
  });
}

function paymentStrip(b) {
  const payee = b.payee || OWNER_PAYEE;
  if (b.paid) {
    return `<div class="info-strip"><b class="paid-text">Payment received ✓</b><span class="small muted"> · ${esc(payee.name)} · ${money(b.amount)}${b.paid_at ? ' · ' + fmtDate(b.paid_at) : ''} · not refundable after delivery</span></div>`;
  }
  if (b.payment !== 'UPI') {
    return `<div class="info-strip"><b>Pay cash on delivery · ${money(b.amount)}</b><span class="small muted"> · hand it to the driver after the water arrives</span></div>`;
  }
  const link = payee.upi_link;
  return `<div class="info-strip pay-strip">
      ${link ? '<div id="upiQr" class="upi-qr"></div>' : ''}
      <div>
        <b>Scan to pay ${money(b.amount)} by UPI</b><br>
        <span class="small muted">${esc(payee.name)} · UPI ${esc(payee.upi_id || payee.phone)}</span><br>
        ${link ? `<a class="btn btn-primary btn-sm" style="margin-top:6px" href="${esc(link)}">Open UPI app</a>` : ''}
        <br><span class="small muted">GPay / PhonePe / Paytm — check the name matches before paying. The shop confirms receipt here after the money arrives.</span>
      </div>
    </div>`;
}

async function openBookingModal(id) {
  if (S.trackPoll) { clearInterval(S.trackPoll); S.trackPoll = null; }
  let b;
  try { b = await api('/bookings/' + id); } catch (err) { toast(err.message, 'error'); return; }
  const canTrack = ['assigned', 'en_route'].includes(b.status);
  const isOwner = S.user.role === 'admin';
  const showMap = canTrack || isOwner;
  const timeline = [
    ['Order placed', fmtDate(b.created_at), true],
    [b.tanker ? 'Tanker assigned · ' + b.tanker.name : 'Assigning a tanker', b.tanker ? b.tanker.reg_no : 'Searching the depot', !!b.tanker],
    ['Trip started', b.started_at ? fmtDate(b.started_at) : 'Waiting for pickup', ['en_route', 'delivered'].includes(b.status)],
    ['Delivered', b.delivered_at ? fmtDate(b.delivered_at) : 'Pending', b.status === 'delivered']
  ];
  const currentIdx = ['pending', 'assigned', 'en_route', 'delivered'].indexOf(b.status);
  const water = BASE_PRICE[b.liters] || 0;
  const delivery = Math.round((b.distance_km || 0) * 9);
  const gst = Math.max(0, b.amount - water - delivery);

  openModal(`
    <div class="modal-head">
      <div><h3>${esc(b.code)} ${chip(b.status)}</h3><p>${fmtDate(b.created_at)} · ${esc(b.ward)}</p></div>
      <button class="modal-close" data-close>✕</button>
    </div>
    <div class="modal-body">
      ${showMap ? '<div class="map-card" style="height:270px"><div class="map-shell" id="modalMap"></div></div>' : ''}
      ${canTrack ? `<div class="tag-line"><span class="small muted">ETA <b id="mEta" style="color:var(--aqua-2)">${b.track ? b.track.eta_min : '—'} min</b></span>
        <div class="progress" style="flex:1;min-width:120px"><i id="mProg" style="width:${Math.round(((b.track && b.track.progress) || 0) * 100)}%"></i></div></div>` : ''}
      ${isOwner ? `<div class="info-strip"><b>${esc(b.customer_name || 'Customer')}</b> · <a href="tel:${esc(b.customer_phone || '')}" style="color:var(--aqua-2)">${esc(b.customer_phone || 'no phone')}</a><br><span class="small muted">Customer contact is visible only on the shop-owner side.</span></div>` : ''}
      <div class="track-facts">
        <div class="fact"><span>Address</span><b style="white-space:normal">${esc(b.address)}</b></div>
        <div class="fact"><span>Tanker</span><b>${b.tanker ? esc(b.tanker.name) + ' · ' + esc(b.tanker.reg_no) : '—'}</b></div>
        ${b.driver && b.driver.name ? `<div class="fact"><span>Delivery driver</span><b>${esc(b.driver.name)}<br><a href="tel:${esc(b.driver.phone || '')}" style="color:var(--aqua-2)">${esc(b.driver.phone || '—')}</a></b></div>` : ''}
        <div class="fact"><span>Quantity</span><b>${litres(b.liters)}</b></div>
        <div class="fact"><span>Slot</span><b>${esc(b.slot)}</b></div>
      </div>
      ${b.status !== 'cancelled' ? `<div class="otp-strip"><span>Delivery OTP — share with the driver at handover</span><b>${esc(b.otp)}</b></div>` : ''}
      ${b.status !== 'cancelled' ? paymentStrip(b) : ''}
      <div class="timeline">
        ${timeline.map(([title, sub, done], i) => `<div class="tl-step ${done ? 'done' : ''} ${i === currentIdx + 1 ? 'current' : ''}"><span class="tl-dot">${done ? '✓' : ''}</span><div class="tl-body"><b>${title}</b><span>${sub}</span></div></div>`).join('')}
      </div>
      <div>
        <div class="quote-line"><span>Water charge</span><b>${money(water)}</b></div>
        <div class="quote-line"><span>Delivery · ${b.distance_km} km</span><b>${money(delivery)}</b></div>
        <div class="quote-line"><span>GST</span><b>${money(gst)}</b></div>
        <div class="quote-total"><span>Invoice total</span><b>${money(b.amount)}</b></div>
      </div>
      ${b.status === 'delivered' && b.rating ? `<div class="info-strip"><b>You rated this delivery ${b.rating}/5</b>${b.review ? ' — ' + esc(b.review) : ''}</div>` : ''}
      <div class="btn-row">
        ${isOwner ? ownerButtons(b) : ''}
        ${canTrack ? '<button class="btn btn-primary btn-sm" data-close>Done</button>' : ''}
        ${b.status === 'delivered' && !b.rating ? `<button class="btn btn-primary btn-sm" id="mRate">Rate this delivery</button>` : ''}
        ${!isOwner && ['pending', 'assigned'].includes(b.status) ? `<button class="btn btn-danger btn-sm" id="mCancel">Cancel booking</button>` : ''}
        <button class="btn btn-outline btn-sm" data-close>Close</button>
      </div>
    </div>`, { wide: true });

  const qrBox = $('#upiQr');
  if (qrBox && b.payee && b.payee.upi_link && window.QRCode) {
    new QRCode(qrBox, { text: b.payee.upi_link, width: 132, height: 132, correctLevel: QRCode.CorrectLevel.M });
  }

  if (showMap) {
    if (canTrack && b.track) {
      const refs = drawTrack('modalMap', b.track);
      S.trackPoll = setInterval(async () => {
        try {
          const fresh = await api('/bookings/' + id);
          const etaEl = $('#mEta'), progEl = $('#mProg');
          if (fresh.track) {
            if (etaEl) etaEl.textContent = fresh.track.eta_min + ' min';
            if (progEl) progEl.style.width = Math.round(fresh.track.progress * 100) + '%';
            if (refs) refs.marker.setLatLng([fresh.track.position.lat, fresh.track.position.lng]);
          }
          if (fresh.status !== b.status) {
            closeModal();
            if (fresh.status === 'delivered') toast('Delivered. The rate button is now available.', 'success');
            renderPage();
          }
        } catch (_) {}
      }, 4000);
    } else if (isOwner) {
      drawDestMap('modalMap', b.origin || DEPOT_LL, b.dest, 'Delivery address');
    }
  }

  const rateBtn = $('#mRate');
  if (rateBtn) rateBtn.addEventListener('click', () => { closeModal(); openRateModal(b); });
  const cancelBtn = $('#mCancel');
  if (cancelBtn) cancelBtn.addEventListener('click', async () => {
    if (!confirm('Cancel this booking? No amount will be charged.')) return;
    try { await api('/bookings/' + id + '/cancel', { method: 'POST' }); closeModal(); toast('Booking cancelled.'); renderPage(); }
    catch (err) { toast(err.message, 'error'); }
  });
}

function openRateModal(b) {
  if (!b) return;
  openModal(`
    <div class="modal-head"><div><h3>Rate delivery ${esc(b.code)}</h3><p>${litres(b.liters)} · ${esc(b.ward)} · ${fmtDate(b.delivered_at)}</p></div><button class="modal-close" data-close>✕</button></div>
    <div class="modal-body">
      <div class="stars" id="rateStars">${[1, 2, 3, 4, 5].map((n) => `<button class="star" data-star="${n}" aria-label="${n} stars">★</button>`).join('')}</div>
      <label class="form" style="gap:6px"><span class="small muted">Anything we should know? (optional)</span>
        <textarea id="rateReview" maxlength="300" placeholder="Driver behaviour, water quality, timing…"></textarea></label>
      <div class="btn-row"><button class="btn btn-primary" id="rateSubmit">Submit rating</button><button class="btn btn-outline" data-close>Cancel</button></div>
    </div>`);
  let rating = 0;
  $$('#rateStars .star').forEach((s) => s.addEventListener('click', () => {
    rating = Number(s.dataset.star);
    $$('#rateStars .star').forEach((x) => x.classList.toggle('on', Number(x.dataset.star) <= rating));
  }));
  $('#rateSubmit').addEventListener('click', async () => {
    if (!rating) { toast('Pick a star rating first.', 'error'); return; }
    try {
      await api('/bookings/' + b.id + '/rate', { method: 'POST', body: { rating, review: $('#rateReview').value.trim() } });
      closeModal(); toast('Thanks! Your rating is saved.', 'success'); renderPage();
      loadNotifications(false);
    } catch (err) { toast(err.message, 'error'); }
  });
}

async function citizenFleet() {
  const data = await api('/public/overview');
  $('#view').innerHTML = `
    <div class="map-card" style="height:430px"><div class="map-shell" id="fleetMap"></div></div>
    <div class="panel">
      <div class="panel-head"><h2>Bhubaneswar fleet</h2><span class="muted small" id="fleetCount">${data.fleet.length} tankers · live</span></div>
      <div class="fleet-grid" id="fleetCards"></div>
    </div>`;
  function paint(fleet) {
    $('#fleetCards').innerHTML = fleet.map((t) => `
      <article class="fleet-card">
        <div class="fleet-top"><b>${esc(t.name)}</b>${tchip(t.status)}</div>
        <div class="reg mono">${esc(t.reg_no)}</div>
        <div class="fleet-meta"><span>${litres(t.capacity_l)}</span><span>★ ${t.rating} · ${esc(t.home_ward || 'Bhubaneswar')}</span></div>
      </article>`).join('');
  }
  paint(data.fleet);
  const refs = drawFleetMap('fleetMap', data.fleet);
  S.timers.push(setInterval(async () => {
    try {
      const fresh = await api('/public/overview');
      paint(fresh.fleet);
      if (refs) fresh.fleet.forEach((t) => { if (refs.markers[t.id]) refs.markers[t.id].setLatLng([t.lat, t.lng]); });
      const count = $('#fleetCount'); if (count) count.textContent = fresh.fleet.length + ' tankers · live';
    } catch (_) {}
  }, 15000));
}

async function citizenSupport() {
  const [complaints, bookings] = await Promise.all([api('/complaints'), api('/bookings')]);
  $('#view').innerHTML = `
    <div class="grid cols-2-1">
      <section class="panel pad-lg">
        <div class="panel-head"><div><h2>Raise a complaint</h2><p class="muted small">The city water desk reviews every ticket.</p></div></div>
        <form class="form" id="complaintForm">
          <div class="form-row">
            <label>Category<select id="cCategory">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
            <label>Related booking<select id="cBooking"><option value="">Not linked</option>${bookings.slice(0, 12).map((b) => `<option value="${b.id}">${esc(b.code)} · ${esc(b.ward)}</option>`).join('')}</select></label>
          </div>
          <label>What happened?<textarea id="cMessage" maxlength="600" placeholder="Give us the details — quantity, timing, driver behaviour…"></textarea></label>
          <button class="btn btn-primary btn-block" id="cSubmit" type="submit">Submit complaint</button>
          <p class="form-error" id="cError"></p>
        </form>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>Your tickets</h2><span class="muted small">${complaints.length} total</span></div>
        <div class="booking-list" id="complaintList">
          ${complaints.length ? complaints.map((c) => `<div class="booking-card" style="cursor:default">
            <div class="bc-top"><span class="bc-code">${fmtDate(c.created_at)}</span><span class="status ${c.status === 'resolved' ? 'ok' : 'warn'}">${c.status}</span></div>
            <div class="bc-title" style="margin:6px 0 4px">${esc(c.category)}</div>
            <p class="small muted" style="line-height:1.6">${esc(c.message)}</p>
            ${c.booking_code ? `<div class="bc-meta"><span>Booking ${esc(c.booking_code)}</span></div>` : ''}
          </div>`).join('') : '<p class="muted small">No complaints yet — that is a good sign.</p>'}
        </div>
      </section>
    </div>`;
  $('#complaintForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = $('#cMessage').value.trim();
    if (message.length < 10) { $('#cError').textContent = 'Please add at least 10 characters.'; return; }
    const btn = $('#cSubmit'); btn.disabled = true;
    try {
      await api('/complaints', {
        method: 'POST',
        body: { category: $('#cCategory').value, message, booking_id: $('#cBooking').value ? Number($('#cBooking').value) : null }
      });
      toast('Complaint submitted. The water desk will review it.', 'success');
      renderPage();
    } catch (err) { $('#cError').textContent = err.message; btn.disabled = false; }
  });
}

/* ============================================================
   DRIVER
   ============================================================ */
async function driverDashboard() {
  const summary = await api('/driver/summary');
  const active = summary.active;
  $('#view').innerHTML = `
    <div class="driver-top">
      <div class="toggle-card">
        <div><b>Availability</b><span>${summary.online ? 'You are visible to the dispatch desk' : 'You are offline right now'}</span></div>
        <button class="switch ${summary.online ? 'on' : ''}" id="onlineToggle" aria-label="Toggle online"></button>
      </div>
      <div class="kpi"><div class="kpi-label">Earnings today</div><div class="kpi-value">${money(summary.earnings_today)}</div><div class="kpi-sub">65% driver share</div></div>
      <div class="kpi"><div class="kpi-label">Trips today</div><div class="kpi-value">${summary.trips_today}</div><div class="kpi-sub">${summary.tanker.name} · ${litres(summary.tanker.capacity_l)}</div></div>
      <div class="kpi"><div class="kpi-label">Fleet rating</div><div class="kpi-value">${Number(summary.rating).toFixed(2)}★</div><div class="kpi-sub">${summary.tanker.fleet_size} tanker${summary.tanker.fleet_size > 1 ? 's' : ''} linked</div></div>
    </div>

    ${active ? `
      <div class="grid cols-2-1">
        <section class="panel pad-lg">
          <div class="track-title">${chip(active.status)}<span class="bc-code mono">${esc(active.code)}</span></div>
          <h2 style="margin-top:12px;font-size:22px">Live trip to ${esc(active.ward)}</h2>
          <p class="muted small" style="margin-top:5px">${esc(active.address)} · ${esc(active.customer_name || '')} · ${litres(active.liters)}</p>
          <div class="eta-big" style="margin-top:16px"><b id="dEta">${active.track ? active.track.eta_min : '—'}</b><span>min to arrival</span></div>
          <div class="progress" style="margin-top:10px"><i id="dProg" style="width:${Math.round(((active.track && active.track.progress) || 0) * 100)}%"></i></div>
          <div class="track-facts" style="margin-top:16px">
            <div class="fact"><span>Customer</span><b>${esc(active.customer_name || '—')}<br><span class="muted small">${esc(active.customer_phone || '')}</span></b></div>
            <div class="fact"><span>Verify OTP</span><b class="mono">${esc(active.otp)}</b></div>
            <div class="fact"><span>Payout</span><b>${money(Math.round(active.amount * 0.65))}</b></div>
            <div class="fact"><span>Payment</span><b>${esc(active.payment)}</b></div>
          </div>
          <div class="btn-row" style="margin-top:18px">
            <button class="btn btn-primary btn-sm" id="completeTrip">Mark delivered</button>
            <button class="btn btn-outline btn-sm" data-open="${active.id}">Trip details</button>
          </div>
          <p class="form-note" style="margin-top:10px">Ask the citizen for the 4-digit OTP before you close the delivery.</p>
        </section>
        <div class="map-card"><div class="map-shell" id="dMap"></div></div>
      </div>` : `
      <section class="panel empty"><div class="empty-icon"><svg viewBox="0 0 24 24" fill="none">${ICONS.fleet}</svg></div>
      <h3>No trip running</h3><p>Start an assigned job and it will appear here with a live route.</p></section>`}

    <section class="panel">
      <div class="panel-head"><h2>Assigned jobs</h2><span class="muted small">${summary.assigned.length} waiting</span></div>
      <div class="booking-list">
        ${summary.assigned.length ? summary.assigned.map((b) => `<div class="booking-card" style="cursor:default">
          <div class="bc-top"><span class="bc-code mono">${esc(b.code)}</span>${chip(b.status)}</div>
          <div class="bc-main"><div><div class="bc-title">${litres(b.liters)} <span>· ${esc(b.ward)}</span></div>
            <div class="bc-meta"><span>${esc(b.address)}</span><span>${esc(b.slot)}</span><span>${esc(b.customer_name || '')}</span></div></div>
            <div class="bc-amount">${money(b.amount)}</div></div>
          <div class="bc-actions"><button class="btn btn-primary btn-sm" data-start="${b.id}">Start trip</button><button class="btn btn-outline btn-sm" data-open="${b.id}">Details</button></div>
        </div>`).join('') : '<p class="muted small">Nothing assigned right now. Go online to receive jobs.</p>'}
      </div>
    </section>

    <section class="panel">
      <div class="panel-head"><h2>Recent finished trips</h2><button class="linkbtn" data-go="trips">View all</button></div>
      <div class="booking-list">
        ${summary.recent.length ? summary.recent.map((b) => `<div class="booking-card" style="cursor:default">
          <div class="bc-top"><span class="bc-code mono">${esc(b.code)}</span>${chip(b.status)}</div>
          <div class="bc-main"><div><div class="bc-title">${litres(b.liters)} <span>· ${esc(b.ward)}</span></div>
            <div class="bc-meta"><span>${fmtDate(b.created_at)}</span><span>${b.rating ? 'Rated ' + b.rating + '/5' : 'Not rated yet'}</span></div></div>
            <div class="bc-amount">${money(b.amount)}</div></div>
        </div>`).join('') : '<p class="muted small">No completed trips yet.</p>'}
      </div>
    </section>`;

  $('#onlineToggle').addEventListener('click', async () => {
    const nowOnline = !$('#onlineToggle').classList.contains('on');
    try {
      await api('/driver/online', { method: 'POST', body: { online: nowOnline } });
      toast(nowOnline ? 'You are online. Dispatch can assign jobs.' : 'You are offline.', 'success');
      renderPage();
    } catch (err) { toast(err.message, 'error'); }
  });

  const startBtn = $('[data-start]');
  $$('[data-start]').forEach((btn) => btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await api('/driver/bookings/' + btn.dataset.start + '/start', { method: 'POST' });
      toast('Trip started. The citizen can see you on the map.', 'success');
      renderPage();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  }));

  const completeBtn = $('#completeTrip');
  if (completeBtn) completeBtn.addEventListener('click', async () => {
    completeBtn.disabled = true;
    try {
      await api('/driver/bookings/' + active.id + '/complete', { method: 'POST' });
      toast('Delivery closed. Payout added to today’s earnings.', 'success');
      renderPage();
    } catch (err) { toast(err.message, 'error'); completeBtn.disabled = false; }
  });

  if (active && active.track) {
    const refs = drawTrack('dMap', active.track);
    S.timers.push(setInterval(async () => {
      try {
        const fresh = await api('/bookings/' + active.id);
        const etaEl = $('#dEta'), progEl = $('#dProg');
        if (fresh.track) {
          if (etaEl) etaEl.textContent = fresh.track.eta_min;
          if (progEl) progEl.style.width = Math.round(fresh.track.progress * 100) + '%';
          if (refs) refs.marker.setLatLng([fresh.track.position.lat, fresh.track.position.lng]);
        }
      } catch (_) {}
    }, 5000));
  }
}

async function driverTrips() {
  const bookings = await api('/bookings');
  $('#view').innerHTML = `
    <section class="panel">
      <div class="panel-head"><h2>All trips</h2><span class="muted small">${bookings.length} records</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Code</th><th>Customer</th><th>Ward</th><th>Qty</th><th>Amount</th><th>Status</th><th>Created</th></tr></thead>
        <tbody>${bookings.map((b) => `<tr>
          <td class="mono">${esc(b.code)}</td><td><b>${esc(b.customer_name || '—')}</b><br>${esc(b.customer_phone || '')}</td>
          <td>${esc(b.ward)}</td><td>${litres(b.liters)}</td><td>${money(b.amount)}</td><td>${chip(b.status)}</td><td>${fmtDate(b.created_at)}</td>
        </tr>`).join('') || '<tr><td colspan="7" class="muted">No trips yet.</td></tr>'}</tbody>
      </table></div>
    </section>`;
}

/* ============================================================
   ADMIN — the shop owner's order console
   ============================================================ */
function ownerButtons(b, compact) {
  const cls = compact ? 'btn btn-soft btn-sm' : 'btn btn-primary btn-sm';
  const parts = [];
  if (b.status === 'pending') parts.push(`<button class="${cls}" data-owner="accept" data-id="${b.id}">Accept order</button>`);
  if (b.status === 'assigned') parts.push(`<button class="${cls}" data-owner="start" data-id="${b.id}">Start delivery</button>`);
  if (b.status === 'en_route') parts.push(`<button class="${cls}" data-owner="complete" data-id="${b.id}">Mark delivered</button>`);
  if (b.payment === 'UPI' && !b.paid && b.status !== 'cancelled') parts.push(`<button class="btn btn-soft btn-sm" data-owner="paid" data-id="${b.id}">Mark paid</button>`);
  if (['pending', 'assigned'].includes(b.status)) parts.push(`<button class="btn btn-danger btn-sm" data-owner="cancel" data-id="${b.id}">Cancel</button>`);
  return parts.join('');
}

async function ownerAction(id, action) {
  if (action === 'cancel') {
    if (!confirm('Cancel this customer order?')) return;
    try { await api('/bookings/' + id + '/cancel', { method: 'POST' }); closeModal(); toast('Order cancelled.', 'success'); renderPage(); }
    catch (err) { toast(err.message, 'error'); }
    return;
  }
  if (action === 'paid') {
    try {
      await api(`/admin/bookings/${id}/paid`, { method: 'POST', body: { paid: true } });
      closeModal();
      toast('Payment marked as received. The customer has been notified.', 'success');
      renderPage();
    } catch (err) { toast(err.message, 'error'); }
    return;
  }
  const endpoints = { accept: 'accept', start: 'start', complete: 'complete' };
  if (!endpoints[action]) return;
  try {
    await api(`/admin/bookings/${id}/${endpoints[action]}`, { method: 'POST' });
    closeModal();
    toast({ accept: 'Order accepted — a tanker is assigned.', start: 'Delivery started. The customer can track it live.', complete: 'Marked delivered. The invoice is final.' }[action], 'success');
    renderPage();
    loadNotifications(false);
  } catch (err) { toast(err.message, 'error'); }
}

function ownerOrderCard(b) {
  const phone = b.customer_phone || '';
  const payLabel = b.payment === 'UPI' ? `UPI to ${(b.payee && b.payee.phone) || OWNER_PAYEE.phone}` : (b.payment || '—');
  const paidBadge = b.status === 'cancelled' ? '' : (b.paid ? ' <span class="paid-chip">PAID ✓</span>' : ' <span class="unpaid-chip">UNPAID</span>');
  return `<div class="booking-card" style="cursor:default">
    <div class="bc-top"><span class="bc-code mono">${esc(b.code)} · ${fmtDate(b.created_at)}</span>${chip(b.status)}</div>
    <div class="bc-main">
      <div>
        <div class="bc-title">${esc(b.customer_name || 'Customer')} <span>· ${litres(b.liters)} · ${esc(b.ward)}</span></div>
        <div class="bc-meta" style="margin-top:6px">
          <span>Address: ${esc(b.address)}</span>
          ${phone ? `<span>Phone: <a href="tel:${esc(phone)}" style="color:var(--aqua-2)">${esc(phone)}</a></span>` : ''}
          <span>${b.tanker ? esc(b.tanker.name) + ' · ' + esc(b.tanker.reg_no) : 'No tanker assigned yet'}</span>
          ${b.driver && b.driver.name ? `<span>Driver: ${esc(b.driver.name)} · <a href="tel:${esc(b.driver.phone || '')}" style="color:var(--aqua-2)">${esc(b.driver.phone || '—')}</a></span>` : ''}
          <span>Payment: ${esc(payLabel)}${paidBadge}</span>
        </div>
      </div>
      <div class="bc-amount">${money(b.amount)}</div>
    </div>
    <div class="bc-actions">
      ${ownerButtons(b)}
      <button class="btn btn-outline btn-sm" data-open="${b.id}">Location &amp; details</button>
    </div>
  </div>`;
}

async function adminOverview() {
  const data = await api('/admin/overview');
  S.overview = data;
  const k = data.kpis;
  const queue = data.queue || [];
  const newOrders = queue.filter((b) => b.status === 'pending').length;
  const liveTrips = queue.filter((b) => b.status === 'en_route').length;
  $('#view').innerHTML = `
    <div class="panel" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
      <div><span class="kicker">Your shop</span><h2 style="font-size:22px;margin-top:4px">${newOrders ? `You have ${newOrders} new order${newOrders > 1 ? 's' : ''} to accept.` : 'No new orders right now.'}</h2>
        <p class="muted small" style="margin-top:4px">Customer names, phone numbers and locations below are visible only on this side.</p></div>
      <div class="btn-row"><button class="btn btn-outline btn-sm" id="queueRefresh">Refresh queue</button><button class="btn btn-primary btn-sm" data-go="bookings">All orders</button></div>
    </div>

    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">New orders</div><div class="kpi-value">${newOrders}</div><div class="kpi-sub">waiting for you to accept</div></div>
      <div class="kpi"><div class="kpi-label">Live deliveries</div><div class="kpi-value">${liveTrips}</div><div class="kpi-sub">${queue.length} open orders in total</div></div>
      <div class="kpi"><div class="kpi-label">Revenue delivered</div><div class="kpi-value">${money(k.revenue)}</div><div class="kpi-sub"><b>+${money(k.today_revenue)}</b> today</div></div>
      <div class="kpi"><div class="kpi-label">Open complaints</div><div class="kpi-value">${k.open_complaints}</div><div class="kpi-sub">${k.bookings} orders lifetime</div></div>
    </div>

    <section class="panel">
      <div class="panel-head"><div><h2>Order queue</h2><p class="muted small">Accept an order, start the delivery, then mark it delivered. Cancelled or delivered orders leave this queue.</p></div><span class="muted small">${queue.length} open</span></div>
      <div class="booking-list">
        ${queue.length ? queue.map(ownerOrderCard).join('') : '<p class="muted small">No open orders. New customer orders appear here instantly.</p>'}
      </div>
    </section>

    <div class="grid cols-2-1">
      <div class="chart-card"><h3>Orders &amp; revenue</h3><p>Last 7 days · delivered revenue in ₹</p><div class="chart-holder"><canvas id="chartDays"></canvas></div></div>
      <div class="chart-card"><h3>Litres by tanker size</h3><p>Share of orders across sizes</p><div class="chart-holder"><canvas id="chartSizes"></canvas></div></div>
    </div>

    <div class="grid cols-2-1">
      <div class="chart-card"><h3>Ward demand</h3><p>Orders per ward, all time</p><div class="chart-holder sm"><canvas id="chartWards"></canvas></div></div>
      <div class="chart-card"><h3>My fleet</h3><p>Live availability</p>
        <div class="table-wrap" style="border:0"><table><tbody>
          ${data.fleet.map((t) => `<tr><td><b>${esc(t.name)}</b><br><span class="mono" style="font-size:10.5px">${esc(t.reg_no)}</span></td><td>${tchip(t.status)}</td><td>★ ${t.rating}</td></tr>`).join('')}
        </tbody></table></div>
      </div>
    </div>`;

  const refresh = $('#queueRefresh');
  if (refresh) refresh.addEventListener('click', () => renderPage());

  if (typeof Chart === 'undefined') return;
  Chart.defaults.color = '#8aa4c4';
  Chart.defaults.font.family = 'Inter, sans-serif';
  Chart.defaults.borderColor = 'rgba(148,197,255,.08)';

  const days = data.days;
  S.charts.days = new Chart($('#chartDays'), {
    data: {
      labels: days.map((d) => d.label),
      datasets: [
        { type: 'bar', label: 'Bookings', data: days.map((d) => d.bookings), backgroundColor: 'rgba(34,211,238,.32)', borderColor: '#22d3ee', borderWidth: 1, borderRadius: 6, maxBarThickness: 26 },
        { type: 'line', label: 'Revenue ₹', data: days.map((d) => d.revenue), borderColor: '#818cf8', backgroundColor: 'rgba(129,140,248,.12)', fill: true, tension: .35, pointRadius: 3, pointBackgroundColor: '#818cf8', yAxisID: 'y1' }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } } },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: 'rgba(148,197,255,.06)' } },
        y1: { beginAtZero: true, position: 'right', grid: { display: false }, ticks: { callback: (v) => '₹' + v } }
      }
    }
  });

  S.charts.sizes = new Chart($('#chartSizes'), {
    type: 'doughnut',
    data: {
      labels: data.sizes.map((s) => s.liters.toLocaleString('en-IN') + ' L'),
      datasets: [{ data: data.sizes.map((s) => s.count), backgroundColor: ['#22d3ee', '#3b82f6', '#818cf8'], borderColor: '#071426', borderWidth: 3, hoverOffset: 4 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '64%',
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 14 } } }
    }
  });

  S.charts.wards = new Chart($('#chartWards'), {
    type: 'bar',
    data: {
      labels: data.wards.map((w) => w.ward),
      datasets: [{ label: 'Orders', data: data.wards.map((w) => w.count), backgroundColor: 'rgba(34,211,238,.3)', borderColor: '#22d3ee', borderWidth: 1, borderRadius: 5 }]
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: 'rgba(148,197,255,.06)' } }, y: { grid: { display: false } } }
    }
  });
}

async function adminBookings() {
  const bookings = await api('/bookings');
  $('#view').innerHTML = `
    <div class="toolbar">
      <select id="statusFilter">
        <option value="all">All statuses</option>
        ${Object.keys(STATUS_META).map((s) => `<option value="${s}">${STATUS_META[s][0]}</option>`).join('')}
      </select>
      <input id="searchBox" placeholder="Search code, customer, phone, ward or address…" style="min-width:260px" />
      <span class="muted small" style="margin-left:auto" id="countLabel">${bookings.length} orders</span>
    </div>
    <section class="panel" style="padding:0;overflow:hidden">
      <div class="table-wrap" style="border:0"><table>
        <thead><tr><th>Code</th><th>Customer</th><th>Address</th><th>Ward</th><th>Qty</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="adminRows"></tbody>
      </table></div>
    </section>`;
  function paint() {
    const status = $('#statusFilter').value;
    const q = $('#searchBox').value.trim().toLowerCase();
    const rows = bookings.filter((b) => {
      if (status !== 'all' && b.status !== status) return false;
      if (!q) return true;
      return (b.code + ' ' + b.ward + ' ' + (b.customer_name || '') + ' ' + (b.customer_phone || '') + ' ' + (b.address || '')).toLowerCase().includes(q);
    });
    $('#adminRows').innerHTML = rows.map((b) => `<tr>
      <td class="mono">${esc(b.code)}</td>
      <td><b>${esc(b.customer_name || '—')}</b><br><a class="small" style="color:var(--aqua-2)" href="tel:${esc(b.customer_phone || '')}">${esc(b.customer_phone || '—')}</a></td>
      <td style="white-space:normal;min-width:180px">${esc(b.address || '—')}</td>
      <td>${esc(b.ward)}</td><td>${litres(b.liters)}</td><td>${money(b.amount)}</td>
      <td>${chip(b.status)}</td>
      <td><div class="btn-row">${ownerButtons(b, true)}<button class="linkbtn" data-open="${b.id}">View</button></div></td>
    </tr>`).join('') || '<tr><td colspan="8" class="muted">No orders match this filter.</td></tr>';
    $('#countLabel').textContent = rows.length + ' orders';
  }
  paint();
  $('#statusFilter').addEventListener('change', paint);
  $('#searchBox').addEventListener('input', paint);
  $('#adminRows').addEventListener('click', (e) => {
    if (e.target.closest('[data-owner]')) return;
    const btn = e.target.closest('[data-open]');
    if (btn) { e.stopPropagation(); openBookingModal(Number(btn.dataset.open)); }
  });
}

async function adminFleet() {
  const data = await api('/admin/overview');
  $('#view').innerHTML = `
    <section class="panel">
      <div class="panel-head"><div><h2>Fleet control</h2><p class="muted small">Take idle tankers offline or bring them back. Live jobs are locked.</p></div><span class="muted small">${data.fleet.length} tankers</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Tanker</th><th>Owner</th><th>Capacity</th><th>Status</th><th>Rating</th><th>Trips</th><th>Action</th></tr></thead>
        <tbody>${data.fleet.map((t) => {
          const locked = ['assigned', 'on_trip'].includes(t.status);
          const next = t.status === 'offline' ? 'available' : 'offline';
          return `<tr>
            <td><b>${esc(t.name)}</b><br><span class="mono" style="font-size:10.5px">${esc(t.reg_no)}</span></td>
            <td>${esc(t.owner_name || '—')}</td><td>${litres(t.capacity_l)}</td><td>${tchip(t.status)}</td>
            <td>★ ${t.rating}</td><td>${t.trips}</td>
            <td>${locked ? '<span class="muted small">On live job</span>' : `<button class="btn btn-${next === 'offline' ? 'danger' : 'soft'} btn-sm" data-tanker="${t.id}" data-next="${next}">${next === 'offline' ? 'Take offline' : 'Bring online'}</button>`}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
    </section>`;
  $$('[data-tanker]').forEach((btn) => btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await api('/admin/tankers/' + btn.dataset.tanker + '/status', { method: 'POST', body: { status: btn.dataset.next } });
      toast('Tanker status updated.', 'success');
      renderPage();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  }));
}

async function adminComplaints() {
  const data = await api('/admin/overview');
  const open = data.complaints.filter((c) => c.status === 'open');
  $('#view').innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Open tickets</div><div class="kpi-value">${open.length}</div><div class="kpi-sub">need attention</div></div>
      <div class="kpi"><div class="kpi-label">Resolved</div><div class="kpi-value">${data.complaints.length - open.length}</div><div class="kpi-sub">recent</div></div>
      <div class="kpi"><div class="kpi-label">Resolution desk</div><div class="kpi-value">CW-01</div><div class="kpi-sub">City water desk</div></div>
    </div>
    <section class="panel">
      <div class="panel-head"><h2>Complaint queue</h2><span class="muted small">Newest open tickets first</span></div>
      <div class="booking-list">
        ${data.complaints.length ? data.complaints.map((c) => `<div class="booking-card" style="cursor:default">
          <div class="bc-top"><span class="bc-code">${fmtDate(c.created_at)} · ${esc(c.user_name)}</span><span class="status ${c.status === 'resolved' ? 'ok' : 'warn'}">${c.status}</span></div>
          <div class="bc-main"><div><div class="bc-title">${esc(c.category)}</div>
            <p class="small muted" style="margin-top:5px;line-height:1.6">${esc(c.message)}</p></div>
            ${c.status === 'open' ? `<button class="btn btn-soft btn-sm" data-resolve="${c.id}">Mark resolved</button>` : '<span class="small muted">Closed</span>'}
          </div>
        </div>`).join('') : '<p class="muted small">No complaints. The city is happy.</p>'}
      </div>
    </section>`;
  $$('[data-resolve]').forEach((btn) => btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await api('/admin/complaints/' + btn.dataset.resolve + '/resolve', { method: 'POST' });
      toast('Complaint resolved. The citizen has been notified.', 'success');
      renderPage();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  }));
}

/* ============================================================
   NOTIFICATIONS / ABOUT / CHROME
   ============================================================ */
async function loadNotifications(initial) {
  try {
    const data = await api('/notifications');
    const badge = $('#bellBadge');
    if (data.unread > 0) { badge.textContent = data.unread; badge.classList.remove('hidden'); }
    else badge.classList.add('hidden');
    const body = $('#drawerBody');
    body.innerHTML = data.items.length ? data.items.map((n) => `<div class="notif-item ${n.read ? '' : 'unread'}">
      <b>${esc(n.title)}</b><p>${esc(n.body)}</p><time>${ago(n.created_at)}</time>
    </div>`).join('') : '<p class="muted small" style="padding:10px">Nothing yet.</p>';
  } catch (_) { if (initial) { /* silent */ } }
}

function openAbout() {
  openModal(`
    <div class="modal-head"><div><h3>JalSetu · about the project</h3><p>v1.0 · Bhubaneswar pilot · 2026</p></div><button class="modal-close" data-close>✕</button></div>
    <div class="modal-body">
      <p class="muted small" style="line-height:1.75">JalSetu is a two-sided water tanker business app: customers book with itemised upfront pricing and live trip tracking, while the shop owner runs every order from one console — seeing the customer's name, phone and map location, then accepting, dispatching and closing each delivery. OTP-secured handover, fleet control and ward-level analytics included.</p>
      <div class="track-facts">
        <div class="fact"><span>Designed &amp; built by</span><b>Biswal Priyabrata</b></div>
        <div class="fact"><span>From</span><b>Nahiadia, Odisha</b></div>
        <div class="fact"><span>Backend</span><b>Python · FastAPI · SQLite · JWT</b></div>
        <div class="fact"><span>Frontend</span><b>Vanilla JS · Leaflet · Chart.js</b></div>
      </div>
      <p class="muted small">Dedicated to Mrutunjay Biswal and Mansi Biswal.</p>
      <div class="btn-row"><a class="btn btn-outline btn-sm" href="/" >Open public site</a><button class="btn btn-primary btn-sm" data-close>Back to app</button></div>
    </div>`);
}

function openPasswordModal() {
  openModal(`
    <div class="modal-head"><div><h3>Change password</h3><p>${esc(S.user.name)} · ${esc(roleLabel(S.user.role))}</p></div><button class="modal-close" data-close>✕</button></div>
    <div class="modal-body">
      <form class="form" id="pwdForm">
        <label>Current password<input type="password" id="pwdCurrent" autocomplete="current-password" required /></label>
        <label>New password<input type="password" id="pwdNew" minlength="8" maxlength="72" autocomplete="new-password" required /></label>
        <label>Confirm new password<input type="password" id="pwdConfirm" minlength="8" maxlength="72" autocomplete="new-password" required /></label>
        <div class="btn-row"><button class="btn btn-primary" type="submit" id="pwdSubmit">Update password</button><button class="btn btn-outline" type="button" data-close>Cancel</button></div>
      </form>
    </div>`);
  $('#pwdForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nw = $('#pwdNew').value, cf = $('#pwdConfirm').value;
    if (nw !== cf) { toast('New passwords do not match.', 'error'); return; }
    const btn = $('#pwdSubmit');
    btn.disabled = true; btn.textContent = 'Updating…';
    try {
      await api('/account/password', { method: 'POST', body: { current: $('#pwdCurrent').value, new: nw } });
      closeModal(); toast('Password updated. Use it the next time you sign in.', 'success');
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false; btn.textContent = 'Update password';
    }
  });
}

function closeSidebar() {
  $('#sidebar').classList.remove('open');
  $('#sideOverlay').classList.remove('show');
}

/* ------------------------------ wire chrome ------------------------------ */
function wireChrome() {
  $('#menuBtn').addEventListener('click', () => {
    $('#sidebar').classList.toggle('open');
    $('#sideOverlay').classList.toggle('show');
  });
  $('#sideOverlay').addEventListener('click', closeSidebar);

  $('#avatarBtn').addEventListener('click', (e) => { e.stopPropagation(); $('#avatarMenu').classList.toggle('hidden'); });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.avatar-wrap')) $('#avatarMenu').classList.add('hidden');
  });
  $('#menuAbout').addEventListener('click', () => { $('#avatarMenu').classList.add('hidden'); openAbout(); });
  $('#menuPassword').addEventListener('click', () => { $('#avatarMenu').classList.add('hidden'); openPasswordModal(); });
  $('#menuLogout').addEventListener('click', () => logout());
  $('#sideUser').addEventListener('click', openAbout);
  $('#aboutBtn').addEventListener('click', openAbout);
  $('#logoutBtn').addEventListener('click', () => logout());

  $('#bellBtn').addEventListener('click', async () => {
    $('#drawerWrap').classList.remove('hidden');
    await loadNotifications(false);
  });
  $('#drawerOverlay').addEventListener('click', () => $('#drawerWrap').classList.add('hidden'));
  $('#markRead').addEventListener('click', async () => {
    try { await api('/notifications/read', { method: 'POST' }); await loadNotifications(false); toast('All notifications marked read.'); }
    catch (err) { toast(err.message, 'error'); }
  });

  document.addEventListener('click', (e) => {
    const goBtn = e.target.closest('[data-go]');
    if (goBtn) { go(goBtn.dataset.go); return; }
    const ownerBtn = e.target.closest('[data-owner]');
    if (ownerBtn) { e.stopPropagation(); ownerAction(Number(ownerBtn.dataset.id), ownerBtn.dataset.owner); return; }
    const openBtn = e.target.closest('[data-open]');
    if (openBtn && !e.target.closest('[data-cancel],[data-rate],[data-start],[data-owner]')) {
      openBookingModal(Number(openBtn.dataset.open));
    }
  });
}

/* ------------------------------ auth wiring ------------------------------ */
function wireAuth() {
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const btn = $('#loginBtn');
    $('#loginError').textContent = '';
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      const payload = await api('/auth/login', {
        method: 'POST',
        body: { email: form.email.value.trim(), password: form.password.value }
      });
      setSession(payload);
      showShell();
      toast('Welcome back, ' + payload.user.name.split(' ')[0] + '.', 'success');
    } catch (err) {
      $('#loginError').textContent = err.message;
    } finally {
      btn.disabled = false; btn.textContent = 'Sign in';
    }
  });

  $('#registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const btn = $('#registerBtn');
    $('#registerError').textContent = '';
    btn.disabled = true; btn.textContent = 'Creating account…';
    try {
      const payload = await api('/auth/register', {
        method: 'POST',
        body: {
          name: form.name.value.trim(), email: form.email.value.trim(), phone: form.phone.value.trim(),
          password: form.password.value, ward: form.ward.value
        }
      });
      setSession(payload);
      showShell();
      toast('Account created. Book your first tanker.', 'success');
    } catch (err) {
      $('#registerError').textContent = err.message;
      btn.disabled = false; btn.textContent = 'Create account';
    }
  });

  $('#showRegister').addEventListener('click', () => { $('#loginPane').classList.add('hidden'); $('#registerPane').classList.remove('hidden'); });
  $('#showLogin').addEventListener('click', () => { $('#registerPane').classList.add('hidden'); $('#loginPane').classList.remove('hidden'); });

  $$('[data-demo]').forEach((btn) => btn.addEventListener('click', async () => {
    const role = btn.dataset.demo;
    btn.disabled = true;
    try {
      const payload = await api('/auth/demo', { method: 'POST', body: { role } });
      setSession(payload);
      showShell();
      toast('Logged in as ' + payload.user.name + ' · ' + roleLabel(role), 'success');
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
    }
  }));
}

/* ------------------------------ boot ------------------------------ */
async function boot() {
  wireAuth();
  wireChrome();
  const demo = new URLSearchParams(location.search).get('demo');
  const token = localStorage.getItem('js_token');

  if (demo) {
    try {
      const payload = await api('/auth/demo', { method: 'POST', body: { role: demo } });
      setSession(payload);
      history.replaceState({}, '', '/app');
      showShell();
      return;
    } catch (_) {
      history.replaceState({}, '', '/app');
    }
  }

  if (token) {
    try {
      const me = await api('/me');
      S.user = me.user;
      showShell();
      return;
    } catch (_) {
      localStorage.removeItem('js_token');
      localStorage.removeItem('js_user');
    }
  }
  showAuth();
}

document.addEventListener('DOMContentLoaded', boot);
