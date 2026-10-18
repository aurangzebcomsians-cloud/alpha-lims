// Short guided tour for first-time users (replayable from the user menu / Help center).
import { h, icon } from './util.js';
import { prefs } from './state.js';

const STEPS = [
  { sel: '.sidebar', phone: '.bottom-nav', title: 'Everything in one place', text: 'Modules are grouped by what you do: clients & sales, project delivery, laboratory, equipment, approvals, finance and analytics. Star a page to pin it to your Favorites.' },
  { sel: '.omni button', title: 'Find anything fast', text: 'Press Ctrl/⌘ + K (or /) to jump to any page, record number, customer, sample or instrument.' },
  { sel: '.topbar .tb-btn[title="Quick create"]', title: 'Create in one click', text: 'The + button starts a quotation, customer, project, order, sample, inquiry or task from anywhere.' },
  { sel: '.topbar .tb-btn[title="Notifications"]', title: 'Your to-do list', text: 'The bell lists approvals waiting, overdue samples, expiring calibrations, unpaid invoices and more.' },
  { sel: '.topbar .tb-btn[title^="Theme"]', title: 'Make it yours', text: 'Pick a colour theme, light or dark mode, and your preferred layout. Every list and page has a Print button too.' },
];
export function startTour() {
  const steps = STEPS.map((s) => ({ ...s, el: (window.innerWidth < 700 && s.phone ? document.querySelector(s.phone) : document.querySelector(s.sel)) })).filter((s) => s.el && s.el.offsetParent !== null);
  if (!steps.length) return;
  let i = 0;
  const back = h('div', { class: 'tour-back' }), spot = h('div', { class: 'tour-spot' }), tip = h('div', { class: 'tour-tip' });
  const end = (done) => { back.remove(); spot.remove(); tip.remove(); window.removeEventListener('resize', place); if (done) prefs.set('tour', 'done'); };
  function place() {
    const s = steps[i]; const r = s.el.getBoundingClientRect(), pad = 6;
    Object.assign(spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    tip.replaceChildren(h('h4', {}, s.title), h('p', {}, s.text), h('div', { class: 'tf' }, h('div', { class: 'dots' }, steps.map((_, k) => h('i', { class: k === i ? 'on' : '' }))), h('button', { class: 'btn sm ghost', onclick: () => end(true) }, 'Skip'), h('button', { class: 'btn sm primary', onclick: () => { if (i < steps.length - 1) { i++; place(); } else end(true); } }, i < steps.length - 1 ? 'Next' : 'Done')));
    const tw = Math.min(340, window.innerWidth - 24), th = tip.offsetHeight || 170;
    let left = r.right + 16, top = r.top;
    if (left + tw > window.innerWidth - 12) { left = Math.max(12, Math.min(window.innerWidth - tw - 12, r.left)); top = r.bottom + 14; }
    if (top + th > window.innerHeight - 12) top = Math.max(12, window.innerHeight - th - 12);
    Object.assign(tip.style, { left: left + 'px', top: top + 'px' });
  }
  back.onclick = () => end(true);
  document.body.append(back, spot, tip);
  window.addEventListener('resize', place);
  place();
}
export const maybeTour = () => { if (prefs.get('tour', '') !== 'done') setTimeout(startTour, 1200); };
