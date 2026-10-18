import { h, $, icon, get, post, setUnauthorizedHandler, toast, loading, debounce, initials } from './util.js';
import { state, refreshMeta, nav as navHook, can, prefs, applyTheme } from './state.js';
import { RIBBON, flatItems, matchScore, SIDEBAR, sideItems } from './nav.js';
import { themeControls, loginDots } from './theme.js';
import { startTour, maybeTour } from './tour.js';

const PAGES = {
  dashboard: () => import('./pages/dash.js'), dash: () => import('./pages/dash.js'),
  customers: () => import('./pages/customers.js'), projects: () => import('./pages/projects.js'), quotations: () => import('./pages/quotations.js'), confirmations: () => import('./pages/confirmations.js'),
  orders: () => import('./pages/orders.js'), reports: () => import('./pages/reports.js'), deliveries: () => import('./pages/deliveries.js'), invoices: () => import('./pages/invoices.js'), financial: () => import('./pages/invoices.js'),
  'quote-approvals': () => import('./pages/qapprovals.js'), 'report-approvals': () => import('./pages/approvals.js'), centre: () => import('./pages/centre.js'), activities: () => import('./pages/activities.js'),
  contacts: () => import('./pages/general.js'), masters: () => import('./pages/general.js'), inquiries: () => import('./pages/general.js'), 'field-reports': () => import('./pages/general.js'), tasks: () => import('./pages/general.js'),
  campaigns: () => import('./pages/general.js'), 'my-files': () => import('./pages/general.js'), archive: () => import('./pages/general.js'), search: () => import('./pages/general.js'), help: () => import('./pages/general.js'), update: () => import('./pages/general.js'),
  samples: () => import('./pages/lab.js'), 'lab-review': () => import('./pages/lab.js'), disposal: () => import('./pages/lab.js'), 'daily-program': () => import('./pages/lab.js'), 'concrete-crushing': () => import('./pages/lab.js'),
  'field-tests': () => import('./pages/lab.js'), 'mixes-analysis': () => import('./pages/lab.js'), 'sample-preferences': () => import('./pages/lab.js'), quality: () => import('./pages/lab.js'),
  schedule: () => import('./pages/geo.js'), schedules: () => import('./pages/geo.js'), board: () => import('./pages/geo.js'), drilling: () => import('./pages/geo.js'), 'drilling-analysis': () => import('./pages/geo.js'), 'design-params': () => import('./pages/geo.js'),
  equipment: () => import('./pages/equip.js'), calibration: () => import('./pages/equip.js'), instruments: () => import('./pages/equip.js'), datasets: () => import('./pages/equip.js'),
  employees: () => import('./pages/config.js'), services: () => import('./pages/config.js'), fleet: () => import('./pages/config.js'), fuel: () => import('./pages/config.js'), lookups: () => import('./pages/config.js'), 'report-designer': () => import('./pages/config.js'),
  users: () => import('./pages/admin.js'), audit: () => import('./pages/admin.js'), settings: () => import('./pages/admin.js'), profile: () => import('./pages/admin.js'), permissions: () => import('./pages/admin.js'),
  rpt: () => import('./pages/rpt.js'), security: () => import('./pages/security.js'), 'login-history': () => import('./pages/admin.js'), sessions: () => import('./pages/admin.js'), preferences: () => import('./pages/admin.js'),
};

applyTheme();
let gateOpen = false;
document.addEventListener('alpha:gate', async (e) => {
  if (gateOpen) return; gateOpen = true;
  try { const m = await import('./pages/security.js'); await (e.detail === 'MFA_SETUP_REQUIRED' ? m.mfaSetupDialog(true) : m.changePasswordDialog(true)); } finally { gateOpen = false; }
});
let content, tabsBar, ribbonEl, curTab = 0, notes = { items: [], count: 0, high: 0 }, bellDot;
const ITEMS = flatItems();
const SIDE_ITEMS = sideItems();
const layout = () => (prefs.get('layout', 'sidebar') === 'ribbon' ? 'ribbon' : 'sidebar');
const allItems = () => (layout() === 'ribbon' ? ITEMS : SIDE_ITEMS);
let sbNav, sbFind, crumbEl, bottomEl, appRoot, activeGroup = null;
const tone = (t) => `var(--${t})`;

// ---------- login ----------
function showLogin(message) {
  $('#boot').classList.add('hidden'); $('#app').classList.add('hidden');
  const el = $('#login'); el.classList.remove('hidden'); el.replaceChildren();
  const user = h('input', { class: 'inp', name: 'username', autocomplete: 'username', placeholder: 'User name' });
  const pass = h('input', { class: 'inp', name: 'password', type: 'password', autocomplete: 'current-password', placeholder: 'Password' });
  const err = h('div', { class: 'alert err hidden' });
  const btn = h('button', { class: 'btn primary', type: 'submit', style: { width: '100%', justifyContent: 'center', padding: '11px' } }, 'Sign in');
  const submit = async (e) => {
    e.preventDefault(); err.classList.add('hidden'); btn.disabled = true;
    try {
      const r = await post('/api/login', { username: user.value, password: pass.value });
      if (r && r.mfa_required) return mfaStep(r.ticket);
      await start();
    }
    catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); pass.value = ''; pass.focus(); }
    finally { btn.disabled = false; }
  };
  let demoBox = null, form_ = null;
  const mfaStep = (ticket) => {
    const code = h('input', { class: 'inp', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '123 456 or a recovery code', style: { fontSize: '18px', letterSpacing: '2px', textAlign: 'center' } });
    const e2 = h('div', { class: 'alert err hidden' });
    const go = async (ev) => { ev.preventDefault(); e2.classList.add('hidden'); try { await post('/api/login/mfa', { ticket, code: code.value }); await start(); } catch (ex) { e2.textContent = ex.message; e2.classList.remove('hidden'); code.value = ''; code.focus(); } };
    form_.replaceChildren(h('h1', {}, 'Two-step verification'), h('div', { class: 'sub' }, 'Open your authenticator app and enter the 6-digit code for Alpha. Lost your phone? Use one of your recovery codes.'), e2,
      h('div', { class: 'col', style: { gap: '13px' } }, code, h('button', { class: 'btn primary', type: 'submit', style: { width: '100%', justifyContent: 'center', padding: '11px' } }, 'Verify and sign in'), h('button', { class: 'btn ghost', type: 'button', onclick: () => showLogin() }, 'Back')));
    form_.onsubmit = go; setTimeout(() => code.focus(), 50);
  };
  const waves = '<svg class="waves" viewBox="0 0 800 200" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke="#7f9fe0" stroke-width="1.2" opacity=".7"><path d="M0 120 C100 40 200 200 300 110 S500 30 600 120 S760 160 800 90"/><path d="M0 140 C100 60 200 220 300 130 S500 50 600 140 S760 180 800 110"/><path d="M0 160 C100 80 200 240 300 150 S500 70 600 160 S760 200 800 130"/><path d="M0 180 C100 100 200 260 300 170 S500 90 600 180 S760 220 800 150"/></g></svg>';
  const art = h('div', { class: 'login-art' },
    h('div', { class: 'brand' }, h('div', { class: 'logo' }, 'α'), h('div', {}, h('b', {}, 'Alpha'), h('small', {}, 'Laboratory Information Management System'))),
    h('div', {}, h('h2', {}, 'Every sample, instrument and report, under control.'),
      h('p', {}, 'One system for your geophysical and materials laboratory: quotations, orders, sample custody, test results, calibrated instruments, approvals, delivery and billing.'),
      h('ul', {}, h('li', {}, 'Sample registration, chain of custody and result review'), h('li', {}, 'Instruments linked to every activity, with calibration traceability'), h('li', {}, 'Report approval with QR verification'), h('li', {}, 'Dashboards for quotations, orders, testing, sales and approvals'))),
    h('div', { style: { opacity: '.6', fontSize: '12.5px' } }, 'Alpha LIMS · ISO/IEC 17025-ready workflows'));
  art.insertAdjacentHTML('beforeend', waves);
  form_ = h('form', { class: 'login-card', onsubmit: submit },
    h('h1', {}, 'Sign in'), h('div', { class: 'sub' }, 'Welcome back. Enter your credentials to continue.'),
    message ? h('div', { class: 'alert warn' }, message) : null, err,
    h('div', { class: 'col', style: { gap: '13px' } }, h('div', { class: 'col gap-s' }, h('label', { class: 'lb' }, 'User name'), user), h('div', { class: 'col gap-s' }, h('label', { class: 'lb' }, 'Password'), pass), btn),
    demoBox = h('div', { class: 'demo-box hidden' }, h('b', {}, 'Demo access'), 'User name ', h('code', {}, 'demo'), ' · Password ', h('code', {}, 'Alpha@2026'), h('div', { style: { marginTop: '9px' } }, h('button', { type: 'button', class: 'btn sm', onclick: () => { user.value = 'demo'; pass.value = 'Alpha@2026'; } }, 'Fill demo login'))));
  el.append(art, h('div', { class: 'login-form' }, loginDots(), form_));
  get('/api/public-config').then((c) => { if (demoBox && (!c || c.demo_hint !== false)) demoBox.classList.remove('hidden'); }).catch(() => demoBox && demoBox.classList.remove('hidden'));
  setTimeout(() => user.focus(), 50);
}

// ---------- shell ----------
function ribbonButton(it, active) {
  const badgeN = badgeFor(it.badge);
  const body = [h('div', { class: 'ic' }, icon(it.icon)), h('span', { class: 'l' }, it.label), badgeN ? h('span', { class: 'bd' }, badgeN) : null];
  const attrs = { class: 'rbtn' + (active ? ' on' : ''), style: { '--tone': tone(it.tone) }, title: it.label };
  if (it.action === 'logout') return h('button', { ...attrs, onclick: async () => { try { await post('/api/logout'); } catch (_) {} location.hash = ''; state.me = null; showLogin(); } }, ...body);
  return h('a', { ...attrs, href: '#/' + it.route }, ...body);
}
function badgeFor(key) {
  if (!key || !state.meta) return 0;
  const p = state.meta.pending;
  return { quotes: p.quote_check + p.quote_approval, reports: p.report_check + p.report_approval, cal: p.calibration_due, review: p.lab_review || 0, lab: 0 }[key] || 0;
}
let activeKey = null;
function drawRibbon() {
  const tab = RIBBON[curTab];
  ribbonEl.replaceChildren(...tab.groups.map((g) => {
    const items = g.items.filter((it) => (!it.cap || can(it.cap)) && (!it.admin || state.me.role === 'admin'));
    if (!items.length) return null;
    return h('div', { class: 'rgroup' }, h('div', { class: 'items' }, items.map((it) => ribbonButton(it, it.route === activeKey))), h('div', { class: 'cap' }, g.cap));
  }).filter(Boolean));
  ribbonEl.classList.toggle('collapsed', prefs.get('ribbon', 'open') === 'hidden');
  tabsBar.querySelectorAll('.rtab').forEach((b, i) => b.classList.toggle('on', i === curTab));
  tabsBar.querySelector('.home').classList.toggle('on', activeKey === 'dashboard');
}
function drawNav() { if (layout() === 'ribbon') drawRibbon(); else drawSidebar(); }
function buildShell() { appRoot = $('#app'); appRoot.className = layout() === 'ribbon' ? '' : 'sbl' + (prefs.get('rail', '0') === '1' ? ' rail' : ''); return layout() === 'ribbon' ? buildRibbonShell() : buildSidebarShell(); }

function buildRibbonShell() {
  const root = $('#app'); root.replaceChildren();
  const initialsTxt = initials(state.me.full_name);
  const menu = h('div', { class: 'menu hidden' },
    h('a', { href: '#/profile', onclick: () => menu.classList.add('hidden') }, icon('key'), 'Change password'),
    h('a', { href: '#/preferences', onclick: () => menu.classList.add('hidden') }, icon('sliders'), 'Preferences'),
    h('a', { href: '#/help', onclick: () => menu.classList.add('hidden') }, icon('help'), 'Help & guides'),
    h('hr'),
    h('button', { onclick: async () => { try { await post('/api/logout'); } catch (_) {} location.hash = ''; state.me = null; showLogin(); } }, icon('logout'), 'Sign out'));
  const plus = h('div', { class: 'menu hidden', style: { right: '210px' } },
    ...[['New quotation', 'quotations/new', 'file'], ['New customer', 'customers?new=1', 'users'], ['New project', 'projects?new=1', 'folder'], ['New order', 'orders?new=1', 'clip'], ['New sample', 'samples?new=1', 'flask'], ['New inquiry', 'inquiries?new=1', 'help'], ['New task', 'tasks?new=1', 'listcheck'], ['New non-conformance', 'quality?new=1', 'award']]
      .filter((x) => can('write')).map(([l, r, ic]) => h('a', { href: '#/' + r, onclick: () => plus.classList.add('hidden') }, icon(ic), l)));
  bellDot = h('span', { class: 'dot hidden' });
  const pal = h('div', { class: 'pal-pop hidden' });
  const themeBtn = h('button', { class: 'tb-btn', title: 'Theme & appearance', onclick: (e) => { e.stopPropagation(); menu.classList.add('hidden'); plus.classList.add('hidden'); pal.replaceChildren(themeControls()); pal.classList.toggle('hidden'); } }, icon('palette'));
  pal.addEventListener('click', (e) => e.stopPropagation());
  const top = h('header', { class: 'topbar' },
    h('div', { class: 'brand', onclick: () => (location.hash = '#/dashboard') }, h('div', { class: 'logo' }, 'α'), h('div', {}, h('b', {}, 'Alpha'), h('small', {}, 'Laboratory Information Management'))),
    h('div', { class: 'unit', title: 'Connected business unit' }, h('i'), state.meta.settings.company_name || 'Alpha'),
    h('div', { class: 'omni' }, h('button', { onclick: openPalette, 'aria-label': 'Search or jump to' }, icon('search'), h('span', { class: 'omt' }, 'Search records, pages and actions…'), h('kbd', {}, navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'))),
    can('write') ? h('button', { class: 'tb-btn', title: 'Quick create', onclick: (e) => { e.stopPropagation(); menu.classList.add('hidden'); plus.classList.toggle('hidden'); } }, icon('plus')) : null,
    h('button', { class: 'tb-btn', title: 'Notifications', onclick: openNotifications }, icon('bell'), bellDot),
    themeBtn,
    h('button', { class: 'userbtn', onclick: (e) => { e.stopPropagation(); plus.classList.add('hidden'); menu.classList.toggle('hidden'); } }, h('div', { class: 'avatar' }, initialsTxt), h('div', {}, h('b', { style: { fontSize: '13px' } }, state.me.full_name), h('small', {}, state.me.role_label))));
  document.addEventListener('click', () => { menu.classList.add('hidden'); plus.classList.add('hidden'); pal.classList.add('hidden'); });
  tabsBar = h('div', { class: 'tabs-bar' }, h('button', { class: 'home', title: 'Home dashboard', onclick: () => (location.hash = '#/dashboard') }, icon('home')),
    ...RIBBON.map((t, i) => h('button', { class: 'rtab', title: 'Click the active tab again to hide or show the ribbon', onclick: () => { if (curTab === i) { prefs.set('ribbon', prefs.get('ribbon', 'open') === 'open' ? 'hidden' : 'open'); } else { curTab = i; prefs.set('ribbon', 'open'); } drawRibbon(); } }, t.tab)));
  ribbonEl = h('div', { class: 'ribbon' });
  content = h('main', { class: 'content', id: 'content' });
  root.append(top, menu, plus, pal, tabsBar, ribbonEl, h('div', { class: 'main' }, content));
  $('#login').classList.add('hidden'); $('#boot').classList.add('hidden'); root.classList.remove('hidden');
  drawRibbon();
}


// ---------- sidebar layout ----------
const openSet = () => { try { return new Set(JSON.parse(prefs.get('sbOpen', '["overview"]'))); } catch (_) { return new Set(['overview']); } };
const saveOpen = (o) => prefs.set('sbOpen', JSON.stringify([...o]));
const itemVisible = (it) => (!it.cap || can(it.cap)) && (!it.admin || state.me.role === 'admin');
const favs = () => { try { return JSON.parse(prefs.get('favs', '[]')); } catch (_) { return []; } };
const toggleFav = (route) => { const f = favs(); const i = f.indexOf(route); i >= 0 ? f.splice(i, 1) : f.push(route); prefs.set('favs', JSON.stringify(f)); drawSidebar(); };
function drawSidebar() {
  if (!sbNav) return;
  const q = (sbFind ? sbFind.value : '').trim().toLowerCase();
  const open = openSet();
  const favSet = new Set(favs());
  const favGroup = favSet.size ? { id: 'fav', title: 'Favorites', icon: 'star', tone: 'amber', items: SIDE_ITEMS.filter((i) => favSet.has(i.route)).filter(itemVisible) } : null;
  const groups = (favGroup ? [favGroup, ...SIDEBAR] : SIDEBAR).map((g) => {
    const items = g.items.filter((it) => it.sub || itemVisible(it)).filter((it) => !q || (it.route && (it.label + ' ' + g.title).toLowerCase().includes(q)));
    const real = items.filter((i) => i.route);
    if (!real.length) return null;
    const gb = real.reduce((n, i) => n + badgeFor(i.badge), 0);
    const isOpen = q ? true : g.id === 'fav' ? true : open.has(g.id);
    const list = items.filter((it, i) => !it.sub || (items[i + 1] && items[i + 1].route));
    return h('div', { class: 'sb-group' + (isOpen ? ' open' : '') + (activeGroup === g.id ? ' cur' : ''), style: { '--tone': tone(g.tone) } },
      h('button', { class: 'sb-gh', type: 'button', title: g.title, onclick: () => { if (appRoot.classList.contains('rail')) { appRoot.classList.remove('rail'); prefs.set('rail', '0'); } const o = openSet(); o.has(g.id) ? o.delete(g.id) : o.add(g.id); saveOpen(o); drawSidebar(); } }, h('span', { class: 'gi' }, icon(g.icon)), h('span', {}, g.title), gb ? h('span', { class: 'gb' }, gb) : null, h('span', { class: 'chev' }, icon('chevr'))),
      h('div', { class: 'sb-items' }, list.map((it) => it.sub ? h('div', { class: 'sb-sub' }, it.sub) : h('a', { class: 'sb-item' + (it.route === activeKey ? ' on' : ''), href: '#/' + it.route, onclick: () => appRoot.classList.remove('navopen') }, icon(it.icon), h('span', {}, it.label), badgeFor(it.badge) ? h('span', { class: 'bd' }, badgeFor(it.badge)) : null, h('button', { class: 'star' + (favSet.has(it.route) ? ' on' : ''), type: 'button', title: favSet.has(it.route) ? 'Remove from favorites' : 'Add to favorites', 'aria-label': 'Toggle favorite', onclick: (e) => { e.preventDefault(); e.stopPropagation(); toggleFav(it.route); } }, icon('star'))))));
  }).filter(Boolean);
  sbNav.replaceChildren(...(groups.length ? groups : [h('div', { class: 'sb-empty' }, 'No module matches "' + q + '"')]));
  if (bottomEl) bottomEl.querySelectorAll('[data-r]').forEach((a) => a.classList.toggle('on', a.dataset.r === activeKey));
}
function buildSidebarShell() {
  const root = appRoot; root.replaceChildren();
  const signOut = async () => { try { await post('/api/logout'); } catch (_) {} location.hash = ''; state.me = null; showLogin(); };
  const menu = h('div', { class: 'menu hidden' }, h('a', { href: '#/profile', onclick: () => menu.classList.add('hidden') }, icon('key'), 'Change password'), h('a', { href: '#/preferences', onclick: () => menu.classList.add('hidden') }, icon('palette'), 'Preferences'), h('a', { href: '#/help', onclick: () => menu.classList.add('hidden') }, icon('help'), 'Help center'), h('button', { onclick: () => { menu.classList.add('hidden'); startTour(); } }, icon('play'), 'Take the quick tour'), h('hr'), h('button', { onclick: signOut }, icon('logout'), 'Sign out'));
  const plus = h('div', { class: 'menu hidden', style: { right: '120px' } }, ...[['New quotation', 'quotations/new', 'file'], ['New customer', 'customers?new=1', 'users'], ['New project', 'projects?new=1', 'folder'], ['New order', 'orders?new=1', 'clip'], ['Register sample', 'samples?new=1', 'flask'], ['New inquiry', 'inquiries?new=1', 'help'], ['New task', 'tasks?new=1', 'listcheck'], ['Non-conformance', 'quality?new=1', 'award']].filter(() => can('write')).map(([l, r, ic]) => h('a', { href: '#/' + r, onclick: () => plus.classList.add('hidden') }, icon(ic), l)));
  bellDot = h('span', { class: 'dot hidden' });
  const pal = h('div', { class: 'pal-pop hidden' });
  const themeBtn = h('button', { class: 'tb-btn', title: 'Theme & appearance', onclick: (e) => { e.stopPropagation(); menu.classList.add('hidden'); plus.classList.add('hidden'); pal.replaceChildren(themeControls()); pal.classList.toggle('hidden'); } }, icon('palette'));
  pal.addEventListener('click', (e) => e.stopPropagation());
  crumbEl = h('div', { class: 'crumb-top' });
  const top = h('header', { class: 'topbar' },
    h('button', { class: 'tb-btn hamb', 'aria-label': 'Open menu', onclick: () => root.classList.add('navopen') }, icon('menu')),
    crumbEl,
    h('div', { class: 'omni' }, h('button', { onclick: openPalette, 'aria-label': 'Search or jump to' }, icon('search'), h('span', { class: 'omt' }, 'Search records, pages and actions…'), h('kbd', {}, navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'))),
    can('write') ? h('button', { class: 'tb-btn', title: 'Quick create', onclick: (e) => { e.stopPropagation(); menu.classList.add('hidden'); pal.classList.add('hidden'); plus.classList.toggle('hidden'); } }, icon('plus')) : null,
    h('button', { class: 'tb-btn', title: 'Notifications', onclick: openNotifications }, icon('bell'), bellDot), themeBtn,
    h('button', { class: 'userbtn', onclick: (e) => { e.stopPropagation(); plus.classList.add('hidden'); pal.classList.add('hidden'); menu.classList.toggle('hidden'); } }, h('div', { class: 'avatar' }, initials(state.me.full_name)), h('div', {}, h('b', { style: { fontSize: '13px' } }, state.me.full_name), h('small', {}, state.me.role_label))));
  document.addEventListener('click', () => { menu.classList.add('hidden'); plus.classList.add('hidden'); pal.classList.add('hidden'); });
  sbFind = h('input', { placeholder: 'Find a module…', 'aria-label': 'Find a module', oninput: () => drawSidebar() });
  sbNav = h('nav', { class: 'sb-nav' });
  const hr = new Date().getHours();
  const sidebar = h('aside', { class: 'sidebar' },
    h('div', { class: 'sb-brand', onclick: () => { location.hash = '#/dashboard'; root.classList.remove('navopen'); } }, h('div', { class: 'logo' }, 'α'), h('div', {}, h('b', {}, 'Alpha'), h('small', {}, 'Lab information management'))),
    h('a', { class: 'sb-profile', href: '#/profile', style: { textDecoration: 'none', color: 'inherit' }, onclick: () => root.classList.remove('navopen') }, h('div', { class: 'avatar' }, initials(state.me.full_name)), h('div', { style: { minWidth: 0 } }, h('small', {}, hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'), h('b', {}, state.me.full_name.split(' ')[0]), h('small', {}, state.me.role_label))),
    h('div', { class: 'sb-find' }, icon('search'), sbFind), sbNav,
    h('div', { class: 'sb-foot' }, h('button', { class: 'btn sb-collapse', title: 'Collapse or expand the sidebar', onclick: () => { const r = root.classList.toggle('rail'); prefs.set('rail', r ? '1' : '0'); } }, icon('layout'), h('span', {}, 'Collapse')), h('button', { class: 'btn', title: 'Sign out', onclick: signOut }, icon('logout'), h('span', {}, 'Sign out'))));
  const bn = (label, route, ic) => h('a', { href: '#/' + route, 'data-r': route }, icon(ic), label);
  bottomEl = h('nav', { class: 'bottom-nav', 'aria-label': 'Quick navigation' }, bn('Home', 'dashboard', 'home'), bn('Quotes', 'quotations', 'file'), bn('Samples', 'samples', 'flask'), bn('Equipment', 'equipment', 'tool'), h('button', { onclick: () => root.classList.add('navopen') }, icon('menu'), 'Menu'));
  content = h('main', { class: 'content', id: 'content' });
  root.append(sidebar, h('div', { class: 'sb-backdrop', onclick: () => root.classList.remove('navopen') }), top, menu, plus, pal, h('div', { class: 'main' }, content), bottomEl);
  $('#login').classList.add('hidden'); $('#boot').classList.add('hidden'); root.classList.remove('hidden');
  drawSidebar();
}

// ---------- notifications drawer ----------
const NOTE_ICON = { approval: ['inbox', 'orange'], finance: ['dollar', 'green'], delivery: ['truck', 'blue'], schedule: ['clock', 'red'], sales: ['file', 'amber'], equipment: ['tool', 'purple'], fleet: ['car', 'slate'], lab: ['flask', 'teal'], quality: ['award', 'red'] };
async function loadNotes() {
  try { notes = await get('/api/notifications'); } catch (_) { return; }
  if (!bellDot) return;
  bellDot.textContent = notes.count > 99 ? '99+' : notes.count;
  bellDot.classList.toggle('hidden', !notes.count);
  bellDot.classList.toggle('amber', !notes.high);
}
async function openNotifications() {
  await loadNotes();
  const back = h('div', { class: 'drawer-back' });
  const close = () => { back.remove(); dr.remove(); };
  const sev = ['high', 'medium', 'low'];
  const label = { high: 'Needs attention now', medium: 'Waiting for you', low: 'For your information' };
  const dr = h('aside', { class: 'drawer' }, h('div', { class: 'drawer-h' }, h('h3', {}, 'Notifications'), h('span', { class: 'chip ' + (notes.high ? 'red' : 'gray') }, notes.count + ' open'), h('button', { class: 'btn ghost sm', onclick: close }, icon('x'))),
    h('div', { class: 'drawer-b' }, notes.count ? sev.flatMap((s) => { const list = notes.items.filter((n) => n.severity === s); return list.length ? [h('div', { class: 'fm-cat', style: { padding: '8px 10px 0' } }, label[s]), ...list.map((n) => { const [ic, tn] = NOTE_ICON[n.kind] || ['info', 'blue']; return h('a', { class: 'note', href: n.href, onclick: close }, h('div', { class: 'ni', style: { '--tone': `var(--${s === 'high' ? 'red' : tn})` } }, icon(ic)), h('div', {}, h('b', {}, n.title), h('small', {}, n.detail))); })] : []; }) : h('div', { class: 'empty' }, icon('check', 28), h('p', {}, 'You are all caught up.'))));
  back.onclick = close;
  document.body.append(back, dr);
}

// ---------- command palette ----------
const ACTIONS = [['New quotation', 'quotations/new', 'file'], ['New customer', 'customers?new=1', 'users'], ['New project', 'projects?new=1', 'folder'], ['New order', 'orders?new=1', 'clip'], ['Register sample', 'samples?new=1', 'flask'], ['New inquiry', 'inquiries?new=1', 'help'], ['New task', 'tasks?new=1', 'listcheck']];
function recents() { try { return JSON.parse(prefs.get('recent', '[]')); } catch (_) { return []; } }
function openPalette() {
  if (document.querySelector('.palette')) return;
  const input = h('input', { placeholder: 'Type a page, record number, customer, sample, instrument…', autocomplete: 'off', 'aria-label': 'Command palette' });
  const list = h('div', { class: 'plist' });
  const overlay = h('div', { class: 'overlay', style: { paddingTop: '12vh', zIndex: 300 } }, h('div', { class: 'palette' }, input, list, h('div', { class: 'pf' }, h('span', {}, h('kbd', { class: 'k' }, '↑↓'), ' move'), h('span', {}, h('kbd', { class: 'k' }, '↵'), ' open'), h('span', {}, h('kbd', { class: 'k' }, 'esc'), ' close'))));
  let rows = [], hl = 0, token = 0;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey, true); };
  const go = (r) => { close(); if (r.external) window.open(r.href, '_blank'); else location.hash = r.href.replace(/^#/, '#'); };
  const draw = () => {
    list.replaceChildren();
    let last = null;
    rows.forEach((r, i) => {
      if (r.group !== last) { list.append(h('div', { class: 'ph' }, r.group)); last = r.group; }
      list.append(h('a', { class: 'pi' + (i === hl ? ' hl' : ''), href: r.external ? r.href : r.href, onclick: (e) => { e.preventDefault(); go(r); }, onmousemove: () => { if (hl !== i) { hl = i; [...list.querySelectorAll('.pi')].forEach((x, k) => x.classList.toggle('hl', k === i)); } } }, h('div', { class: 'ic' }, icon(r.icon || 'file')), h('div', {}, r.label), r.sub ? h('small', {}, r.sub) : null));
    });
    if (!rows.length) list.append(h('div', { class: 'empty' }, 'No matches'));
  };
  const build = async () => {
    const qv = input.value.trim().toLowerCase();
    const my = ++token;
    const pages = allItems().filter((it) => (!it.cap || can(it.cap)) && !it.action).filter((it) => !qv || it.label.toLowerCase().includes(qv) || it.tab.toLowerCase().includes(qv));
    const seen = new Set();
    const pageRows = pages.filter((it) => (seen.has(it.route) ? false : seen.add(it.route))).slice(0, qv ? 8 : 6).map((it) => ({ group: 'Pages', label: it.label, sub: it.tab, href: '#/' + it.route, icon: it.icon }));
    const actionRows = ACTIONS.filter(([l]) => can('write') && (!qv || l.toLowerCase().includes(qv))).slice(0, 5).map(([l, r, ic]) => ({ group: 'Actions', label: l, href: '#/' + r, icon: ic }));
    rows = qv ? [...actionRows, ...pageRows] : [...recents().slice(0, 6).map((r) => ({ group: 'Recent', label: r.title, href: r.href, icon: 'clock' })), ...actionRows, ...pageRows];
    draw();
    if (qv.length >= 2) {
      try {
        const [a, b] = await Promise.all([get('/api/search?q=' + encodeURIComponent(qv)), get('/api/search2?q=' + encodeURIComponent(qv))]);
        if (my !== token) return;
        const rec = [...a, ...b].slice(0, 14).map((r) => ({ group: 'Records', label: r.label, sub: r.type, href: r.href, icon: 'file' }));
        rows = [...rec, ...rows]; hl = 0; draw();
      } catch (_) {}
    }
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); hl = Math.min(hl + 1, rows.length - 1); draw(); list.querySelector('.hl')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); hl = Math.max(hl - 1, 0); draw(); list.querySelector('.hl')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[hl]) go(rows[hl]); }
  };
  input.addEventListener('input', debounce(() => { hl = 0; build(); }, 160));
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(overlay);
  input.focus(); build();
}
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (state.me) openPalette(); }
  else if (e.key === '/' && state.me && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); openPalette(); }
});

// ---------- router ----------
let navToken = 0;
async function route() {
  if (!state.me) return;
  const token = ++navToken;
  const [pathPart, queryPart] = (location.hash.slice(2) || 'dashboard').split('?');
  const segs = pathPart.split('/').filter(Boolean);
  const name = segs[0] || 'dashboard';
  const args = { segs: segs.slice(1), query: Object.fromEntries(new URLSearchParams(queryPart || '')), name, full: pathPart };
  let best = null, bs = 0;
  const pool = allItems();
  for (const it of pool) { const s = matchScore(it, args); if (s > bs) { bs = s; best = it; } else if (s === bs && s > 0 && it.tabIndex === curTab && best && best.tabIndex !== curTab) { best = it; } }
  activeKey = name === 'dashboard' ? 'dashboard' : best ? best.route : null;
  if (layout() === 'ribbon') { if (best) curTab = best.tabIndex; } else { activeGroup = best ? best.groupId : name === 'dashboard' ? 'overview' : null; if (activeGroup) { const o = openSet(); o.add(activeGroup); saveOpen(o); } if (crumbEl) { crumbEl.replaceChildren(best ? h('small', {}, best.group + ' ›') : null, best ? best.label : name === 'dashboard' ? 'Dashboard' : name === 'profile' ? 'My account' : ''); } }
  window.__pageIcon = best ? { icon: best.icon, tone: tone(SIDEBAR.find((g) => g.id === best.groupId)?.tone || 'primary') } : null;
  drawNav();
  content.replaceChildren(loading());
  content.scrollTop = 0;
  document.title = (best ? best.label + ' · ' : '') + 'Alpha LIMS';
  const loader = PAGES[name];
  if (!loader) { content.replaceChildren(h('div', { class: 'empty' }, 'Page not found. ', h('a', { href: '#/dashboard' }, 'Go to the dashboard'))); return; }
  try {
    const mod = await loader();
    const page = (mod.pages && mod.pages[name]) || mod.default;
    const node = h('div', {});
    await page(node, args);
    if (token !== navToken) return;
    node.prepend(h('div', { class: 'print-head' }, h('div', {}, h('b', {}, state.meta.settings.company_name || 'Alpha'), h('h1', {}, (node.querySelector('.page-head h2') || {}).textContent || document.title)), h('small', {}, `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${state.me.full_name}`)));
    content.replaceChildren(node);
    if (args.query.new) { const b = node.querySelector('[data-new]'); if (b) setTimeout(() => b.click(), 60); }
    const title = node.querySelector('.page-head h2');
    if (title && args.segs.length) { const r = recents().filter((x) => x.href !== '#/' + args.full); r.unshift({ href: '#/' + args.full, title: title.textContent.slice(0, 70) }); prefs.set('recent', JSON.stringify(r.slice(0, 10))); }
  } catch (e) {
    if (token !== navToken) return;
    console.error(e);
    content.replaceChildren(h('div', { class: 'alert err' }, icon('alert'), 'Could not open this page: ' + e.message));
  }
  refreshMeta().then(() => { drawNav(); }).catch(() => {});
  loadNotes();
}
navHook.go = route;
navHook.rebuild = () => { document.documentElement.classList.remove('x'); buildShell(); route(); loadNotes(); };

async function start() {
  let me;
  try { me = await get('/api/me'); } catch (_) { return showLogin(); }
  state.me = me;
  try { await refreshMeta(); } catch (e) { return showLogin(e.message); }
  buildShell();
  if (!location.hash) location.hash = '#/dashboard';
  route(); loadNotes(); maybeTour();
}
setUnauthorizedHandler(() => { state.me = null; showLogin('Your session has ended. Please sign in again.'); });
window.addEventListener('hashchange', route);
setInterval(() => { if (state.me) loadNotes(); }, 120000);
start();
