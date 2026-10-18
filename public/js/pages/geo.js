// Geotechnical Investigation tab: schedule timeline, schedules list, activity board, drilling, drilling analysis, parameter design.
import { h, icon, get, post, put, del, toast, fail, confirmBox, chip, money, num, fdate, today, addDays, modal, qs } from '../util.js';
import { grid } from '../grid.js';
import { form, modalForm } from '../form.js';
import { state, can, reroute, empOptions } from '../state.js';
import { pageHead, btn, card, link, kpiCard, barList, alertBox, emptyState } from '../ui.js';
import { openActivity } from './activity.js';
import { chartDefaults } from './equip.js';

export const pages = { schedule, schedules, board, drilling, 'drilling-analysis': drillingAnalysis, 'design-params': designParams };
export default (root, args) => pages[args.name](root, args);
const css = (v) => window.__css(v);
const projectOptions = async () => (await get('/api/projects')).map((p) => ({ value: p.id, label: `${p.name} — ${p.customer_name}` }));
const GROUP_TONE = { ERT: 'blue', GPR: 'teal', MASW: 'purple', SRT: 'pink', VES: 'green', IP: 'amber', EM: 'orange', MAG: 'red', GRAV: 'slate', HVSR: 'purple', BHL: 'blue', XHS: 'teal', SUP: 'slate' };

// ---------- crew & equipment timeline ----------
async function schedule(root) {
  let from = (() => { const d = new Date(); d.setUTCDate(d.getUTCDate() - 3); return d.toISOString().slice(0, 10); })(), span = 28, by = 'crew';
  const body = h('div');
  const CELL = 38;
  const draw = async () => {
    const to = addDays(from, span - 1);
    const d = await get('/api/schedule' + qs({ from, to }));
    const days = Array.from({ length: span }, (_, i) => addDays(from, i));
    const idx = (iso) => Math.round((new Date(iso) - new Date(from)) / 864e5);
    const resources = by === 'crew' ? [...d.crew.map((c) => ({ id: c.id, name: c.name, sub: c.title })), { id: null, name: 'Unassigned', sub: 'no crew' }] : [...d.equipment.map((e) => ({ id: e.id, name: e.asset_tag, sub: e.description })), { id: null, name: 'No instrument', sub: 'not linked' }];
    const bars = {};
    for (const a of d.activities) {
      const keys = by === 'crew' ? [a.performer_id] : a.equipment.length ? a.equipment.map((e) => e.id) : [null];
      for (const k of keys) (bars[k] ||= []).push(a);
    }
    const table = h('table');
    table.append(h('thead', {}, h('tr', {}, h('th', { class: 'lab' }, by === 'crew' ? 'Crew' : 'Equipment'), ...days.map((x) => { const dt = new Date(x + 'T00:00:00Z'); const we = [5, 6].includes(dt.getUTCDay()); return h('th', { class: (we ? 'we ' : '') + (x === today() ? 'today' : ''), style: { width: CELL + 'px', minWidth: CELL + 'px', maxWidth: CELL + 'px' }, title: x }, h('div', {}, x.slice(8)), h('div', { style: { fontWeight: 500, fontSize: '10px', opacity: 0.8 } }, 'SMTWTFS'[dt.getUTCDay()] + (dt.getUTCDate() === 1 || x === from ? ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][dt.getUTCMonth()] : ''))); }))));
    const tb = h('tbody');
    let conflicts = 0;
    for (const r of resources) {
      const list = (bars[r.id] || []).slice().sort((a, b) => a.start.localeCompare(b.start));
      if (!list.length && r.id === null) continue;
      const lanes = [];
      const placed = list.map((a) => { let lane = lanes.findIndex((end) => end < a.start); if (lane < 0) { lane = lanes.length; lanes.push(a.end); } else lanes[lane] = a.end; return { a, lane }; });
      // conflict: overlap with another open (not done) activity for a real resource
      const conf = new Set();
      if (r.id !== null) for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) { const A = placed[i].a, B = placed[j].a; if (!A.done && !B.done && A.start <= B.end && B.start <= A.end) { conf.add(A.id); conf.add(B.id); } }
      conflicts += conf.size;
      const rowH = Math.max(46, lanes.length * 34 + 10);
      const tr = h('tr');
      tr.append(h('td', { class: 'lab', style: { height: rowH + 'px' }, title: r.sub || '' }, h('div', {}, r.name), h('div', { style: { fontSize: '10.5px', fontWeight: 500, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis' } }, r.sub || '')));
      days.forEach((x, i) => { const dt = new Date(x + 'T00:00:00Z'); const td = h('td', { class: ([5, 6].includes(dt.getUTCDay()) ? 'we ' : '') + (x === today() ? 'today' : ''), style: { height: rowH + 'px', width: CELL + 'px', minWidth: CELL + 'px', maxWidth: CELL + 'px' } }); tr.append(td); });
      for (const { a, lane } of placed) {
        const s = Math.max(0, idx(a.start)), e = Math.min(span - 1, idx(a.end));
        if (e < 0 || s > span - 1) continue;
        const cell = tr.children[1 + s];
        const bar = h('div', { class: 'gbar' + (conf.has(a.id) ? ' conflict' : '') + (a.done ? ' done' : ''), style: { left: '2px', top: 6 + lane * 34 + 'px', width: (e - s + 1) * CELL - 4 + 'px', '--tone': `var(--${GROUP_TONE[a.service_group] || 'blue'})` }, title: `${a.order_number} · ${a.description}\n${a.project_name}\n${a.start} → ${a.end}${a.performer ? '\nCrew: ' + a.performer : ''}${a.equipment.length ? '\nEquipment: ' + a.equipment.map((x) => x.tag).join(', ') : ''}${conf.has(a.id) ? '\n⚠ DOUBLE BOOKED' : ''}`, onclick: () => openActivity(a.id, { onChange: draw }) }, `${a.service_group} · ${a.project_name}`);
        cell.append(bar);
      }
      tb.append(tr);
    }
    table.append(tb);
    const groups = [...new Set(d.activities.map((a) => a.service_group))];
    body.replaceChildren(
      conflicts ? alertBox('err', icon('alert'), `${conflicts / 2 | 0 || 1} scheduling conflict(s): the same ${by === 'crew' ? 'person' : 'instrument'} is booked on overlapping open activities (outlined in red). Open the activity to reassign.`) : null,
      h('div', { class: 'gantt' }, table), h('div', { class: 'legend', style: { marginTop: '10px' } }, groups.map((g) => h('span', {}, h('i', { style: { background: `var(--${GROUP_TONE[g] || 'blue'})` } }), g)), h('span', {}, h('i', { style: { background: 'var(--slate)', opacity: 0.5 } }), 'faded = completed')));
  };
  const ctl = h('div', { class: 'row wrap' },
    h('div', { class: 'pill-nav', style: { margin: 0 } }, [['crew', 'By crew'], ['equipment', 'By equipment']].map(([k, l]) => h('button', { class: k === by ? 'on' : '', onclick: (e) => { by = k; ctl.querySelectorAll('.pill-nav button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); draw(); } }, l))),
    btn('', 'chevr', () => { from = addDays(from, -7); draw(); }, 'sm', { title: 'Back a week', style: { transform: 'scaleX(-1)' } }), btn('Today', 'cal', () => { from = addDays(today(), -3); draw(); }, 'sm'), btn('', 'chevr', () => { from = addDays(from, 7); draw(); }, 'sm', { title: 'Forward a week' }),
    h('select', { class: 'inp sm', onchange: (e) => { span = Number(e.target.value); draw(); } }, [14, 28, 42, 60].map((n) => h('option', { value: n, selected: n === span }, n + ' days'))));
  root.append(pageHead({ title: 'Schedule calendar', sub: 'Who is where, with which instrument. Bars are activities; click one to open it. Double-booked people or instruments are flagged.' }), h('div', { style: { marginBottom: '12px' } }, ctl), body);
  await draw();
}

// ---------- schedules list ----------
async function schedules(root) {
  const d = await get('/api/schedule' + qs({ from: addDays(today(), -120), to: addDays(today(), 120) }));
  const rows = d.activities.map((a) => ({ ...a, state: a.done ? 'done' : a.end < today() ? 'overdue' : a.start <= today() ? 'running' : 'upcoming', equipment_tags: a.equipment.map((e) => e.tag).join(', ') }));
  const STATE = { done: ['Completed', 'green'], overdue: ['Overdue', 'red'], running: ['In progress', 'orange'], upcoming: ['Upcoming', 'blue'] };
  const g = grid({
    rows, exportName: 'schedules', pageSize: 50, onOpen: (r) => openActivity(r.id, { onChange: async () => g.setRows((await get('/api/schedule' + qs({ from: addDays(today(), -120), to: addDays(today(), 120) }))).activities.map((a) => ({ ...a, state: a.done ? 'done' : a.end < today() ? 'overdue' : a.start <= today() ? 'running' : 'upcoming', equipment_tags: a.equipment.map((e) => e.tag).join(', ') }))) }), rowClass: (r) => (r.state === 'overdue' ? 'row-bad' : ''),
    columns: [{ key: 'start', label: 'Start', type: 'date' }, { key: 'end', label: 'End', type: 'date' }, { key: 'state', label: 'State', render: (r) => h('span', { class: 'chip ' + STATE[r.state][1] }, STATE[r.state][0]), value: (r) => STATE[r.state][0] }, { key: 'order_number', label: 'Order', cls: 'mono' }, { key: 'description', label: 'Activity', w: 260 }, { key: 'project_name', label: 'Project', w: 200 }, { key: 'customer_name', label: 'Customer', w: 160 },
      { key: 'performer', label: 'Crew' }, { key: 'equipment_tags', label: 'Equipment', render: (r) => h('span', {}, r.equipment.map((e) => h('span', { class: 'tag' }, e.tag))) }, { key: 'quantity', label: 'Qty', type: 'num', render: (r) => `${num(r.quantity)} ${r.unit || ''}` }],
  });
  root.append(pageHead({ title: 'Schedules', sub: 'All scheduled activities from four months back to four months ahead. Click one to plan crew, instruments or dates.' }), g.el);
}

// ---------- activity board ----------
async function board(root) {
  const rows = await get('/api/board');
  const COLS = [['registered', 'Registered', 'slate'], ['scheduled', 'Scheduled', 'blue'], ['performed', 'Performed · no report', 'teal'], ['review', 'Report in review', 'orange'], ['approved', 'Report approved', 'green'], ['delivered', 'Delivered', 'purple']];
  let filter = '';
  const wrap = h('div', { class: 'board' });
  const draw = () => {
    const f = filter.trim().toLowerCase();
    wrap.replaceChildren(...COLS.map(([k, l, tn]) => { const list = rows.filter((r) => r.stage === k && (!f || (r.description + r.project_name + r.customer_name + r.report_no + (r.performer || '')).toLowerCase().includes(f))); return h('div', { class: 'bcol' }, h('h4', {}, h('i', { style: { width: '9px', height: '9px', borderRadius: '3px', background: `var(--${tn})` } }), l, h('span', { class: 'n' }, list.length)),
      h('div', { class: 'bcards' }, list.slice(0, 60).map((r) => h('div', { class: 'bcard', style: { '--tone': `var(--${tn})` }, onclick: () => openActivity(r.id, { onChange: async () => { rows.splice(0, rows.length, ...(await get('/api/board'))); draw(); } }) }, h('b', {}, r.description), h('small', {}, `${r.order_number} · ${r.project_name}`), h('small', {}, `${r.performer || 'unassigned'}${r.sched_start ? ' · ' + fdate(r.sched_start) : ''}`), h('div', { class: 'row gap-s', style: { marginTop: '6px' } }, h('span', { class: 'tag' }, r.service_group), r.equipment_count ? h('span', { class: 'tag' }, '⚙ ' + r.equipment_count) : null, r.dataset_count ? h('span', { class: 'tag' }, '〰 ' + r.dataset_count) : null, r.report_status ? h('span', { style: { marginLeft: 'auto' } }, chip('report', r.report_status)) : null))), list.length > 60 ? h('small', { class: 'muted', style: { padding: '4px 8px' } }, `+${list.length - 60} more`) : null)); }));
  };
  const find = h('input', { class: 'inp sm', placeholder: 'Filter cards…', style: { width: '220px' }, oninput: (e) => { filter = e.target.value; draw(); } });
  root.append(pageHead({ title: 'Activity board', sub: 'Every open activity by stage. Cards move on automatically as work is completed, reported, approved and delivered.', actions: [find] }), wrap);
  draw();
}

// ---------- drilling ----------
async function drilling(root) {
  const rows = await get('/api/boreholes');
  const projects = await projectOptions();
  const open = (row) => modalForm({ title: row ? `Borehole ${row.code}` : 'New drilling task', size: 'xl', values: row || { status: 'planned' }, submit: 'Save',
    fields: [{ key: 'project_id', label: 'Project', type: 'combo', options: projects, required: true, span: 4 }, { key: 'location', label: 'Location / chainage', span: 2 }, { key: 'method', label: 'Method', type: 'select', options: ['Rotary core', 'Rotary wash', 'Percussion', 'Auger', 'Sonic'] }, { key: 'rig', label: 'Rig' }, { key: 'driller', label: 'Driller', type: 'combo', options: empOptions() },
      { key: 'planned_depth', label: 'Planned depth (m)', type: 'number', required: true, min: 0 }, { key: 'drilled_depth', label: 'Drilled depth (m)', type: 'number', min: 0 }, { key: 'diameter_mm', label: 'Diameter (mm)', type: 'number', min: 0 }, { key: 'water_level', label: 'Water level (m)', type: 'number', min: 0 },
      { key: 'status', label: 'Status', type: 'select', options: ['planned', 'drilling', 'completed', 'abandoned'], required: true, allowEmpty: false }, { key: 'start_date', label: 'Start date', type: 'date' }, { key: 'end_date', label: 'End date', type: 'date' }, { key: 'latitude', label: 'Latitude', type: 'number' }, { key: 'longitude', label: 'Longitude', type: 'number' }, { key: 'notes', label: 'Notes', type: 'textarea', span: 6, rows: 2 }],
    onSubmit: async (v) => { if (row) await put('/api/boreholes/' + row.id, v); else await post('/api/boreholes', v); toast('Saved'); g.reload(); } });
  const g = grid({
    rows, exportName: 'boreholes', pageSize: 25, onOpen: open,
    columns: [{ key: 'code', label: 'Borehole', cls: 'mono', render: (r) => h('b', {}, r.code) }, { key: 'status', label: 'Status', chip: 'bh' }, { key: 'location', label: 'Location', w: 200 }, { key: 'project_name', label: 'Project', w: 200 }, { key: 'method', label: 'Method' }, { key: 'rig', label: 'Rig' }, { key: 'driller_name', label: 'Driller' },
      { key: 'progress', label: 'Progress', nofilter: true, value: (r) => (r.planned_depth ? Math.min(100, Math.round((100 * (r.drilled_depth || 0)) / r.planned_depth)) : 0), render: (r) => h('div', { class: 'meter' }, h('div', { class: 'progress' }, h('i', { style: { width: Math.min(100, (100 * (r.drilled_depth || 0)) / (r.planned_depth || 1)) + '%', background: r.status === 'abandoned' ? 'var(--red)' : 'var(--primary)' } })), h('small', {}, `${num(r.drilled_depth, 1)}/${num(r.planned_depth, 0)} m`)) },
      { key: 'water_level', label: 'Water (m)', type: 'num' }, { key: 'start_date', label: 'Start', type: 'date' }, { key: 'end_date', label: 'End', type: 'date' }],
    toolbar: [can('write') ? btn('New drilling task', 'plus', () => open(null), 'primary', { 'data-new': 1 }) : null],
  });
  g.reload = async () => g.setRows(await get('/api/boreholes'));
  root.append(pageHead({ title: 'Drilling tasks', sub: 'Boreholes planned, being drilled and completed, with rig, driller and progress.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Boreholes', rows.length, `${rows.filter((r) => r.status === 'completed').length} completed`, 'blue'), kpiCard('Drilling now', rows.filter((r) => r.status === 'drilling').length, 'active rigs', 'orange'), kpiCard('Metres drilled', num(rows.reduce((s, r) => s + (r.drilled_depth || 0), 0), 0), `of ${num(rows.reduce((s, r) => s + (r.planned_depth || 0), 0), 0)} planned`, 'green'), kpiCard('Abandoned', rows.filter((r) => r.status === 'abandoned').length, 'lost holes', 'red')), g.el);
}
async function drillingAnalysis(root) {
  const d = await get('/api/drilling-analysis');
  const c1 = h('canvas'), c2 = h('canvas');
  root.append(pageHead({ title: 'Drilling analysis', sub: 'Productivity by rig, driller and method, and metres completed per month.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Boreholes', d.totals.n, `${d.totals.completed || 0} completed`, 'blue'), kpiCard('Metres drilled', num(d.totals.drilled, 0), `${num(d.totals.planned, 0)} m planned`, 'green'), kpiCard('Achievement', d.totals.planned ? Math.round((100 * d.totals.drilled) / d.totals.planned) + '%' : '—', 'drilled vs planned', 'purple'), kpiCard('Active rigs', d.totals.active || 0, 'drilling now', 'orange')),
    h('div', { class: 'grid2' }, card('Metres per month', h('div', { class: 'chart-box sm' }, c1)), card('Metres by method', h('div', { class: 'chart-box sm' }, c2))),
    h('div', { class: 'grid2', style: { marginTop: '16px' } }, card('By rig', barList(d.byRig.map((r) => ({ label: r.rig, value: r.metres || 0, text: `${num(r.metres, 0)} m · ${r.holes} holes` })), { tone: 'blue' })), card('By driller', barList(d.byDriller.map((r) => ({ label: r.name, value: r.metres || 0, text: `${num(r.metres, 0)} m · ${r.holes} holes` })), { tone: 'green' }))));
  const C = await chartDefaults();
  new C(c1, { type: 'bar', data: { labels: d.monthly.map((m) => m.m), datasets: [{ data: d.monthly.map((m) => m.metres), backgroundColor: css('--primary'), borderRadius: 5 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } } });
  new C(c2, { type: 'doughnut', data: { labels: d.byMethod.map((m) => m.method), datasets: [{ data: d.byMethod.map((m) => m.metres || 0), backgroundColor: [css('--blue'), css('--teal'), css('--orange'), css('--purple'), css('--green')], borderWidth: 2, borderColor: css('--panel') }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '60%', plugins: { legend: { position: 'right' } } } });
}

// ---------- geotechnical parameter design ----------
async function designParams(root) {
  const rows = await get('/api/design-params');
  const projects = await projectOptions();
  const open = (row, preset) => modalForm({ title: row ? 'Design parameter' : 'New design parameter', size: 'wide', values: row || preset || { status: 'draft' }, submit: 'Save',
    fields: [{ key: 'project_id', label: 'Project', type: 'combo', options: projects, required: true, span: 4 }, { key: 'status', label: 'Status', type: 'select', options: ['draft', 'approved'], allowEmpty: false, required: true }, { key: 'parameter', label: 'Parameter', required: true, span: 3 }, { key: 'value', label: 'Design value', type: 'number', required: true }, { key: 'unit', label: 'Unit' }, { key: 'source', label: 'Source', span: 3 }, { key: 'basis', label: 'Basis / derivation', type: 'textarea', span: 3, rows: 2 }],
    onSubmit: async (v) => { if (row) await put('/api/design-params/' + row.id, v); else await post('/api/design-params', v); toast('Saved'); g.reload(); } });
  const suggest = () => modalForm({ title: 'Suggest parameters from test results', size: 'wide', submit: 'Show suggestions', fields: [{ key: 'project_id', label: 'Project', type: 'combo', options: projects, required: true, span: 6 }],
    onSubmit: async (v) => { const s = await get('/api/design-params-suggest?project_id=' + v.project_id); modal({ title: 'Suggested parameters', size: 'wide', body: s.length ? h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Parameter', 'Value', 'Unit', 'Source', ''].map((x) => h('th', {}, x)))), h('tbody', {}, s.map((x) => h('tr', {}, h('td', {}, x.parameter), h('td', { class: 'right' }, num(x.value, 3)), h('td', {}, x.unit), h('td', {}, x.source), h('td', {}, btn('Add as draft', 'plus', async () => { try { await post('/api/design-params', { project_id: v.project_id, parameter: x.parameter, value: x.value, unit: x.unit, source: x.source, status: 'draft' }); toast('Added'); g.reload(); } catch (e) { fail(e); } }, 'sm')))))) : alertBox('info', 'No completed lab or field tests exist for this project yet.'), buttons: [{ label: 'Close', onClick: () => {} }] }); } });
  const g = grid({
    rows, exportName: 'design-parameters', pageSize: 25, onOpen: (r) => open(r),
    columns: [{ key: 'project_name', label: 'Project', w: 220 }, { key: 'parameter', label: 'Parameter', w: 240, render: (r) => h('b', {}, r.parameter) }, { key: 'value', label: 'Design value', type: 'num', render: (r) => `${num(r.value, 3)} ${r.unit || ''}` }, { key: 'status', label: 'Status', chip: 'dp' }, { key: 'source', label: 'Source', w: 220 }, { key: 'recommended_by', label: 'Recommended by' }, { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => (can('delete') ? btn('', 'trash', async () => { try { await del('/api/design-params/' + r.id); g.reload(); } catch (e) { fail(e); } }, 'sm ghost danger') : null) }],
    toolbar: [can('write') ? btn('New parameter', 'plus', () => open(null), 'primary', { 'data-new': 1 }) : null, can('write') ? btn('Suggest from tests', 'zap', suggest) : null],
  });
  g.reload = async () => g.setRows(await get('/api/design-params'));
  root.append(pageHead({ title: 'Geotechnical parameter design', sub: 'Design values recommended to the designer, with their basis. Approval needs the report-approver permission.' }), g.el);
}
