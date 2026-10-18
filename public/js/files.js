// Digital archive attached to any record (customer, project, quotation, report ...): index (category) assignment, check-out / check-in,
// search, grouped tiles, paste / camera capture, upload progress and "download all as one zip".
import { h, icon, modal, get, put, del, api, toast, fail, confirmBox, fdt, num } from './util.js';
import { state } from './state.js';

const size = (b) => (b > 1048576 ? num(b / 1048576, 1) + ' MB' : b > 1024 ? num(b / 1024, 0) + ' KB' : (b || 0) + ' B');
const ext = (n) => (n.includes('.') ? n.split('.').pop().slice(0, 4).toUpperCase() : 'FILE');
const isImg = (f) => /^image\/(png|jpe?g|gif|webp)$/.test(f.mime || '');
const tone = (n) => { const e = ext(n); return /PDF/.test(e) ? 'red' : /DOC|DOCX|RTF/.test(e) ? 'blue' : /XLS|XLSX|CSV/.test(e) ? 'green' : /PNG|JPG|JPEG|GIF|WEBP|HEIC/.test(e) ? 'purple' : /ZIP|RAR|7Z/.test(e) ? 'orange' : 'gray'; };

function xhrUpload(fd, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/files'); x.setRequestHeader('X-Requested-With', 'alpha'); x.withCredentials = true;
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch (_) {} x.status >= 200 && x.status < 300 ? resolve(j) : reject(new Error((j && j.error) || `Upload failed (${x.status})`)); };
    x.onerror = () => reject(new Error('Cannot reach the server. Check your connection.'));
    x.send(fd);
  });
}
const iconBtn = (ic, title, onclick, cls = '', dis = false) => h('button', { class: 'btn sm ghost ' + cls, type: 'button', title, 'aria-label': title, disabled: dis, onclick }, icon(ic));

// Mounts the file manager into `host`. Returns { reload, destroy }.
export function mountFiles(host, entity, id, title, onChange) {
  const cats = state.meta.lookups.file_categories;
  const caps = state.me.caps;
  const canWrite = ['*', 'write', 'config', 'write_invoice'].some((c) => caps.includes(c));
  const canDelete = caps.includes('*') || caps.includes('delete');
  let rows = [], q = '';
  const tiles = h('div', { class: 'fo-files' });
  const summary = h('span', { class: 'muted fo-fsum' });
  const prog = h('div', { class: 'fo-prog hidden' }, h('i'), h('span'));
  const catSel = h('select', { class: 'inp sm', title: 'Index (category) given to files you add now' }, ...cats.map((c) => h('option', {}, c)));
  const picker = h('input', { type: 'file', multiple: true, class: 'hidden' });
  const camera = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden' });
  const search = h('input', { class: 'inp sm', type: 'search', placeholder: 'Search files…', 'aria-label': 'Search files', oninput: (e) => { q = e.target.value.trim().toLowerCase(); draw(); } });
  const zone = h('div', { class: 'dropzone fo-drop', tabindex: 0, title: 'Drop files here or click to browse' }, icon('upload', 20), h('span', {}, h('b', {}, 'Drop files here'), ' or click to browse · PDF, Word, Excel, photos up to 60 MB each'));

  async function upload(files, label) {
    if (!files.length) return;
    const fd = new FormData();
    fd.append('entity', entity); fd.append('entity_id', id); fd.append('category', catSel.value);
    for (const f of files) fd.append('file', f, f.name);
    prog.classList.remove('hidden'); prog.firstChild.style.width = '0%'; prog.lastChild.textContent = `Uploading ${label || files.length + ' file(s)'} (0%)…`;
    try {
      await xhrUpload(fd, (p) => { prog.firstChild.style.width = p + '%'; prog.lastChild.textContent = `Uploading ${label || files.length + ' file(s)'} (${p}%)…`; });
      toast(`${files.length} file(s) added`); await load(); onChange && onChange();
    } catch (e) { fail(e); } finally { prog.classList.add('hidden'); }
  }
  const named = (f, i, pre) => (f.name && !/^image\.(png|jpe?g)$/i.test(f.name) ? f : new File([f], `${pre}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}${i ? '-' + i : ''}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }));
  zone.onclick = () => picker.click();
  zone.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picker.click(); } };
  picker.onchange = () => { upload([...picker.files]); picker.value = ''; };
  camera.onchange = () => { upload([...camera.files].map((f, i) => named(f, i, 'photo')), 'photo'); camera.value = ''; };
  zone.ondragover = (e) => { e.preventDefault(); zone.classList.add('over'); };
  zone.ondragleave = () => zone.classList.remove('over');
  zone.ondrop = (e) => { e.preventDefault(); zone.classList.remove('over'); upload([...e.dataTransfer.files]); };
  const onPaste = (e) => {
    if (!host.isConnected) return document.removeEventListener('paste', onPaste);
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) return;
    const fs = [...(e.clipboardData?.files || [])];
    if (fs.length) { e.preventDefault(); upload(fs.map((f, i) => named(f, i, 'pasted'))); }
  };
  async function pasteClick() {
    try {
      const items = await navigator.clipboard.read(); const files = [];
      for (const it of items) for (const t of it.types) if (t.startsWith('image/')) { const b = await it.getType(t); files.push(new File([b], 'image.' + (t.split('/')[1] || 'png'), { type: t })); }
      if (!files.length) return toast('The clipboard has no image. Copy a screenshot or picture first, or press Ctrl/⌘+V.', 'err');
      upload(files.map((f, i) => named(f, i, 'pasted')));
    } catch (_) { toast('Click an empty area of this window and press Ctrl/⌘+V to paste an image.', 'err'); }
  }
  if (canWrite) document.addEventListener('paste', onPaste);

  async function checkIn(f) {
    const inp = h('input', { type: 'file' });
    modal({ title: `Check in · ${f.name}`, size: 'sm', body: h('div', { class: 'col gap-s' }, h('p', { style: { margin: 0 } }, 'Upload the edited file to replace the stored version (optional), then the file is locked for editing again.'), h('label', { class: 'lb' }, 'Edited file (optional)'), inp),
      buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Check in', cls: 'primary', onClick: async () => {
        const fd = new FormData(); if (inp.files[0]) fd.append('file', inp.files[0]);
        await api('POST', `/api/files/${f.id}/checkin`, fd, true); toast(inp.files[0] ? 'New version stored and file checked in' : 'File checked in'); await load(); } }] });
  }
  async function rename(f) {
    const inp = h('input', { class: 'inp', value: f.name });
    modal({ title: 'Rename file', size: 'sm', body: h('div', { class: 'col gap-s' }, h('label', { class: 'lb' }, 'File name'), inp), buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Rename', cls: 'primary', onClick: async () => { await put(`/api/files/${f.id}`, { name: inp.value }); await load(); } }] });
  }

  const tile = (f) => {
    const mine = f.locked_by === state.me.username, admin = state.me.role === 'admin';
    const blocked = !!f.locked_by && !mine && !admin;
    const thumb = isImg(f) ? h('a', { class: 'fo-thumb', href: `/files/${f.id}`, target: '_blank', rel: 'noopener', title: 'Open ' + f.name }, h('img', { src: `/files/${f.id}`, loading: 'lazy', alt: f.name })) : h('a', { class: 'fo-ic ' + tone(f.name), href: `/files/${f.id}`, target: '_blank', rel: 'noopener', title: 'Open ' + f.name }, ext(f.name));
    return h('div', { class: 'fo-tile' + (f.locked_by ? ' locked' : ''), title: `${f.name}\nAdded by ${f.uploaded_by} on ${fdt(f.uploaded_at)}${f.note ? '\n' + f.note : ''}` },
      thumb,
      h('div', { class: 'fo-tmeta' },
        h('a', { class: 'fo-tname', href: `/files/${f.id}`, target: '_blank', rel: 'noopener' }, f.name),
        h('small', {}, `${size(f.size)} · ${f.uploaded_by} · ${fdt(f.uploaded_at)}${f.version > 1 ? ' · v' + f.version : ''}`),
        f.locked_by ? h('small', { class: 'fo-lock' }, icon('lock', 12), mine ? ` checked out by you${f.locked_at ? ' · ' + fdt(f.locked_at) : ''}` : ` checked out by ${f.locked_by}`) : null),
      h('div', { class: 'fo-tact' },
        canWrite ? h('select', { class: 'inp sm', title: 'Index: assign this file to a category', 'aria-label': 'Change index', disabled: blocked, onchange: async (e) => { try { await put(`/api/files/${f.id}`, { category: e.target.value }); await load(); } catch (er) { fail(er); load(); } } }, ...cats.map((c) => h('option', { selected: c === f.category }, c)), !cats.includes(f.category) ? h('option', { selected: true }, f.category) : null) : null,
        h('a', { class: 'btn sm ghost', href: `/files/${f.id}?download=1`, title: 'Download this file', 'aria-label': 'Download' }, icon('download')),
        canWrite ? (f.locked_by ? iconBtn('undo', mine || admin ? 'Check in (upload the edited file and release the lock)' : `Checked out by ${f.locked_by}`, () => checkIn(f), 'ok', blocked)
          : iconBtn('lock', 'Check out (lock the file for editing and download it)', async () => { try { await put(`/api/files/${f.id}`, { lock: true }); window.open(`/files/${f.id}?download=1`, '_blank'); await load(); } catch (e) { fail(e); } })) : null,
        canWrite ? iconBtn('edit', 'Rename', () => rename(f), '', blocked) : null,
        canDelete ? iconBtn('trash', 'Delete this file', async () => { if (await confirmBox('Delete file', `Delete "${f.name}" permanently?`, { danger: true, okLabel: 'Delete' })) { try { await del(`/api/files/${f.id}`); await load(); onChange && onChange(); } catch (e) { fail(e); } } }, 'danger', blocked) : null));
  };
  function draw() {
    const shown = rows.filter((f) => !q || `${f.name} ${f.category} ${f.uploaded_by} ${f.note || ''}`.toLowerCase().includes(q));
    const total = rows.reduce((s, f) => s + (f.size || 0), 0), out = rows.filter((f) => f.locked_by).length;
    summary.textContent = rows.length ? `${rows.length} file${rows.length === 1 ? '' : 's'} · ${size(total)}${out ? ` · ${out} checked out` : ''}${q ? ` · ${shown.length} match` : ''}` : '';
    tiles.replaceChildren();
    if (!rows.length) { tiles.append(h('div', { class: 'empty' }, 'No files archived yet.')); return; }
    if (!shown.length) { tiles.append(h('div', { class: 'empty' }, 'No file matches your search.')); return; }
    const groups = new Map();
    for (const f of shown) { const k = f.category || 'General'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
    const order = [...groups.keys()].sort((a, b) => (a === 'General' ? -1 : b === 'General' ? 1 : a.localeCompare(b)));
    for (const k of order) tiles.append(h('div', { class: 'fo-grp' }, h('div', { class: 'fm-cat', title: `${groups.get(k).length} file(s) in this index` }, k, h('em', { class: 'fo-cnt' }, groups.get(k).length)), h('div', { class: 'fo-tilegrid' }, groups.get(k).map(tile))));
  }
  async function load() {
    try { rows = await get(`/api/files?entity=${entity}&entity_id=${id}`); } catch (e) { return fail(e); }
    draw(); zipBtn.disabled = !rows.length; zipBtn.classList.toggle('disabled', !rows.length);
  }
  const zipBtn = h('a', { class: 'btn sm', href: `/api/files/zip?entity=${entity}&entity_id=${id}&label=${encodeURIComponent(title || entity)}`, title: 'Download all files of this record as one zip package', onclick: (e) => { if (!rows.length) { e.preventDefault(); toast('There are no files to download yet', 'err'); } } }, icon('package'), 'Download all');
  const bar = h('div', { class: 'fo-fbar' },
    canWrite ? h('div', { class: 'row wrap gap-s' }, h('button', { class: 'btn sm primary', type: 'button', title: 'Add files from your computer', onclick: () => picker.click() }, icon('plus'), 'Add'),
      h('button', { class: 'btn sm', type: 'button', title: 'Paste an image from the clipboard (screenshots, copied pictures)', onclick: pasteClick }, icon('copy'), 'Paste'),
      h('button', { class: 'btn sm', type: 'button', title: 'Take a photo with the device camera', onclick: () => camera.click() }, icon('eye'), 'Capture photo'),
      h('label', { class: 'row gap-s', title: 'New files are filed under this index' }, h('span', { class: 'muted' }, 'Index'), catSel)) : null,
    h('span', { class: 'grow' }), summary, search,
    h('button', { class: 'btn sm', type: 'button', title: 'Refresh the list', onclick: load }, icon('refresh')), zipBtn);
  host.replaceChildren(bar, canWrite ? zone : null, picker, camera, prog, tiles);
  load();
  return { reload: load, destroy: () => document.removeEventListener('paste', onPaste) };
}

export function openFiles(entity, id, title, onChange) {
  const host = h('div', { class: 'fo-fm' });
  const mf = mountFiles(host, entity, id, title, onChange);
  return modal({ title: `File manager · ${title}`, size: 'xl', body: host, buttons: [{ label: 'Close', onClick: () => {} }], onClose: () => mf.destroy() });
}
