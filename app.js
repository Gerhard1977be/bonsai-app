/* Bonsai-Sammlung – Hauptlogik (Vanilla JS, keine Abhängigkeiten) */
'use strict';

/* ---------- Konstanten ---------- */
const EVENT_TYPES = {
  fertilize: { label: 'Düngen', icon: '🧪' },
  water:     { label: 'Giessen (besonders)', icon: '💧' },
  repot:     { label: 'Umtopfen', icon: '🪴' },
  prune:     { label: 'Rückschnitt', icon: '✂️' },
  pinch:     { label: 'Pinzieren', icon: '🤏' },
  wire:      { label: 'Drahten', icon: '🌀' },
  unwire:    { label: 'Draht entfernen', icon: '➰' },
  defoliate: { label: 'Entblättern', icon: '🍂' },
  protect:   { label: 'Pflanzenschutz', icon: '🛡️' },
  winter:    { label: 'Überwinterung', icon: '❄️' },
  other:     { label: 'Sonstiges', icon: '📝' }
};
const STATUS = { active: 'In der Sammlung', sold: 'Verkauft', given: 'Abgegeben', dead: 'Eingegangen' };
const BACKUP_WARN_DAYS = 30;
/* Wiederholungs-Intervalle in Tagen. Vielfache von 365 werden als Kalenderjahre gerechnet. */
const REPEAT_OPTIONS = {
  0: 'nicht wiederholen', 7: 'jede Woche', 14: 'alle 2 Wochen', 21: 'alle 3 Wochen', 28: 'alle 4 Wochen',
  42: 'alle 6 Wochen', 90: 'alle 3 Monate', 182: 'halbjährlich', 365: 'jährlich',
  730: 'alle 2 Jahre', 1095: 'alle 3 Jahre', 1460: 'alle 4 Jahre'
};
function repeatLabel(days) { return Object.hasOwn(REPEAT_OPTIONS, days) ? REPEAT_OPTIONS[days] : `alle ${Number(days) || 0} Tage`; }
/* Nachschlagen nur in eigenen Einträgen (nicht in Object.prototype wie «toString») */
function evType(t) { return Object.hasOwn(EVENT_TYPES, t) ? EVENT_TYPES[t] : EVENT_TYPES.other; }
function statusLabel(s) { return Object.hasOwn(STATUS, s) ? STATUS[s] : STATUS.active; }
function nextDue(fromIso, days) {
  if (days % 365 === 0) {
    const [y, m, d] = fromIso.split('-').map(Number);
    return todayISO(new Date(y + days / 365, m - 1, d));
  }
  return addDays(fromIso, days);
}

/* ---------- Hilfsfunktionen ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = s => esc(s).replace(/\n/g, '<br>');

function todayISO(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return todayISO(new Date(y, m - 1, d + n));
}
function daysBetween(a, b) {
  const t = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}
/* Gibt nur Ziffern und Punkte aus – sicher für HTML, auch bei manipulierten Daten */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}/;
function fmtDate(iso) {
  if (typeof iso !== 'string' || !ISO_DATE.test(iso)) return '–';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}
function relDue(due) {
  const diff = daysBetween(todayISO(), due);
  if (diff < 0) return { text: `überfällig seit ${-diff} ${-diff === 1 ? 'Tag' : 'Tagen'}`, cls: 'overdue' };
  if (diff === 0) return { text: 'heute', cls: 'today' };
  if (diff === 1) return { text: 'morgen', cls: 'soon' };
  return { text: `in ${diff} Tagen`, cls: diff <= 7 ? 'soon' : '' };
}
function num(v) {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(',', '.').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

let settings = { currency: 'CHF', owner: '' };
/* Ergebnis ist bereits HTML-sicher (escaped) */
function money(v) {
  if (v == null || v === '' || !Number.isFinite(Number(v))) return '–';
  try {
    return esc(new Intl.NumberFormat('de-CH', { style: 'currency', currency: settings.currency || 'CHF' }).format(v));
  } catch {
    return esc(`${Number(v).toFixed(2)} ${settings.currency}`);
  }
}

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
}

/* Objekt-URLs für Fotos: werden bei jedem Seitenwechsel freigegeben */
let urlPool = [];
function blobUrl(blob) {
  if (!blob) return '';
  const u = URL.createObjectURL(blob);
  urlPool.push(u);
  return u;
}
function releaseUrls() { urlPool.forEach(u => URL.revokeObjectURL(u)); urlPool = []; }

/* ---------- Modal-Dialoge (keine Browser-Popups) ---------- */
let modalResolve = null;
function openModal(html) {
  $('#modalBody').innerHTML = html;
  $('#modal').hidden = false;
  document.body.classList.add('modal-open');
  return new Promise(res => { modalResolve = res; });
}
function closeModal(value = null) {
  $('#modal').hidden = true;
  $('#modalBody').innerHTML = '';
  document.body.classList.remove('modal-open');
  const r = modalResolve; modalResolve = null;
  if (r) r(value);
}

function confirmDialog(text, okLabel = 'OK', danger = false) {
  const p = openModal(`
    <p class="confirm-text">${esc(text)}</p>
    <div class="modal-actions">
      <button class="btn ghost" data-action="modal-cancel">Abbrechen</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" data-action="modal-ok">${esc(okLabel)}</button>
    </div>`);
  return p.then(v => v === true);
}

/* Generisches Formular. fields: [{name,label,type,value,options,required,placeholder,show}] */
function formDialog({ title, fields, submit = 'Speichern', extraHtml = '' }) {
  const fieldHtml = fields.map(f => {
    const id = 'f_' + f.name;
    const req = f.required ? 'required' : '';
    const val = f.value ?? '';
    let input;
    if (f.type === 'select') {
      input = `<select id="${esc(id)}" name="${f.name}" ${req}>` +
        Object.entries(f.options).map(([k, v]) => `<option value="${esc(k)}" ${String(k) === String(val) ? 'selected' : ''}>${esc(v)}</option>`).join('') +
        `</select>`;
    } else if (f.type === 'textarea') {
      input = `<textarea id="${esc(id)}" name="${f.name}" rows="${f.rows || 4}" placeholder="${esc(f.placeholder || '')}" ${req}>${esc(val)}</textarea>`;
    } else {
      const inputmode = f.type === 'money' ? 'inputmode="decimal"' : '';
      const type = f.type === 'money' ? 'text' : (f.type || 'text');
      input = `<input id="${esc(id)}" name="${f.name}" type="${type}" ${inputmode} value="${esc(val)}" placeholder="${esc(f.placeholder || '')}" ${f.min != null ? `min="${f.min}"` : ''} ${req}>`;
    }
    return `<label class="field" data-field="${f.name}" ${f.hidden ? 'hidden' : ''}><span>${esc(f.label)}${f.required ? ' *' : ''}</span>${input}</label>`;
  }).join('');
  const p = openModal(`
    <h2>${esc(title)}</h2>
    <form id="modalForm" novalidate>
      ${extraHtml}
      ${fieldHtml}
      <div class="modal-actions">
        <button type="button" class="btn ghost" data-action="modal-cancel">Abbrechen</button>
        <button type="submit" class="btn primary">${esc(submit)}</button>
      </div>
    </form>`);
  const form = $('#modalForm');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const missing = fields.find(f => f.required && !form.elements[f.name].value.trim());
    if (missing) { form.elements[missing.name].focus(); toast(`Bitte «${missing.label}» ausfüllen.`); return; }
    const out = {};
    for (const f of fields) {
      const v = form.elements[f.name].value.trim();
      out[f.name] = f.type === 'money' || f.type === 'number' ? num(v) : v;
    }
    closeModal(out);
  });
  return { promise: p, form };
}

/* ---------- Bilder verkleinern ---------- */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild konnte nicht gelesen werden (Format?)')); };
    img.src = url;
  });
}
function resizeTo(img, maxSide, quality) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const scale = Math.min(1, maxSide / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * scale)), h = Math.max(1, Math.round(ih * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  return new Promise(res => c.toBlob(b => { c.width = c.height = 0; res(b); }, 'image/jpeg', quality));
}
/* Grosse Handyfotos (12–200 MP) können den Speicher sprengen. Darum: erst normal versuchen,
   bei Fehler oder leerem Ergebnis verkleinert dekodieren (createImageBitmap mit resizeWidth). */
async function processPhoto(file) {
  let blob = null, thumb = null;
  try {
    const img = await loadImage(file);
    blob = await resizeTo(img, 1600, 0.82);
    thumb = blob ? await resizeTo(img, 480, 0.75) : null;
    img.src = '';
  } catch (err) { console.warn('Normales Laden fehlgeschlagen, versuche Fallback', err); }
  if ((!blob || !thumb) && window.createImageBitmap) {
    const bmp = await createImageBitmap(file, { resizeWidth: 1600, resizeQuality: 'high', imageOrientation: 'from-image' });
    blob = await resizeTo(bmp, 1600, 0.82);
    thumb = await resizeTo(bmp, 480, 0.75);
    bmp.close && bmp.close();
  }
  if (!blob || !blob.size) throw new Error('Bild konnte nicht verarbeitet werden (zu gross oder Format nicht unterstützt)');
  return { blob, thumb: thumb || blob };
}
function storageErrorText(err) {
  if (err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message || '')))
    return 'Der Speicher auf dem Gerät ist voll. Bitte Platz schaffen oder alte Fotos löschen.';
  return (err && err.message) || 'Unbekannter Fehler';
}
function showBusy(text) {
  let el = $('#busy');
  if (!el) {
    el = document.createElement('div');
    el.id = 'busy'; el.className = 'busy';
    document.body.appendChild(el);
  }
  el.innerHTML = `<div class="busy-card"><div class="spinner"></div><p>${esc(text)}</p><small>Bitte die App nicht schliessen.</small></div>`;
  el.hidden = false;
}
function hideBusy() { const el = $('#busy'); if (el) el.hidden = true; }

/* ---------- Datenzugriff mit Kontext ---------- */
async function loadAll() {
  const [trees, events, tasks, notes] = await Promise.all(['trees', 'events', 'tasks', 'notes'].map(s => DB.all(s)));
  return { trees, events, tasks, notes };
}
async function photosMeta(treeId) {
  const list = treeId ? await DB.byTree('photos', treeId) : await DB.all('photos');
  return list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}
async function coverThumb(tree) {
  if (tree.coverPhotoId) {
    const p = await DB.get('photos', tree.coverPhotoId);
    if (p) return p.thumb || p.blob;
  }
  const ps = await photosMeta(tree.id);
  return ps[0] ? (ps[0].thumb || ps[0].blob) : null;
}
function lastEvent(events, treeId, type) {
  return events.filter(e => e.treeId === treeId && (!type || e.type === type))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
}
function treeCosts(tree, events) {
  const extra = events.filter(e => e.treeId === tree.id && e.cost).reduce((s, e) => s + e.cost, 0);
  return (tree.price || 0) + extra;
}
function currentAge(tree) {
  if (tree.ageAtPurchase == null) return null;
  if (!tree.acquiredDate) return tree.ageAtPurchase;
  return tree.ageAtPurchase + Math.max(0, Math.floor(daysBetween(tree.acquiredDate, todayISO()) / 365.25));
}

async function askPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch { /* nicht unterstützt */ }
}

/* ---------- Routing ---------- */
function parseRoute() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { parts, query };
}
function setChrome({ title, back = false, action = '', nav }) {
  $('#pageTitle').textContent = title;
  $('#backBtn').hidden = !back;
  $('#topAction').innerHTML = action;
  document.title = title === 'Bonsai-Sammlung' ? title : `${title} · Bonsai`;
  document.querySelectorAll('.bottomnav a').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
}

let renderToken = 0;
async function render() {
  const token = ++renderToken;
  releaseUrls();
  const { parts, query } = parseRoute();
  let html = '';
  try {
    if (parts.length === 0) html = await viewHome();
    else if (parts[0] === 'trees') html = await viewTrees(query);
    else if (parts[0] === 'tree' && parts[1] === 'new') html = await viewTreeForm(null);
    else if (parts[0] === 'tree' && parts[2] === 'edit') html = await viewTreeForm(parts[1]);
    else if (parts[0] === 'tree') html = await viewTree(parts[1], query.tab || 'care');
    else if (parts[0] === 'tasks') html = await viewTasks();
    else if (parts[0] === 'settings') html = await viewSettings();
    else html = '<p>Seite nicht gefunden.</p>';
  } catch (err) {
    console.error(err);
    html = `<div class="card error">Fehler: ${esc(err.message)}</div>`;
  }
  if (token !== renderToken) return;
  $('#view').innerHTML = html;
  $('#view').scrollTop = 0;
  window.scrollTo(0, 0);
  afterRender();
}

/* Nach dem Rendern: dynamische Formularteile */
function afterRender() {
  const tf = $('#treeForm');
  if (tf) tf.addEventListener('submit', saveTreeForm);
  const search = $('#treeSearch');
  if (search) search.addEventListener('input', () => {
    const q = search.value.toLowerCase();
    document.querySelectorAll('.tree-card').forEach(c => { c.hidden = !c.dataset.search.includes(q); });
  });
}

/* ---------- Ansicht: Übersicht ---------- */
async function viewHome() {
  setChrome({ title: 'Bonsai-Sammlung', nav: 'home' });
  const { trees, events, tasks } = await loadAll();
  const active = trees.filter(t => (t.status || 'active') === 'active');
  const treeName = id => (trees.find(t => t.id === id) || {}).name || '–';
  const value = active.reduce((s, t) => s + treeCosts(t, events), 0);
  const horizon = addDays(todayISO(), 7);
  const due = tasks.filter(t => t.due <= horizon).sort((a, b) => a.due.localeCompare(b.due));
  const overdue = tasks.filter(t => t.due < todayISO()).length;
  const lastBackup = await DB.getMeta('lastBackup', null);

  if (trees.length === 0) {
    return `
      <div class="empty">
        <div class="empty-icon">🌱</div>
        <h2>Willkommen!</h2>
        <p>Noch keine Bäume erfasst. Lege deinen ersten Bonsai an – mit Foto, Art, Einkaufspreis und Pflegeterminen.</p>
        <a class="btn primary" href="#/tree/new">Ersten Baum anlegen</a>
        <p class="muted small">Daten von einem anderen Handy? <a href="#/settings">Backup importieren</a></p>
      </div>`;
  }

  const backupAge = lastBackup ? daysBetween(lastBackup.slice(0, 10), todayISO()) : null;
  const backupWarn = backupAge == null || backupAge > BACKUP_WARN_DAYS
    ? `<a class="card warn" href="#/settings">⚠️ ${backupAge == null ? 'Noch nie ein Backup erstellt.' : `Letztes Backup vor ${backupAge} Tagen.`} Die Daten liegen nur auf diesem Gerät – jetzt sichern.</a>`
    : '';

  const recent = events.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  return `
    ${backupWarn}
    <div class="stats">
      <div class="stat"><b>${active.length}</b><span>Bäume</span></div>
      <div class="stat"><b>${money(value)}</b><span>investiert</span></div>
      <div class="stat ${overdue ? 'alert' : ''}"><b>${tasks.length}</b><span>${overdue ? `${overdue} überfällig` : 'offene Termine'}</span></div>
    </div>

    <h2 class="section">Fällig in den nächsten 7 Tagen</h2>
    ${due.length ? `<ul class="list">${due.map(t => taskRow(t, treeName(t.treeId))).join('')}</ul>`
      : `<p class="muted">Nichts fällig. <a href="#/tasks">Alle Termine</a></p>`}

    <h2 class="section">Zuletzt erledigt</h2>
    ${recent.length ? `<ul class="list">${recent.map(e => `
      <li class="row" data-href="#/tree/${esc(e.treeId)}">
        <span class="row-icon">${evType(e.type).icon}</span>
        <span class="row-main"><b>${esc(evType(e.type).label)}</b> · ${esc(treeName(e.treeId))}
          ${e.product ? `<br><small>${esc(e.product)}</small>` : ''}</span>
        <span class="row-side">${fmtDate(e.date)}</span>
      </li>`).join('')}</ul>` : '<p class="muted">Noch keine Pflege eingetragen.</p>'}
  `;
}

function taskRow(t, treeName, editable = false) {
  const r = relDue(t.due);
  const type = evType(t.type);
  return `
    <li class="row">
      <span class="row-icon">${type.icon}</span>
      <span class="row-main" data-href="#/tree/${esc(t.treeId)}?tab=tasks">
        <b>${esc(t.title || type.label)}</b>${treeName ? ` · ${esc(treeName)}` : ''}<br>
        <small class="${r.cls}">${fmtDate(t.due)} – ${r.text}${t.repeatDays ? ` · ${repeatLabel(t.repeatDays)}` : ''}</small>
        ${t.product ? `<br><small class="muted">${esc(t.product)}</small>` : ''}
        ${editable ? `<br><button class="link-btn" data-action="task-edit" data-id="${esc(t.id)}">bearbeiten</button>` : ''}
      </span>
      <span class="row-side">
        <button class="btn small primary" data-action="task-done" data-id="${esc(t.id)}">Erledigt</button>
      </span>
    </li>`;
}

/* ---------- Ansicht: Bäume ---------- */
async function viewTrees(query) {
  setChrome({ title: 'Bäume', nav: 'trees', action: `<a class="btn small primary" href="#/tree/new">+ Baum</a>` });
  const { trees, events } = await loadAll();
  const showAll = query.all === '1';
  const list = trees.filter(t => showAll || (t.status || 'active') === 'active')
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const inactive = trees.filter(t => (t.status || 'active') !== 'active').length;
  if (!trees.length) return `<div class="empty"><div class="empty-icon">🌳</div><p>Noch keine Bäume.</p><a class="btn primary" href="#/tree/new">Baum anlegen</a></div>`;

  const cards = await Promise.all(list.map(async t => {
    const thumb = await coverThumb(t);
    const lf = lastEvent(events, t.id, 'fertilize');
    const search = [t.name, t.species, t.style, t.location].join(' ').toLowerCase();
    return `
      <a class="tree-card" href="#/tree/${esc(t.id)}" data-search="${esc(search)}">
        <div class="thumb">${thumb ? `<img src="${blobUrl(thumb)}" alt="" loading="lazy">` : '<span>🌳</span>'}</div>
        <div class="tree-card-body">
          <b>${esc(t.name)}</b>
          <small>${esc(t.species || '')}${t.style ? ' · ' + esc(t.style) : ''}</small>
          <small class="muted">${lf ? `Gedüngt: ${fmtDate(lf.date)}` : 'Noch nicht gedüngt'}</small>
          ${(t.status || 'active') !== 'active' ? `<small class="badge">${esc(statusLabel(t.status))}</small>` : ''}
        </div>
      </a>`;
  }));
  return `
    <input id="treeSearch" class="search" type="search" placeholder="Suchen: Name, Art, Stil, Standort …">
    <div class="tree-grid">${cards.join('')}</div>
    ${inactive ? `<p class="muted small center"><a href="#/trees${showAll ? '' : '?all=1'}">${showAll ? 'Nur aktive Bäume zeigen' : `Auch ${inactive} verkaufte/abgegebene/eingegangene zeigen`}</a></p>` : ''}
  `;
}

/* ---------- Ansicht: Baum-Detail ---------- */
async function viewTree(id, tab) {
  const tree = await DB.get('trees', id);
  if (!tree) { setChrome({ title: 'Nicht gefunden', back: true, nav: 'trees' }); return '<p>Baum nicht gefunden.</p>'; }
  setChrome({ title: tree.name, back: true, nav: 'trees', action: `<a class="btn small ghost" href="#/tree/${esc(id)}/edit">Bearbeiten</a>` });

  const [events, tasks, notes, photos] = await Promise.all([
    DB.byTree('events', id), DB.byTree('tasks', id), DB.byTree('notes', id), photosMeta(id)
  ]);
  const cover = tree.coverPhotoId ? photos.find(p => p.id === tree.coverPhotoId) : photos[0];
  const lf = lastEvent(events, id, 'fertilize');
  const lr = lastEvent(events, id, 'repot');
  const age = currentAge(tree);
  const total = treeCosts(tree, events);

  const tabs = { care: `Pflege (${events.length})`, photos: `Fotos (${photos.length})`, notes: `Gestaltung (${notes.length})`, tasks: `Termine (${tasks.length})` };
  let body = '';
  if (tab === 'care') body = tabCare(tree, events);
  else if (tab === 'photos') body = tabPhotos(tree, photos);
  else if (tab === 'notes') body = tabNotes(tree, notes);
  else body = tabTasks(tree, tasks);

  return `
    <div class="hero">
      ${cover ? `<img src="${blobUrl(cover.blob)}" alt="${esc(tree.name)}" data-action="photo-open" data-id="${esc(cover.id)}" data-tree="${esc(id)}">`
        : `<button class="hero-empty" data-action="photo-add" data-tree="${esc(id)}">📷 Erstes Foto hinzufügen</button>`}
    </div>
    <div class="card facts">
      ${fact('Art', tree.species)}${fact('Stil', tree.style)}
      ${fact('Alter (geschätzt)', age != null ? `${age} Jahre` : '')}
      ${fact('Erworben', tree.acquiredDate ? fmtDate(tree.acquiredDate) : '')}${fact('Herkunft', tree.origin)}
      ${fact('Einkaufspreis', tree.price != null ? money(tree.price) : '')}
      ${total !== (tree.price || 0) ? fact('Gesamtkosten inkl. Pflege', money(total)) : ''}
      ${fact('Standort', tree.location)}${fact('Schale / Topf', tree.pot)}${fact('Substrat', tree.soil)}
      ${fact('Zuletzt gedüngt', lf ? `${fmtDate(lf.date)}${lf.product ? ' · ' + esc(lf.product) : ''}` : 'noch nie', true)}
      ${fact('Zuletzt umgetopft', lr ? fmtDate(lr.date) : '')}
      ${(tree.status || 'active') !== 'active' ? fact('Status', statusLabel(tree.status)) : ''}
    </div>
    ${tree.designGoal ? `<div class="card"><h3>Gestaltungsziel</h3><p>${nl2br(tree.designGoal)}</p></div>` : ''}
    ${tree.notes ? `<div class="card"><h3>Notizen</h3><p>${nl2br(tree.notes)}</p></div>` : ''}

    <div class="quick">
      <button class="btn primary" data-action="event-add" data-tree="${esc(id)}" data-type="fertilize">🧪 Gedüngt</button>
      <button class="btn" data-action="event-add" data-tree="${esc(id)}">＋ Pflege</button>
      <button class="btn" data-action="photo-add" data-tree="${esc(id)}">📷 Foto</button>
    </div>

    <div class="tabs">
      ${Object.entries(tabs).map(([k, v]) => `<a href="#/tree/${esc(id)}?tab=${k}" class="${k === tab ? 'active' : ''}">${v}</a>`).join('')}
    </div>
    ${body}
  `;
}
function fact(label, value, raw = false) {
  if (value == null || value === '') return '';
  return `<div class="fact"><span>${esc(label)}</span><b>${raw ? value : esc(value)}</b></div>`;
}

function tabCare(tree, events) {
  const list = events.slice().sort((a, b) => b.date.localeCompare(a.date));
  const filterTypes = [...new Set(list.map(e => e.type))];
  return `
    <div class="tab-head">
      <button class="btn small" data-action="event-add" data-tree="${esc(tree.id)}">＋ Pflege eintragen</button>
      ${filterTypes.length > 1 ? `<select class="small-select" data-action-change="care-filter">
        <option value="">Alle</option>${filterTypes.map(t => `<option value="${esc(t)}">${esc(evType(t).label)}</option>`).join('')}
      </select>` : ''}
    </div>
    ${list.length ? `<ul class="list timeline">${list.map(e => {
      const type = evType(e.type);
      return `<li class="row" data-type="${esc(e.type)}">
        <span class="row-icon">${type.icon}</span>
        <span class="row-main"><b>${esc(type.label)}</b>${e.product ? ` · ${esc(e.product)}` : ''}
          ${e.details ? `<br><small>${nl2br(e.details)}</small>` : ''}
          ${e.cost ? `<br><small class="muted">Kosten: ${money(e.cost)}</small>` : ''}</span>
        <span class="row-side">${fmtDate(e.date)}<br>
          <button class="link-btn" data-action="event-edit" data-id="${esc(e.id)}">bearbeiten</button></span>
      </li>`;
    }).join('')}</ul>` : '<p class="muted">Noch keine Pflege eingetragen.</p>'}`;
}

function tabPhotos(tree, photos) {
  if (!photos.length) return `<div class="tab-head"><button class="btn small" data-action="photo-add" data-tree="${esc(tree.id)}">📷 Foto hinzufügen</button></div><p class="muted">Noch keine Fotos. Tipp: Immer aus demselben Winkel fotografieren, dann sieht man die Entwicklung am besten.</p>`;
  const byYear = {};
  for (const p of photos) (byYear[(p.date || '????').slice(0, 4)] ||= []).push(p);
  return `
    <div class="tab-head">
      <button class="btn small" data-action="photo-add" data-tree="${esc(tree.id)}">📷 Foto hinzufügen</button>
      ${photos.length > 1 ? `<button class="btn small ghost" data-action="photo-compare" data-tree="${esc(tree.id)}">Erstes ↔ Neuestes</button>` : ''}
    </div>
    ${Object.keys(byYear).sort().reverse().map(y => `
      <h3 class="year">${esc(y)}</h3>
      <div class="photo-grid">
        ${byYear[y].map(p => `
          <figure data-action="photo-open" data-id="${esc(p.id)}" data-tree="${esc(tree.id)}">
            <img src="${blobUrl(p.thumb || p.blob)}" alt="" loading="lazy">
            <figcaption>${fmtDate(p.date)}${p.id === tree.coverPhotoId ? ' ★' : ''}</figcaption>
          </figure>`).join('')}
      </div>`).join('')}`;
}

function tabNotes(tree, notes) {
  const list = notes.slice().sort((a, b) => b.date.localeCompare(a.date));
  return `
    <div class="tab-head"><button class="btn small" data-action="note-add" data-tree="${esc(tree.id)}">＋ Gestaltungsnotiz</button></div>
    ${list.length ? list.map(n => `
      <div class="card note">
        <div class="note-head"><b>${esc(n.title || 'Notiz')}</b><small>${fmtDate(n.date)}</small></div>
        <p>${nl2br(n.text)}</p>
        <button class="link-btn" data-action="note-edit" data-id="${esc(n.id)}">bearbeiten</button>
      </div>`).join('') : '<p class="muted">Noch keine Gestaltungsnotizen. Hier passen z. B. Ideen zur Astführung, geplante Schnitte, Frontwahl oder Ratschläge vom Workshop hinein.</p>'}`;
}

function tabTasks(tree, tasks) {
  const list = tasks.slice().sort((a, b) => a.due.localeCompare(b.due));
  return `
    <div class="tab-head"><button class="btn small" data-action="task-add" data-tree="${esc(tree.id)}">＋ Termin</button></div>
    ${list.length ? `<ul class="list">${list.map(t => taskRow(t, '', true)).join('')}</ul>`
      : '<p class="muted">Keine offenen Termine. Lege z. B. «Düngen alle 14 Tage» als wiederkehrenden Termin an.</p>'}`;
}

/* ---------- Ansicht: Baum-Formular ---------- */
async function viewTreeForm(id) {
  const tree = id ? await DB.get('trees', id) : {};
  if (id && !tree) return '<p>Baum nicht gefunden.</p>';
  setChrome({ title: id ? 'Baum bearbeiten' : 'Neuer Baum', back: true, nav: 'trees' });
  const t = tree || {};
  const f = (name, label, type = 'text', extra = '') =>
    `<label class="field"><span>${label}</span><input name="${name}" type="${type === 'money' ? 'text' : type}" ${type === 'money' ? 'inputmode="decimal"' : ''} value="${esc(t[name] ?? '')}" ${extra}></label>`;
  return `
    <form id="treeForm" class="card form" data-id="${esc(id || '')}" novalidate>
      <label class="field"><span>Name *</span><input name="name" required value="${esc(t.name || '')}" placeholder="z. B. «Der alte Wacholder»"></label>
      ${f('species', 'Baumart', 'text', 'list="speciesList" placeholder="z. B. Juniperus chinensis"')}
      <datalist id="speciesList">${['Acer palmatum (Fächerahorn)', 'Juniperus chinensis (Chinesischer Wacholder)', 'Pinus thunbergii (Schwarzkiefer)', 'Pinus sylvestris (Waldkiefer)', 'Ficus retusa', 'Ulmus parvifolia (Chinesische Ulme)', 'Carpinus betulus (Hainbuche)', 'Fagus sylvatica (Rotbuche)', 'Larix decidua (Lärche)', 'Taxus baccata (Eibe)', 'Carmona (Fukientee)', 'Serissa', 'Azalea / Rhododendron (Satsuki)', 'Malus (Zierapfel)', 'Zelkova'].map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      ${f('style', 'Stilrichtung', 'text', 'list="styleList" placeholder="z. B. Moyogi (frei aufrecht)"')}
      <datalist id="styleList">${['Chokkan (streng aufrecht)', 'Moyogi (frei aufrecht)', 'Shakan (geneigt)', 'Kengai (Kaskade)', 'Han-Kengai (Halbkaskade)', 'Bunjingi (Literatenstil)', 'Hokidachi (Besen)', 'Fukinagashi (windgepeitscht)', 'Sokan (Zwillingsstamm)', 'Yose-ue (Wald)', 'Ishitsuki (auf Fels)', 'Neagari (Wurzelstil)'].map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <div class="two">
        ${f('acquiredDate', 'Erworben am', 'date')}
        ${f('price', `Einkaufspreis (${esc(settings.currency)})`, 'money', 'placeholder="0.00"')}
      </div>
      <div class="two">
        ${f('origin', 'Herkunft / Händler')}
        ${f('ageAtPurchase', 'Alter bei Erwerb (Jahre)', 'number', 'min="0"')}
      </div>
      <div class="two">
        ${f('location', 'Standort', 'text', 'placeholder="z. B. Balkon Süd"')}
        ${f('pot', 'Schale / Topf')}
      </div>
      ${f('soil', 'Substrat', 'text', 'placeholder="z. B. Akadama/Bims/Lava 2:1:1"')}
      <label class="field"><span>Gestaltungsziel</span><textarea name="designGoal" rows="3" placeholder="Wohin soll sich der Baum entwickeln?">${esc(t.designGoal || '')}</textarea></label>
      <label class="field"><span>Allgemeine Notizen</span><textarea name="notes" rows="3">${esc(t.notes || '')}</textarea></label>
      ${id ? `<label class="field"><span>Status</span><select name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${(t.status || 'active') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` : ''}
      <div class="form-actions">
        ${id ? `<button type="button" class="btn danger ghost" data-action="tree-delete" data-id="${esc(id)}">Löschen</button>` : '<span></span>'}
        <button type="submit" class="btn primary">Speichern</button>
      </div>
    </form>`;
}

async function saveTreeForm(e) {
  e.preventDefault();
  const form = e.target;
  const id = form.dataset.id;
  const fd = Object.fromEntries(new FormData(form));
  if (!fd.name.trim()) { toast('Bitte einen Namen eingeben.'); form.elements.name.focus(); return; }
  const tree = id ? await DB.get('trees', id) : { createdAt: new Date().toISOString(), status: 'active' };
  Object.assign(tree, {
    name: fd.name.trim(), species: fd.species.trim(), style: fd.style.trim(), acquiredDate: fd.acquiredDate,
    price: num(fd.price), origin: fd.origin.trim(), ageAtPurchase: num(fd.ageAtPurchase), location: fd.location.trim(),
    pot: fd.pot.trim(), soil: fd.soil.trim(), designGoal: fd.designGoal.trim(), notes: fd.notes.trim()
  });
  if (fd.status) tree.status = fd.status;
  await DB.put('trees', tree);
  askPersistence();
  toast('Gespeichert');
  location.hash = `#/tree/${esc(tree.id)}`;
}

/* ---------- Ansicht: Termine ---------- */
async function viewTasks() {
  setChrome({ title: 'Pflegetermine', nav: 'tasks', action: `<button class="btn small primary" data-action="task-add">+ Termin</button>` });
  const { trees, tasks } = await loadAll();
  const name = id => (trees.find(t => t.id === id) || {}).name || '–';
  const list = tasks.slice().sort((a, b) => a.due.localeCompare(b.due));
  if (!list.length) return `<div class="empty"><div class="empty-icon">📅</div><p>Keine offenen Termine.</p>${trees.length ? '<button class="btn primary" data-action="task-add">Termin anlegen</button>' : '<a class="btn primary" href="#/tree/new">Zuerst einen Baum anlegen</a>'}</div>`;
  const groups = { overdue: [], week: [], later: [] };
  const wk = addDays(todayISO(), 7);
  for (const t of list) (t.due < todayISO() ? groups.overdue : t.due <= wk ? groups.week : groups.later).push(t);
  const sec = (title, arr) => arr.length ? `<h2 class="section">${title}</h2><ul class="list">${arr.map(t => taskRow(t, name(t.treeId), true)).join('')}</ul>` : '';
  return sec('Überfällig', groups.overdue) + sec('Diese Woche', groups.week) + sec('Später', groups.later) +
    `<p class="muted small">Tipp: Wiederkehrende Termine (z. B. alle 14 Tage düngen) setzen sich nach «Erledigt» automatisch neu an.</p>`;
}

/* ---------- Ansicht: Daten / Einstellungen ---------- */
async function viewSettings() {
  setChrome({ title: 'Daten & Einstellungen', nav: 'settings' });
  const lastBackup = await DB.getMeta('lastBackup', null);
  let storage = '';
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      storage = `Belegt: ${(est.usage / 1048576).toFixed(1)} MB von ca. ${(est.quota / 1048576 / 1024).toFixed(1)} GB verfügbar.<br>
        Dauerhafter Speicher: ${persisted ? '✅ ja (Browser löscht nicht automatisch)' : '⚠️ nein – der Browser darf die Daten bei Platzmangel löschen'}`;
    }
  } catch { /* egal */ }
  const photoCount = (await DB.all('photos')).length;
  const shareOk = !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.json', { type: 'application/json' })] }));
  return `
    <div class="card">
      <h3>📄 PDF der Sammlung</h3>
      <p>Erstellt eine druckfertige Übersicht aller Bäume (Foto, Art, Preise, letzte Pflege, offene Termine, Gestaltungsziel). Im Druckdialog «Als PDF sichern» wählen.</p>
      <label class="check"><input type="checkbox" id="pdfInactive"> Auch verkaufte/abgegebene/eingegangene Bäume</label>
      <label class="check"><input type="checkbox" id="pdfPrices" checked> Preise anzeigen</label>
      <button class="btn primary" data-action="pdf-export">PDF erstellen</button>
    </div>

    <div class="card">
      <h3>💾 Backup &amp; Handywechsel</h3>
      <p>Alle Daten inkl. ${photoCount} Fotos als eine Datei sichern. Auf dem neuen Handy die App öffnen und hier «Backup importieren» wählen.</p>
      <p class="small ${lastBackup ? 'muted' : 'overdue'}">Letztes Backup: ${lastBackup ? fmtDate(lastBackup) : 'noch nie'}</p>
      <div class="btn-row">
        <button class="btn primary" data-action="backup-export">Backup herunterladen</button>
        ${shareOk ? '<button class="btn" data-action="backup-share">Backup teilen / in Cloud sichern</button>' : ''}
      </div>
      <hr>
      <label class="btn file-btn">Backup importieren …<input type="file" id="importFile" accept=".json,application/json" hidden></label>
    </div>

    <div class="card">
      <h3>⚙️ Einstellungen</h3>
      <form id="settingsForm">
        <div class="two">
          <label class="field"><span>Währung</span><select name="currency">${['CHF', 'EUR', 'USD', 'GBP'].map(c => `<option ${settings.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label class="field"><span>Name (für PDF-Titel)</span><input name="owner" value="${esc(settings.owner)}" placeholder="z. B. Anna"></label>
        </div>
        <button type="button" class="btn" data-action="settings-save">Einstellungen speichern</button>
      </form>
    </div>

    <div class="card">
      <h3>📱 Speicher &amp; Installation</h3>
      <p class="small">${storage || 'Speicherinformationen nicht verfügbar.'}</p>
      <p class="small">Als App installieren: <b>iPhone</b> Safari → Teilen → «Zum Home-Bildschirm». <b>Android</b> Chrome → Menü ⋮ → «App installieren».</p>
      <button class="btn ghost small" data-action="persist">Dauerhaften Speicher anfordern</button>
    </div>

    <div class="card danger-zone">
      <h3>Alle Daten löschen</h3>
      <p class="small">Löscht alle Bäume, Fotos und Termine auf diesem Gerät. Vorher ein Backup machen!</p>
      <button class="btn danger" data-action="wipe">Alles löschen</button>
    </div>
    <p class="muted small center">Bonsai-Sammlung v1.4 · Daten bleiben auf diesem Gerät</p>`;
}

/* ---------- Aktionen: Pflege-Einträge ---------- */
function eventFields(ev = {}) {
  return [
    { name: 'type', label: 'Art der Pflege', type: 'select', options: Object.fromEntries(Object.entries(EVENT_TYPES).map(([k, v]) => [k, `${v.icon} ${v.label}`])), value: ev.type || 'fertilize' },
    { name: 'date', label: 'Datum', type: 'date', value: ev.date || todayISO(), required: true },
    { name: 'product', label: 'Mittel / Dünger / Material', value: ev.product || '', placeholder: 'z. B. Biogold, Hanagokoro, Kupferdraht 2 mm' },
    { name: 'details', label: 'Details', type: 'textarea', rows: 3, value: ev.details || '', placeholder: 'Menge, was genau gemacht wurde …' },
    { name: 'cost', label: `Kosten (${settings.currency}, optional)`, type: 'money', value: ev.cost ?? '' }
  ];
}
async function addEvent(treeId, type, fromTask) {
  const { promise } = formDialog({
    title: fromTask ? 'Erledigt – eintragen' : 'Pflege eintragen',
    fields: eventFields({ type: type || (fromTask && fromTask.type) || 'fertilize', details: fromTask ? (fromTask.notes || '') : '', product: fromTask ? (fromTask.product || '') : '' })
  });
  const v = await promise;
  if (!v) return false;
  await DB.put('events', { treeId, ...v, createdAt: new Date().toISOString() });
  askPersistence();
  return true;
}
async function editEvent(id) {
  const ev = await DB.get('events', id);
  const { promise } = formDialog({ title: 'Pflege bearbeiten', fields: eventFields(ev), extraHtml: `<button type="button" class="link-btn danger-text" data-action="event-delete" data-id="${esc(id)}">Eintrag löschen</button>` });
  const v = await promise;
  if (v === 'deleted') { toast('Gelöscht'); return render(); }
  if (!v) return;
  await DB.put('events', Object.assign(ev, v));
  render();
}

/* ---------- Aktionen: Termine ---------- */
async function taskDialog(task = {}, fixedTreeId) {
  const trees = (await DB.all('trees')).filter(t => (t.status || 'active') === 'active').sort((a, b) => a.name.localeCompare(b.name, 'de'));
  if (!trees.length) { toast('Zuerst einen Baum anlegen.'); return null; }
  const fields = [];
  if (!fixedTreeId) fields.push({ name: 'treeId', label: 'Baum', type: 'select', options: Object.fromEntries(trees.map(t => [t.id, t.name])), value: task.treeId });
  fields.push(
    { name: 'type', label: 'Art', type: 'select', options: Object.fromEntries(Object.entries(EVENT_TYPES).map(([k, v]) => [k, `${v.icon} ${v.label}`])), value: task.type || 'fertilize' },
    { name: 'title', label: 'Bezeichnung (optional)', value: task.title || '', placeholder: 'z. B. Frühjahrsdüngung' },
    { name: 'due', label: 'Fällig am', type: 'date', value: task.due || todayISO(), required: true },
    { name: 'repeatDays', label: 'Wiederholen', type: 'select', value: String(task.repeatDays || 0), options: REPEAT_OPTIONS },
    { name: 'product', label: 'Mittel / Dünger (optional)', value: task.product || '' },
    { name: 'notes', label: 'Notiz', type: 'textarea', rows: 2, value: task.notes || '' }
  );
  const extra = task.id ? `<button type="button" class="link-btn danger-text" data-action="task-delete" data-id="${esc(task.id)}">Termin löschen</button>` : '';
  const { promise } = formDialog({ title: task.id ? 'Termin bearbeiten' : 'Neuer Pflegetermin', fields, extraHtml: extra });
  const v = await promise;
  if (!v || v === 'deleted') return v;
  v.repeatDays = Number(v.repeatDays) || 0;
  if (fixedTreeId) v.treeId = fixedTreeId;
  return DB.put('tasks', Object.assign(task, v));
}
async function completeTask(id) {
  const task = await DB.get('tasks', id);
  if (!task) return;
  const ok = await addEvent(task.treeId, task.type, task);
  if (!ok) return;
  if (task.repeatDays) {
    task.due = nextDue(todayISO(), task.repeatDays);
    await DB.put('tasks', task);
    toast(`Eingetragen. Nächster Termin: ${fmtDate(task.due)}`);
  } else {
    await DB.del('tasks', id);
    toast('Eingetragen und Termin abgeschlossen');
  }
  render();
}

/* ---------- Aktionen: Gestaltungsnotizen ---------- */
async function noteDialog(note) {
  const { promise } = formDialog({
    title: note.id ? 'Notiz bearbeiten' : 'Gestaltungsnotiz',
    fields: [
      { name: 'date', label: 'Datum', type: 'date', value: note.date || todayISO(), required: true },
      { name: 'title', label: 'Titel', value: note.title || '', placeholder: 'z. B. Neue Front gewählt' },
      { name: 'text', label: 'Notiz', type: 'textarea', rows: 6, value: note.text || '', required: true }
    ],
    extraHtml: note.id ? `<button type="button" class="link-btn danger-text" data-action="note-delete" data-id="${esc(note.id)}">Notiz löschen</button>` : ''
  });
  const v = await promise;
  if (v === 'deleted') { toast('Gelöscht'); return render(); }
  if (!v) return;
  await DB.put('notes', Object.assign(note, v));
  render();
}

/* ---------- Aktionen: Fotos ---------- */
function pickFiles(mode = 'gallery') {
  return new Promise(resolve => {
    // Das Feld muss im Dokument hängen: losgelöste Felder können auf Handys
    // verworfen werden, bevor die Auswahl zurückkommt (dann passiert einfach nichts).
    const old = $('#photoInput');
    if (old) old.remove();
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.id = 'photoInput';
    // capture öffnet auf Android/iPhone direkt die Kamera statt der Galerie
    if (mode === 'camera') inp.setAttribute('capture', 'environment'); else inp.multiple = true;
    inp.style.cssText = 'position:fixed;left:-9999px;opacity:0';
    document.body.appendChild(inp);
    inp.addEventListener('change', () => { const f = [...inp.files]; inp.remove(); resolve(f); }, { once: true });
    inp.click();
  });
}
function choosePhotoSource(treeId) {
  openModal(`
    <h2>Foto hinzufügen</h2>
    <div class="modal-actions column">
      <button class="btn primary" data-action="photo-pick" data-mode="camera" data-tree="${esc(treeId)}">📷 Foto aufnehmen (Kamera)</button>
      <button class="btn" data-action="photo-pick" data-mode="gallery" data-tree="${esc(treeId)}">🖼️ Aus Galerie wählen</button>
      <button class="btn ghost" data-action="modal-cancel">Abbrechen</button>
    </div>`);
}
async function addPhotos(treeId, mode) {
  const files = await pickFiles(mode);
  if (!files.length) return;
  const guess = todayISO(new Date(files[0].lastModified || Date.now()));
  // Zuerst sofort speichern (mit vermutetem Datum), damit nichts verloren geht,
  // wenn der Dialog weggetippt oder die App unterbrochen wird.
  const saved = [], failed = [];
  for (let i = 0; i < files.length; i++) {
    showBusy(files.length > 1 ? `Foto ${i + 1} von ${files.length} wird gespeichert …` : 'Foto wird gespeichert …');
    try {
      const { blob, thumb } = await processPhoto(files[i]);
      const rec = await DB.put('photos', { treeId, date: guess, caption: '', blob, thumb, createdAt: new Date().toISOString() });
      const check = await DB.get('photos', rec.id);
      if (!check || !check.blob) throw new Error('Speichern konnte nicht bestätigt werden');
      saved.push(rec);
    } catch (err) {
      console.error(err);
      failed.push(`${files[i].name || 'Foto ' + (i + 1)}: ${storageErrorText(err)}`);
    }
  }
  hideBusy();
  askPersistence();
  if (failed.length) {
    await openModal(`<h2>${saved.length ? 'Nicht alle Fotos gespeichert' : 'Foto nicht gespeichert'}</h2>
      <p>${saved.length} gespeichert, ${failed.length} fehlgeschlagen:</p>
      <ul class="small">${failed.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
      <div class="modal-actions"><button class="btn primary" data-action="modal-cancel">OK</button></div>`);
  }
  if (!saved.length) return;
  const { promise } = formDialog({
    title: saved.length > 1 ? `${saved.length} Fotos gespeichert` : 'Foto gespeichert',
    submit: 'Übernehmen',
    fields: [
      { name: 'date', label: 'Aufnahmedatum', type: 'date', value: guess, required: true },
      { name: 'caption', label: 'Beschreibung (optional)', placeholder: 'z. B. nach dem Frühjahrsschnitt' }
    ],
    extraHtml: `<p class="small muted">✅ Bereits gespeichert. Hier kannst du Datum und Beschreibung noch anpassen${saved.length > 1 ? ' (gilt für alle)' : ''}.</p>`
  });
  const v = await promise;
  if (v && (v.date !== guess || v.caption)) {
    for (const rec of saved) { rec.date = v.date; rec.caption = v.caption; await DB.put('photos', rec); }
  }
  toast(`${saved.length} Foto${saved.length === 1 ? '' : 's'} gespeichert`);
  if (location.hash.includes('tab=photos')) render(); else location.hash = `#/tree/${treeId}?tab=photos`;
}
async function openPhoto(id, treeId) {
  const photos = await photosMeta(treeId);
  let idx = photos.findIndex(p => p.id === id);
  const tree = await DB.get('trees', treeId);
  const urls = [];
  const show = () => {
    const p = photos[idx];
    const u = URL.createObjectURL(p.blob); urls.push(u);
    $('#modalBody').innerHTML = `
      <div class="lightbox">
        <img src="${u}" alt="">
        <div class="lb-info"><b>${fmtDate(p.date)}</b>${p.caption ? ` – ${esc(p.caption)}` : ''}<small class="muted"> (${idx + 1}/${photos.length})</small></div>
        <div class="modal-actions wrap">
          <button class="btn small" data-lb="prev" ${idx >= photos.length - 1 ? 'disabled' : ''}>‹ älter</button>
          <button class="btn small" data-lb="next" ${idx <= 0 ? 'disabled' : ''}>neuer ›</button>
          <button class="btn small ghost" data-lb="edit">Bearbeiten</button>
          <button class="btn small ghost" data-lb="cover">${tree.coverPhotoId === p.id ? '★ Titelbild' : '☆ Als Titelbild'}</button>
          <button class="btn small danger ghost" data-lb="delete">Löschen</button>
          <button class="btn small primary" data-action="modal-cancel">Schliessen</button>
        </div>
      </div>`;
  };
  const p = openModal('');
  show();
  const handler = async e => {
    const b = e.target.closest('[data-lb]');
    if (!b) return;
    const act = b.dataset.lb, ph = photos[idx];
    if (act === 'prev' && idx < photos.length - 1) { idx++; show(); }
    else if (act === 'next' && idx > 0) { idx--; show(); }
    else if (act === 'cover') { tree.coverPhotoId = ph.id; await DB.put('trees', tree); show(); toast('Titelbild gesetzt'); }
    else if (act === 'edit') {
      $('#modalBody').innerHTML = `<h2>Foto bearbeiten</h2>
        <label class="field"><span>Aufnahmedatum</span><input type="date" id="lbDate" value="${esc(ph.date)}"></label>
        <label class="field"><span>Beschreibung</span><input id="lbCap" value="${esc(ph.caption || '')}"></label>
        <div class="modal-actions"><button class="btn ghost" data-lb="back">Zurück</button><button class="btn primary" data-lb="saveedit">Speichern</button></div>`;
    }
    else if (act === 'back') show();
    else if (act === 'saveedit') {
      ph.date = $('#lbDate').value || ph.date; ph.caption = $('#lbCap').value.trim();
      await DB.put('photos', ph); show(); toast('Gespeichert');
    }
    else if (act === 'delete') {
      $('#modalBody').innerHTML = `<p class="confirm-text">Dieses Foto wirklich löschen?</p>
        <div class="modal-actions"><button class="btn ghost" data-lb="back">Abbrechen</button><button class="btn danger" data-lb="dodelete">Löschen</button></div>`;
    }
    else if (act === 'dodelete') {
      await DB.del('photos', ph.id);
      if (tree.coverPhotoId === ph.id) { delete tree.coverPhotoId; await DB.put('trees', tree); }
      photos.splice(idx, 1);
      toast('Foto gelöscht');
      if (!photos.length) return closeModal();
      idx = Math.min(idx, photos.length - 1); show();
    }
  };
  $('#modal').addEventListener('click', handler);
  await p;
  $('#modal').removeEventListener('click', handler);
  urls.forEach(u => URL.revokeObjectURL(u));
  render();
}
async function comparePhotos(treeId) {
  const photos = await photosMeta(treeId);
  const newest = photos[0], oldest = photos[photos.length - 1];
  const u1 = URL.createObjectURL(oldest.blob), u2 = URL.createObjectURL(newest.blob);
  const years = (daysBetween(oldest.date, newest.date) / 365.25).toFixed(1);
  await openModal(`
    <h2>Entwicklung über ${years} Jahre</h2>
    <div class="compare">
      <figure><img src="${u1}" alt=""><figcaption>${fmtDate(oldest.date)}</figcaption></figure>
      <figure><img src="${u2}" alt=""><figcaption>${fmtDate(newest.date)}</figcaption></figure>
    </div>
    <div class="modal-actions"><button class="btn primary" data-action="modal-cancel">Schliessen</button></div>`);
  URL.revokeObjectURL(u1); URL.revokeObjectURL(u2);
}

/* ---------- PDF-Export (über den Druckdialog des Browsers) ---------- */
async function exportPdf() {
  const withInactive = $('#pdfInactive')?.checked;
  const withPrices = $('#pdfPrices')?.checked ?? true;
  const { trees, events, tasks, notes } = await loadAll();
  const list = trees.filter(t => withInactive || (t.status || 'active') === 'active').sort((a, b) => a.name.localeCompare(b.name, 'de'));
  if (!list.length) { toast('Keine Bäume vorhanden.'); return; }
  toast('PDF wird vorbereitet …');
  const printUrls = [];
  const total = list.reduce((s, t) => s + treeCosts(t, events), 0);
  const cards = await Promise.all(list.map(async t => {
    const thumb = await coverThumb(t);
    let img = '';
    if (thumb) { const u = URL.createObjectURL(thumb); printUrls.push(u); img = `<img src="${u}" alt="">`; }
    const lf = lastEvent(events, t.id, 'fertilize');
    const lr = lastEvent(events, t.id, 'repot');
    const open = tasks.filter(k => k.treeId === t.id).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4);
    const note = notes.filter(n => n.treeId === t.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    const age = currentAge(t);
    const row = (l, v) => v ? `<tr><th>${esc(l)}</th><td>${esc(v)}</td></tr>` : '';
    return `
      <article class="p-tree">
        <div class="p-photo">${img || '<div class="p-nophoto">kein Foto</div>'}</div>
        <div class="p-data">
          <h2>${esc(t.name)}</h2>
          <table>
            ${row('Art', t.species)}${row('Stil', t.style)}${row('Alter (geschätzt)', age != null ? age + ' Jahre' : '')}
            ${row('Erworben', t.acquiredDate ? fmtDate(t.acquiredDate) : '')}${row('Herkunft', t.origin)}
            ${withPrices ? row('Einkaufspreis', t.price != null ? money(t.price) : '') : ''}
            ${withPrices && treeCosts(t, events) !== (t.price || 0) ? row('Gesamtkosten', money(treeCosts(t, events))) : ''}
            ${row('Standort', t.location)}${row('Schale', t.pot)}${row('Substrat', t.soil)}
            ${row('Zuletzt gedüngt', lf ? fmtDate(lf.date) + (lf.product ? ' (' + lf.product + ')' : '') : 'noch nie')}
            ${row('Zuletzt umgetopft', lr ? fmtDate(lr.date) : '')}
            ${(t.status || 'active') !== 'active' ? row('Status', statusLabel(t.status)) : ''}
          </table>
          ${t.designGoal ? `<p><b>Gestaltungsziel:</b> ${esc(t.designGoal)}</p>` : ''}
          ${note ? `<p><b>Letzte Notiz (${fmtDate(note.date)}):</b> ${esc(note.text.length > 300 ? note.text.slice(0, 300) + '…' : note.text)}</p>` : ''}
          ${open.length ? `<p><b>Offene Termine:</b> ${open.map(k => `${fmtDate(k.due)} ${esc(k.title || evType(k.type).label)}`).join(' · ')}</p>` : ''}
        </div>
      </article>`;
  }));
  const pa = $('#printArea');
  pa.innerHTML = `
    <header class="p-head">
      <h1>Bonsai-Sammlung${settings.owner ? ' von ' + esc(settings.owner) : ''}</h1>
      <p>Stand ${fmtDate(todayISO())} · ${list.length} Bäume${withPrices ? ' · Gesamtwert (Einkauf + Pflegekosten): ' + money(total) : ''}</p>
    </header>
    <table class="p-summary">
      <thead><tr><th>Name</th><th>Art</th><th>Stil</th><th>Erworben</th>${withPrices ? '<th>Preis</th>' : ''}</tr></thead>
      <tbody>${list.map(t => `<tr><td>${esc(t.name)}</td><td>${esc(t.species || '')}</td><td>${esc(t.style || '')}</td><td>${t.acquiredDate ? fmtDate(t.acquiredDate) : ''}</td>${withPrices ? `<td class="r">${t.price != null ? money(t.price) : ''}</td>` : ''}</tr>`).join('')}</tbody>
    </table>
    ${cards.join('')}`;
  await Promise.all([...pa.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  const cleanup = () => { pa.innerHTML = ''; printUrls.forEach(u => URL.revokeObjectURL(u)); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  document.title = `Bonsai-Sammlung ${todayISO()}`;
  window.print();
}

/* ---------- Backup: Export ---------- */
function blobToDataURL(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
}
async function buildBackup() {
  const { trees, events, tasks, notes } = await loadAll();
  const photos = await DB.all('photos');
  const head = { app: 'bonsai-verwaltung', format: 1, exportedAt: new Date().toISOString(), settings, trees, events, tasks, notes };
  // Als Blob aus Einzelteilen bauen, damit nicht ein riesiger String im Speicher liegt
  const parts = [JSON.stringify(head).slice(0, -1), ',"photos":['];
  for (let i = 0; i < photos.length; i++) {
    const { blob, thumb, ...meta } = photos[i];
    meta.data = await blobToDataURL(blob);
    meta.thumbData = thumb ? await blobToDataURL(thumb) : null;
    parts.push((i ? ',' : '') + JSON.stringify(meta));
  }
  parts.push(']}');
  const file = new File(parts, `bonsai-backup-${todayISO()}.json`, { type: 'application/json' });
  return file;
}
async function exportBackup(share) {
  toast('Backup wird erstellt …', 10000);
  const file = await buildBackup();
  if (share) {
    try {
      await navigator.share({ files: [file], title: 'Bonsai-Backup' });
    } catch (err) {
      if (err.name === 'AbortError') { toast('Abgebrochen'); return; }
      throw err;
    }
  } else {
    const u = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = u; a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  await DB.setMeta('lastBackup', new Date().toISOString());
  toast(`Backup erstellt (${(file.size / 1048576).toFixed(1)} MB)`);
  if (location.hash.startsWith('#/settings')) render();
}

/* ---------- Backup: Import ---------- */
/* Eine Backup-Datei kann von irgendwoher stammen (Mail, Chat, Cloud). Darum wird jeder
   Eintrag streng geprüft: nur bekannte Felder mit dem richtigen Typ werden übernommen,
   alles andere wird verworfen. Fotos müssen echte Bilddaten (JPEG/PNG/WebP/GIF) sein. */
const CURRENCIES = ['CHF', 'EUR', 'USD', 'GBP'];
const MAX_TEXT = 20000;
const MAX_PHOTO_CHARS = 30 * 1024 * 1024; /* ca. 22 MB pro Foto, Fotos der App sind meist < 1 MB */
const RE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const RE_DAY = /^\d{4}-\d{2}-\d{2}$/;
const RE_STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})?$/;
const RE_IMAGE = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]*={0,2})$/;

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const cleanId = v => (typeof v === 'string' && RE_ID.test(v) ? v : null);
const cleanDay = v => (typeof v === 'string' && RE_DAY.test(v) ? v : null);
const cleanStamp = v => (typeof v === 'string' && RE_STAMP.test(v) ? v : undefined);
const cleanText = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const cleanNum = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function sanitizeSettings(v) {
  const out = { currency: 'CHF', owner: '' };
  if (isObj(v)) {
    if (CURRENCIES.includes(v.currency)) out.currency = v.currency;
    out.owner = cleanText(v.owner, 100);
  }
  return out;
}
function withStamps(src, out) {
  const c = cleanStamp(src.createdAt), u = cleanStamp(src.updatedAt);
  if (c) out.createdAt = c;
  if (u) out.updatedAt = u;
  return out;
}
function sanitizeTree(t) {
  const id = cleanId(t.id), name = cleanText(t.name, 200).trim();
  if (!id || !name) return null;
  const out = {
    id, name, status: Object.hasOwn(STATUS, t.status) ? t.status : 'active',
    acquiredDate: cleanDay(t.acquiredDate) || '', price: cleanNum(t.price), ageAtPurchase: cleanNum(t.ageAtPurchase),
    designGoal: cleanText(t.designGoal, MAX_TEXT), notes: cleanText(t.notes, MAX_TEXT)
  };
  for (const k of ['species', 'style', 'origin', 'location', 'pot', 'soil']) out[k] = cleanText(t[k]);
  const cover = cleanId(t.coverPhotoId);
  if (cover) out.coverPhotoId = cover;
  return withStamps(t, out);
}
function sanitizeEvent(e) {
  const id = cleanId(e.id), treeId = cleanId(e.treeId), date = cleanDay(e.date);
  if (!id || !treeId || !date) return null;
  return withStamps(e, {
    id, treeId, date, type: Object.hasOwn(EVENT_TYPES, e.type) ? e.type : 'other',
    product: cleanText(e.product), details: cleanText(e.details, MAX_TEXT), cost: cleanNum(e.cost)
  });
}
function sanitizeTask(t) {
  const id = cleanId(t.id), treeId = cleanId(t.treeId), due = cleanDay(t.due);
  if (!id || !treeId || !due) return null;
  const rep = cleanNum(t.repeatDays);
  return withStamps(t, {
    id, treeId, due, type: Object.hasOwn(EVENT_TYPES, t.type) ? t.type : 'other', title: cleanText(t.title),
    repeatDays: rep && Number.isInteger(rep) && rep > 0 && rep <= 3650 ? rep : 0,
    product: cleanText(t.product), notes: cleanText(t.notes, MAX_TEXT)
  });
}
function sanitizeNote(n) {
  const id = cleanId(n.id), treeId = cleanId(n.treeId), date = cleanDay(n.date);
  if (!id || !treeId || !date) return null;
  return withStamps(n, { id, treeId, date, title: cleanText(n.title), text: cleanText(n.text, MAX_TEXT) });
}
/* Bilddaten selbst dekodieren (statt fetch), damit keine fremden Adressen aufgerufen werden können */
function dataUrlToBlob(s) {
  if (typeof s !== 'string' || s.length > MAX_PHOTO_CHARS) return null;
  const m = RE_IMAGE.exec(s);
  if (!m || !m[2]) return null;
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  } catch { return null; }
}
function sanitizePhoto(p) {
  const id = cleanId(p.id), treeId = cleanId(p.treeId), date = cleanDay(p.date);
  if (!id || !treeId || !date) return null;
  const blob = dataUrlToBlob(p.data);
  if (!blob) return null;
  const thumb = p.thumbData == null ? null : dataUrlToBlob(p.thumbData);
  return withStamps(p, { id, treeId, date, caption: cleanText(p.caption, 500), blob, thumb: thumb || null });
}
/* Liefert { trees, events, tasks, notes, photoList, settings, exportedAt, skipped } */
function sanitizeBackup(data) {
  let skipped = 0;
  const list = (arr, fn) => (Array.isArray(arr) ? arr : []).map(x => (isObj(x) ? fn(x) : null)).filter(x => x || (skipped++, false));
  return {
    trees: list(data.trees, sanitizeTree),
    events: list(data.events, sanitizeEvent),
    tasks: list(data.tasks, sanitizeTask),
    notes: list(data.notes, sanitizeNote),
    photoList: Array.isArray(data.photos) ? data.photos : [],
    settings: isObj(data.settings) ? sanitizeSettings(data.settings) : null,
    exportedAt: cleanStamp(data.exportedAt) || null,
    get skipped() { return skipped; },
    addSkipped() { skipped++; }
  };
}

async function importBackup(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast('Die Datei ist kein gültiges Backup (JSON).'); return;
  }
  if (!isObj(data) || data.app !== 'bonsai-verwaltung' || !Array.isArray(data.trees)) { toast('Diese Datei ist kein Bonsai-Backup.'); return; }
  if (data.format !== undefined && !(typeof data.format === 'number' && data.format <= 1)) { toast('Backup stammt aus einer neueren App-Version. Bitte App aktualisieren.'); return; }
  const clean = sanitizeBackup(data);
  data = null;
  if (!clean.trees.length) { toast('Im Backup wurden keine gültigen Bäume gefunden.', 5000); return; }
  const existing = (await DB.all('trees')).length;
  const summary = `Backup vom ${fmtDate(clean.exportedAt)}: ${clean.trees.length} Bäume, ${clean.photoList.length} Fotos, ${clean.events.length} Pflege-Einträge.`;
  let mode = 'replace';
  if (existing) {
    mode = await openModal(`
      <h2>Backup importieren</h2>
      <p>${esc(summary)}</p>
      <p>Auf diesem Gerät sind bereits ${existing} Bäume gespeichert.</p>
      <div class="modal-actions column">
        <button class="btn primary" data-action="modal-value" data-value="merge">Zusammenführen (gleiche Einträge werden überschrieben)</button>
        <button class="btn danger" data-action="modal-value" data-value="replace">Alles ersetzen (bisherige Daten löschen)</button>
        <button class="btn ghost" data-action="modal-cancel">Abbrechen</button>
      </div>`);
    if (mode !== 'merge' && mode !== 'replace') return;
  } else if (!(await confirmDialog(summary + ' Jetzt importieren?', 'Importieren'))) return;

  toast('Import läuft …', 30000);
  const photos = [];
  for (const p of clean.photoList) {
    const ok = isObj(p) ? sanitizePhoto(p) : null;
    if (ok) photos.push(ok); else clean.addSkipped();
  }
  if (mode === 'replace') await DB.clearAll();
  await DB.bulkPut('trees', clean.trees);
  await DB.bulkPut('events', clean.events);
  await DB.bulkPut('tasks', clean.tasks);
  await DB.bulkPut('notes', clean.notes);
  await DB.bulkPut('photos', photos);
  if (clean.settings) { settings = clean.settings; await DB.setMeta('settings', settings); }
  if (clean.exportedAt) await DB.setMeta('lastBackup', clean.exportedAt);
  askPersistence();
  const skipped = clean.skipped;
  toast(`Import fertig: ${clean.trees.length} Bäume, ${photos.length} Fotos${skipped ? ` · ${skipped} ungültige Einträge übersprungen` : ''}`, skipped ? 8000 : 2600);
  location.hash = '#/trees';
  render();
}

/* ---------- Ereignis-Verteilung ---------- */
const actions = {
  'modal-cancel': () => closeModal(null),
  'modal-ok': () => closeModal(true),
  'modal-value': el => closeModal(el.dataset.value),
  'event-add': async el => { if (await addEvent(el.dataset.tree, el.dataset.type)) { toast('Eingetragen'); render(); } },
  'event-edit': el => editEvent(el.dataset.id),
  'event-delete': async el => { await DB.del('events', el.dataset.id); closeModal('deleted'); },
  'task-add': async el => { const r = await taskDialog({}, el.dataset.tree); if (r) { toast('Termin gespeichert'); render(); } },
  'task-edit': async el => { const r = await taskDialog(await DB.get('tasks', el.dataset.id), null); if (r) { toast(r === 'deleted' ? 'Termin gelöscht' : 'Gespeichert'); render(); } },
  'task-delete': async el => { await DB.del('tasks', el.dataset.id); closeModal('deleted'); },
  'task-done': el => completeTask(el.dataset.id),
  'note-add': el => noteDialog({ treeId: el.dataset.tree }),
  'note-edit': async el => noteDialog(await DB.get('notes', el.dataset.id)),
  'note-delete': async el => { await DB.del('notes', el.dataset.id); closeModal('deleted'); },
  'photo-add': el => choosePhotoSource(el.dataset.tree),
  /* Synchron aus dem Klick heraus, sonst blockiert der Browser die Dateiauswahl */
  'photo-pick': el => { const { tree, mode } = el.dataset; closeModal(null); return addPhotos(tree, mode); },
  'photo-open': el => openPhoto(el.dataset.id, el.dataset.tree),
  'photo-compare': el => comparePhotos(el.dataset.tree),
  'tree-delete': async el => {
    if (!(await confirmDialog('Diesen Baum mit allen Fotos, Pflege-Einträgen, Notizen und Terminen endgültig löschen? Tipp: Status «Verkauft» oder «Eingegangen» behält die Historie.', 'Endgültig löschen', true))) return;
    await DB.deleteTree(el.dataset.id); toast('Baum gelöscht'); location.hash = '#/trees';
  },
  'pdf-export': () => exportPdf(),
  'backup-export': () => exportBackup(false),
  'backup-share': () => exportBackup(true),
  'settings-save': async () => {
    const f = $('#settingsForm');
    settings = sanitizeSettings({ currency: f.elements.currency.value, owner: f.elements.owner.value.trim() });
    await DB.setMeta('settings', settings); toast('Einstellungen gespeichert');
  },
  'persist': async () => {
    const ok = navigator.storage?.persist ? await navigator.storage.persist() : false;
    toast(ok ? 'Dauerhafter Speicher aktiv' : 'Der Browser hat abgelehnt. Tipp: App zum Home-Bildschirm hinzufügen und regelmässig Backups machen.', 5000);
    render();
  },
  'wipe': async () => {
    if (!(await confirmDialog('Wirklich ALLE Daten auf diesem Gerät löschen? Das kann nicht rückgängig gemacht werden.', 'Alles löschen', true))) return;
    await DB.clearAll(); toast('Alle Daten gelöscht'); location.hash = '#/';
  }
};

document.addEventListener('click', e => {
  const a = e.target.closest('[data-action]');
  if (a) {
    e.preventDefault();
    Promise.resolve(actions[a.dataset.action]?.(a)).catch(err => { console.error(err); toast('Fehler: ' + err.message, 5000); });
    return;
  }
  const link = e.target.closest('[data-href]');
  if (link && !e.target.closest('button, a')) location.hash = link.dataset.href;
});
document.addEventListener('change', e => {
  if (e.target.id === 'importFile' && e.target.files[0]) {
    importBackup(e.target.files[0]).catch(err => { console.error(err); toast('Import fehlgeschlagen: ' + err.message, 6000); });
    e.target.value = '';
  }
  if (e.target.dataset.actionChange === 'care-filter') {
    const v = e.target.value;
    document.querySelectorAll('.timeline .row').forEach(r => { r.hidden = v && r.dataset.type !== v; });
  }
});
/* Enter im Einstellungsformular soll nicht die Seite neu laden */
document.addEventListener('submit', e => { if (e.target.id === 'settingsForm') e.preventDefault(); });
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && !$('#modalForm')) closeModal(null); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(null); });
$('#backBtn').addEventListener('click', () => { if (history.length > 1) history.back(); else location.hash = '#/trees'; });
window.addEventListener('hashchange', render);

/* ---------- Start ---------- */
(async function init() {
  /* Schutz vor Clickjacking: Die App darf nicht unsichtbar in fremde Seiten eingebettet werden */
  if (window.top !== window.self) {
    $('#view').textContent = 'Diese App bitte direkt öffnen: https://gerhard1977be.github.io/bonsai-app/';
    return;
  }
  settings = sanitizeSettings(await DB.getMeta('settings', {}));
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service Worker nicht registriert:', err));
  }
})();
