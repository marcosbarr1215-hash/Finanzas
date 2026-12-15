import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const CONFIG = { url: '', anonKey: '' };

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtARS = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtARS0 = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const money = n => fmtARS.format(Number(n) || 0);
const money0 = n => fmtARS0.format(Math.round(Number(n) || 0));
const pct = n => (isFinite(n) ? Math.round(n) : 0) + '%';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const pad = n => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const curYM = () => todayISO().slice(0, 7);
const ymOf = d => String(d).slice(0, 7);
const addMonths = (ym, n) => { let [y, m] = ym.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${pad(m)}`; };
const daysIn = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const monthName = (ym, short) => { const [y, m] = ym.split('-').map(Number); const s = new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: short ? 'short' : 'long', year: short ? undefined : 'numeric' }); return s.replace('.', ''); };
const dayLabel = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }); };
const shortDate = iso => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y.slice(2)}`; };

function parseAmount(s) {
  if (typeof s === 'number') return s;
  let t = String(s ?? '').replace(/[^\d,.\-]/g, '');
  if (!t) return NaN;
  const neg = t.includes('-'); t = t.replace(/-/g, '');
  const lc = t.lastIndexOf(','), ld = t.lastIndexOf('.');
  if (lc > -1 && ld > -1) {
    t = lc > ld ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (lc > -1) {
    t = /,\d{3}$/.test(t) && (t.match(/,/g) || []).length > 1 ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.');
  } else if (ld > -1) {
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  }
  const n = parseFloat(t);
  return isNaN(n) ? NaN : (neg ? -n : n);
}
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();

const METHODS = ['Efectivo', 'Débito', 'Crédito', 'Mercado Pago', 'Transferencia'];
const DEFAULT_CATS = [
  ['Comida', '#f97316', 'gasto'], ['Supermercado', '#16a34a', 'gasto'], ['Transporte', '#2563eb', 'gasto'],
  ['Servicios', '#0891b2', 'gasto'], ['Alquiler', '#7c3aed', 'gasto'], ['Salud', '#e11d48', 'gasto'],
  ['Ocio', '#db2777', 'gasto'], ['Clases', '#ca8a04', 'gasto'], ['Música', '#9333ea', 'gasto'],
  ['Ropa', '#0d9488', 'gasto'], ['Reserva', '#0ea5e9', 'gasto'], ['Otros', '#64748b', 'gasto'],
  ['Clases particulares', '#059669', 'ingreso'], ['Shows y peñas', '#0ea5e9', 'ingreso'],
  ['Sueldo', '#10b981', 'ingreso'], ['Otros ingresos', '#84cc16', 'ingreso'],
];

const TABLES = ['categories', 'transactions', 'recurring', 'budgets', 'rules'];
const LS = { data: 'fin_data', queue: 'fin_queue', cfg: 'fin_cfg', ui: 'fin_ui' };
const S = {
  data: Object.fromEntries(TABLES.map(t => [t, []])),
  queue: [],
  ui: { tab: 'home', month: curYM(), theme: 'auto', lastMethod: 'Débito' },
  user: null, sb: null, syncing: false, startingUid: null, pulledOnce: false,
};
try { Object.assign(S.data, JSON.parse(localStorage.getItem(LS.data) || '{}')); } catch {}
try { S.queue = JSON.parse(localStorage.getItem(LS.queue) || '[]'); } catch {}
try { Object.assign(S.ui, JSON.parse(localStorage.getItem(LS.ui) || '{}')); } catch {}
S.ui.month = curYM();
const saveLocal = () => { localStorage.setItem(LS.data, JSON.stringify(S.data)); localStorage.setItem(LS.queue, JSON.stringify(S.queue)); };
const saveUI = () => localStorage.setItem(LS.ui, JSON.stringify(S.ui));

const cats = kind => S.data.categories.filter(c => !kind || c.kind === kind).sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name));
const catById = id => S.data.categories.find(c => c.id === id);
const catColor = id => catById(id)?.color || '#94a3b8';
const catName = id => catById(id)?.name || 'Sin categoría';
const isReserveMove = t => {
  const n = norm(t.note || '');
  const c = norm(catName(t.category_id));
  return c === 'reserva' || c === 'reservas' || /reserva programada|dinero reservado|dinero retirado/.test(n);
};

function put(table, row, { silent } = {}) {
  if (!S.user?.id) return;
  row.user_id = S.user.id;
  const arr = S.data[table];
  const i = arr.findIndex(r => r.id === row.id);
  if (i > -1) arr[i] = { ...arr[i], ...row }; else arr.push(row);
  S.queue = S.queue.filter(q => !(q.t === table && q.op === 'upsert' && q.row?.id === row.id));
  S.queue.push({ t: table, op: 'upsert', row: { ...(i > -1 ? arr[i] : row) } });
  saveLocal();
  if (!silent) { render(); flush(); }
}
function del(table, id, { silent } = {}) {
  S.data[table] = S.data[table].filter(r => r.id !== id);
  S.queue = S.queue.filter(q => !(q.t === table && q.row?.id === id && q.op === 'upsert'));
  S.queue.push({ t: table, op: 'delete', id });
  saveLocal();
  if (!silent) { render(); flush(); }
}
function commit() { saveLocal(); render(); flush(); }

const cleanRow = (t, r) => { const x = { ...r }; delete x._local; return x; };

async function flush() {
  if (!S.sb || !S.user || S.syncing || !navigator.onLine) { setSyncDot(); return; }
  S.syncing = true; setSyncDot();
  try {
    while (S.queue.length) {
      const q = S.queue[0];
      let error;
      if (q.op === 'upsert') ({ error } = await S.sb.from(q.t).upsert({ ...cleanRow(q.t, q.row), user_id: S.user.id }));
      else ({ error } = await S.sb.from(q.t).delete().eq('id', q.id).eq('user_id', S.user.id));
      if (error) {
        const net = !error.code && /fetch|network|Failed/i.test(error.message || '');
        if (net) break;
        if (error.code === '23505' && q.t === 'transactions') {
          S.data.transactions = S.data.transactions.filter(r => r.id !== q.row.id);
          S.queue.shift(); saveLocal();
          continue;
        }
        console.warn('Error de sincronización', q, error);
        toast('Error al sincronizar (' + (error.code || 'API') + '): ' + (error.message || 'revisá RLS'));
        break;
      }
      S.queue.shift(); saveLocal();
    }
  } catch (e) { console.warn(e); }
  S.syncing = false; setSyncDot();
}

async function pull() {
  if (!S.sb || !S.user || !navigator.onLine) return false;
  await flush();
  if (S.queue.length) return false;
  try {
    const res = await Promise.all(TABLES.map(t => S.sb.from(t).select('*').range(0, 19999)));
    if (res.some(r => r.error)) throw res.find(r => r.error).error;
    TABLES.forEach((t, i) => {
      S.data[t] = res[i].data.map(r => t === 'transactions' || t === 'recurring' || t === 'budgets' ? { ...r, amount: Number(r.amount) } : r);
    });
    S.pulledOnce = true;
    saveLocal();
    return true;
  } catch (e) { console.warn('pull', e); return false; }
}

function setSyncDot() {
  const d = $('#sync'); if (!d) return;
  d.className = 'sync' + (!navigator.onLine ? ' off' : S.queue.length || S.syncing ? ' pending' : '');
  d.title = !navigator.onLine ? 'Sin conexión: los cambios se guardan en el celular' : S.queue.length ? `${S.queue.length} cambios por sincronizar` : 'Sincronizado';
}
window.addEventListener('online', async () => { await pull(); afterSync(); });
window.addEventListener('offline', setSyncDot);
document.addEventListener('visibilitychange', async () => { if (!document.hidden && S.user) { await pull(); afterSync(); } });

function seedCategories() {
  if (!S.pulledOnce || S.data.categories.length) return false;
  DEFAULT_CATS.forEach(([name, color, kind], i) => put('categories', { id: uuid(), name, color, kind, sort: i }, { silent: true }));
  return true;
}

function generateRecurring() {
  if (!S.pulledOnce) return false;
  const now = curYM(), today = Number(todayISO().slice(8));
  let changed = false;
  for (const r of S.data.recurring) {
    if (!r.active) continue;
    let m = r.last_generated ? addMonths(r.last_generated, 1) : r.start_month;
    let last = r.last_generated;
    while (m <= now) {
      const day = Math.min(r.day, daysIn(m));
      if (m === now && day > today) break;
      const hash = `rec:${r.id}:${m}`;
      if (!S.data.transactions.some(t => t.import_hash === hash)) {
        put('transactions', {
          id: uuid(), type: r.type, amount: Number(r.amount), category_id: r.category_id,
          date: `${m}-${pad(day)}`, note: r.name, method: r.method || null,
          income_kind: r.type === 'ingreso' ? 'fijo' : null, recurring_id: r.id,
          import_hash: hash, source: 'recurrente', created_at: new Date().toISOString(),
        }, { silent: true });
      }
      last = m; m = addMonths(m, 1); changed = true;
    }
    if (last !== r.last_generated) put('recurring', { ...r, last_generated: last }, { silent: true });
  }
  return changed;
}

function afterSync() {
  const a = seedCategories();
  const b = generateRecurring();
  if (a || b) commit(); else render();
}

const txOfMonth = ym => S.data.transactions.filter(t => ymOf(t.date) === ym);
function totals(ym) {
  let ing = 0, gas = 0, resNet = 0;
  for (const t of txOfMonth(ym)) {
    if (isReserveMove(t)) {
      resNet += t.type === 'ingreso' ? +t.amount : -t.amount;
    } else if (t.type === 'ingreso') {
      ing += +t.amount;
    } else {
      gas += +t.amount;
    }
  }
  return { ing, gas, bal: ing - gas, resNet };
}
function byCategory(ym, type = 'gasto') {
  const m = {};
  for (const t of txOfMonth(ym)) {
    if (t.type === type && !isReserveMove(t)) {
      m[t.category_id || ''] = (m[t.category_id || ''] || 0) + +t.amount;
    }
  }
  return Object.entries(m).map(([id, total]) => ({ id: id || null, total })).sort((a, b) => b.total - a.total);
}

const Views = {};
const TabOrder = [];
const MoreItems = [];
const addView = (key, v) => { Views[key] = v; TabOrder.push(key); TabOrder.sort((a, b) => (Views[a].order || 50) - (Views[b].order || 50)); };

function applyTheme() {
  if (S.ui.theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', S.ui.theme);
}

function shell() {
  const tabs = TabOrder.filter(k => k !== 'more');
  const mid = Math.ceil(tabs.length / 2);
  const btn = k => `<button data-tab="${k}" class="${S.ui.tab === k ? 'on' : ''}"><span class="ic">${Views[k].icon}</span>${Views[k].label}</button>`;
  $('#app').innerHTML = `
    <header class="top">
      <h1 id="title"></h1>
      <span id="sync" class="sync"></span>
      <div class="month"><button id="mPrev" aria-label="Mes anterior">‹</button><span id="mLabel"></span><button id="mNext" aria-label="Mes siguiente">›</button></div>
    </header>
    <main id="main"></main>
    <nav class="tabs">
      ${tabs.slice(0, mid).map(btn).join('')}
      <button class="fab" id="fab" aria-label="Cargar movimiento"><span class="fab-plus">+</span><span class="fab-txt" style="display:none">Nuevo</span></button>
      ${tabs.slice(mid).map(btn).join('')}
      ${Views.more ? btn('more') : ''}
    </nav>`;
  $$('nav.tabs [data-tab]').forEach(b => b.onclick = () => { S.ui.tab = b.dataset.tab; saveUI(); render(); scrollTo(0, 0); });
  $('#fab').onclick = () => openTxSheet();
  $('#mPrev').onclick = () => { S.ui.month = addMonths(S.ui.month, -1); saveUI(); render(); };
  $('#mNext').onclick = () => { S.ui.month = addMonths(S.ui.month, 1); saveUI(); render(); };
}

function render() {
  if (!S.user || !$('#main')) return;
  const v = Views[S.ui.tab] || Views[TabOrder[0]];
  $$('nav.tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === S.ui.tab));
  $('#title').textContent = v.title || v.label;
  $('#mLabel').textContent = monthName(S.ui.month, true) + ' ' + S.ui.month.slice(2, 4);
  $('.month').classList.toggle('hidden', !!v.noMonth);
  v.render($('#main'));
  setSyncDot();
}

function sheet(html, onMount) {
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog"><div class="grab"></div>${html}</div>`;
  const close = () => bg.remove();
  bg.addEventListener('click', e => { if (e.target === bg) close(); });
  document.body.appendChild(bg);
  onMount?.($('.sheet', bg), close);
  return close;
}
let toastT;
function toast(msg, action) {
  $('.toast')?.remove(); clearTimeout(toastT);
  const t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) $('button', t).onclick = () => { action.fn(); t.remove(); };
  document.body.appendChild(t);
  toastT = setTimeout(() => t.remove(), action ? 5000 : 3000);
}

function txRow(t) {
  const res = isReserveMove(t);
  const c = catById(t.category_id);
  const ini = res ? 'R' : (c?.name || '?').slice(0, 1).toUpperCase();
  const title = t.note || c?.name || 'Sin categoría';
  const sub = [res ? 'reserva interna' : (t.note ? c?.name || 'Sin categoría' : null), t.method, t.source === 'recurrente' ? 'fijo' : null, t.source === 'mercadopago' ? 'MP' : null].filter(Boolean).join(' · ');
  const sign = res ? (t.type === 'ingreso' ? '↩ +' : '↪ −') : (t.type === 'ingreso' ? '+' : '−');
  const cls = res ? 'muted' : (t.type === 'ingreso' ? 'in' : '');
  return `<li class="tx" data-id="${t.id}">
    <div class="ico" style="background:${res ? '#475569' : (c?.color || '#94a3b8')}">${esc(ini)}</div>
    <div class="mid"><b>${esc(title)}</b><small>${esc(sub || shortDate(t.date))}</small></div>
    <div class="amt ${cls}">${sign}${money(t.amount)}</div></li>`;
}
function bindTxRows(el) { $$('.tx[data-id]', el).forEach(li => li.onclick = () => openTxSheet(S.data.transactions.find(t => t.id === li.dataset.id))); }

function openTxSheet(tx) {
  const editing = !!tx;
  const st = tx ? { ...tx } : { id: uuid(), type: 'gasto', amount: '', category_id: null, date: todayISO(), note: '', method: S.ui.lastMethod, income_kind: 'variable' };
  let more = editing;
  sheet(`
    <div class="seg" id="tType"><button data-v="gasto" class="g">Gasto</button><button data-v="ingreso" class="ig">Ingreso</button></div>
    <input id="tAmt" class="amount-in" inputmode="decimal" placeholder="$ 0" autocomplete="off" value="${editing ? String(st.amount).replace('.', ',') : ''}">
    <div class="muted" style="text-align:center;font-size:13px;margin:-6px 0 10px" id="tHint">${editing ? '' : 'Tocá una categoría para guardar'}</div>
    <div class="chips" id="tCats"></div>
    <div id="tMore" class="${more ? '' : 'hidden'}">
      <div id="tKind" class="hidden"><label class="f">Tipo de ingreso</label><div class="seg"><button data-v="variable">Variable</button><button data-v="fijo">Fijo</button></div></div>
      <label class="f">Fecha</label><input id="tDate" type="date" class="i" value="${st.date}">
      <label class="f">Medio de pago</label><div class="chips" id="tMeth">${METHODS.map(m => `<button class="chip" data-v="${m}">${m}</button>`).join('')}</div>
      <label class="f">Nota</label><input id="tNote" class="i" placeholder="Ej: verdulería" value="${esc(st.note || '')}">
    </div>
    <div class="row" style="margin-top:16px">
      <button class="btn sec" id="tToggle">${more ? 'Menos' : 'Más opciones'}</button>
      <button class="btn" id="tSave">${editing ? 'Guardar' : 'Guardar'}</button>
    </div>
    ${editing ? '<button class="btn danger" id="tDel" style="margin-top:10px">Borrar movimiento</button>' : ''}
  `, (el, close) => {
    const amt = $('#tAmt', el);
    const paint = () => {
      $$('#tType button', el).forEach(b => b.classList.toggle('on', b.dataset.v === st.type));
      const list = cats(st.type === 'ingreso' ? 'ingreso' : 'gasto');
      const use = {}; S.data.transactions.forEach(t => use[t.category_id] = (use[t.category_id] || 0) + 1);
      list.sort((a, b) => (use[b.id] || 0) - (use[a.id] || 0));
      $('#tCats', el).innerHTML = list.map(c => `<button class="chip ${st.category_id === c.id ? 'on' : ''}" data-id="${c.id}"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</button>`).join('') || '<span class="muted">Creá categorías en Más → Categorías</span>';
      $$('#tCats .chip', el).forEach(b => b.onclick = () => { st.category_id = b.dataset.id; if (!more && !editing) save(); else paint(); });
      $$('#tMeth .chip', el).forEach(b => { b.classList.toggle('on', b.dataset.v === st.method); b.onclick = () => { st.method = b.dataset.v; paint(); }; });
      $('#tKind', el).classList.toggle('hidden', st.type !== 'ingreso');
      $$('#tKind button', el).forEach(b => { b.classList.toggle('on', b.dataset.v === (st.income_kind || 'variable')); b.onclick = () => { st.income_kind = b.dataset.v; paint(); }; });
    };
    const save = () => {
      const n = parseAmount(amt.value);
      if (!(n > 0)) { amt.focus(); toast('Escribí un monto'); return; }
      if (!st.category_id) { toast('Elegí una categoría'); return; }
      const row = {
        id: st.id, type: st.type, amount: Math.round(Math.abs(n) * 100) / 100, category_id: st.category_id,
        date: $('#tDate', el).value || todayISO(), note: $('#tNote', el).value.trim() || null, method: st.method || null,
        income_kind: st.type === 'ingreso' ? (st.income_kind || 'variable') : null,
        source: tx?.source || 'manual', import_hash: tx?.import_hash || null, recurring_id: tx?.recurring_id || null,
        created_at: tx?.created_at || new Date().toISOString(),
      };
      S.ui.lastMethod = st.method || S.ui.lastMethod; saveUI();
      put('transactions', row);
      close();
      if (!editing) toast(`${st.type === 'gasto' ? 'Gasto' : 'Ingreso'} de ${money(row.amount)} guardado`, { label: 'Deshacer', fn: () => del('transactions', row.id) });
      else toast('Cambios guardados');
    };
    $$('#tType button', el).forEach(b => b.onclick = () => { st.type = b.dataset.v; st.category_id = null; paint(); });
    $('#tToggle', el).onclick = () => { more = !more; $('#tMore', el).classList.toggle('hidden', !more); $('#tToggle', el).textContent = more ? 'Menos' : 'Más opciones'; $('#tHint', el).textContent = more || editing ? '' : 'Tocá una categoría para guardar'; };
    $('#tSave', el).onclick = save;
    amt.addEventListener('keydown', e => { if (e.key === 'Enter') amt.blur(); });
    if (editing) $('#tDel', el).onclick = () => { if (confirm('¿Borrar este movimiento?')) { const copy = { ...tx }; del('transactions', tx.id); close(); toast('Movimiento borrado', { label: 'Deshacer', fn: () => put('transactions', copy) }); } };
    paint();
    if (!editing) setTimeout(() => amt.focus(), 150);
  });
}

function getCfg() {
  try { const c = JSON.parse(localStorage.getItem(LS.cfg) || 'null'); if (c?.url) return c; } catch {}
  return CONFIG.url ? CONFIG : null;
}
function configScreen() {
  $('#app').innerHTML = `<div class="login card">
    <h1>⚙️ Conectar Supabase</h1>
    <p class="muted" style="text-align:center">Se hace una sola vez. Lo encontrás en Supabase → Project Settings → Data API / API Keys.</p>
    <label class="f">Project URL</label><input id="cUrl" class="i" placeholder="https://xxxx.supabase.co">
    <label class="f">anon public key</label><textarea id="cKey" class="i" rows="3" placeholder="eyJhbGciOi..."></textarea>
    <button class="btn" id="cSave" style="margin-top:16px">Guardar</button></div>`;
  $('#cSave').onclick = () => {
    const url = $('#cUrl').value.trim().replace(/\/$/, ''), anonKey = $('#cKey').value.trim();
    if (!/^https:\/\/.+/.test(url) || anonKey.length < 20) return toast('Revisá la URL y la key');
    localStorage.setItem(LS.cfg, JSON.stringify({ url, anonKey })); boot();
  };
}
function loginScreen() {
  $('#app').innerHTML = `<div class="login">
    <div style="text-align:center"><img src="icons/icon-192.png" width="72" height="72" alt="" style="border-radius:18px"></div>
    <h1>Finanzas</h1><p class="muted" style="text-align:center;margin-top:0">Tus gastos, ingresos y presupuestos</p>
    <div class="card">
      <label class="f">Email</label><input id="lEmail" type="email" class="i" autocomplete="username">
      <label class="f">Contraseña</label><input id="lPass" type="password" class="i" autocomplete="current-password">
      <button class="btn" id="lIn" style="margin-top:16px">Entrar</button>
      <button class="btn sec" id="lUp" style="margin-top:10px">Crear mi cuenta (primera vez)</button>
    </div>
    <p style="text-align:center"><button class="btn small sec" id="lCfg">Cambiar conexión</button></p></div>`;
  const creds = () => ({ email: $('#lEmail').value.trim(), password: $('#lPass').value });
  $('#lIn').onclick = async () => {
    const { error } = await S.sb.auth.signInWithPassword(creds());
    if (error) toast(error.message === 'Invalid login credentials' ? 'Email o contraseña incorrectos' : error.message);
  };
  $('#lUp').onclick = async () => {
    const c = creds(); if (c.password.length < 8) return toast('Usá una contraseña de 8 caracteres o más');
    const { data, error } = await S.sb.auth.signUp(c);
    if (error) return toast(error.message);
    if (!data.session) toast('Cuenta creada. Confirmá el email que te llegó y después entrá.');
  };
  $('#lCfg').onclick = () => { localStorage.removeItem(LS.cfg); configScreen(); };
}

async function startApp(user) {
  if (!user?.id) return;
  if (S.startingUid === user.id || S.user?.id === user.id) return;
  S.startingUid = user.id;
  try {
    const prev = localStorage.getItem('fin_uid');
    if (prev && prev !== user.id) {
      S.data = Object.fromEntries(TABLES.map(t => [t, []]));
      S.queue = [];
      S.pulledOnce = false;
      saveLocal();
    }
    localStorage.setItem('fin_uid', user.id);
    S.user = user;
    shell();
    render();
    await pull();
    afterSync();
  } finally {
    S.startingUid = null;
  }
}

async function boot() {
  applyTheme();
  const cfg = getCfg();
  if (!cfg) return configScreen();
  S.sb = createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  S.sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'SIGNED_OUT') {
      S.user = null;
      S.pulledOnce = false;
      loginScreen();
    } else if (session?.user) {
      startApp(session.user);
    }
  });
  const { data } = await S.sb.auth.getSession();
  if (data.session?.user) await startApp(data.session.user);
  else if (!S.startingUid) loginScreen();
}

async function logout() {
  if (S.queue.length && !confirm('Hay cambios sin sincronizar. Si salís ahora se pierden. ¿Salir igual?')) return;
  await S.sb.auth.signOut();
  S.data = Object.fromEntries(TABLES.map(t => [t, []])); S.queue = []; S.pulledOnce = false; saveLocal();
  S.user = null; loginScreen();
}

const F = { q: '', cat: '', type: '', all: false };
addView('movs', {
  label: 'Movimientos', icon: '☰', order: 20,
  render(main) {
    const opts = cats().map(c => `<option value="${c.id}" ${F.cat === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    main.innerHTML = `
      <div class="card" style="padding:12px">
        <input id="fQ" class="i" type="search" placeholder="Buscar nota, categoría o monto" value="${esc(F.q)}">
        <div class="row" style="margin-top:8px">
          <select id="fCat" class="i"><option value="">Todas las categorías</option>${opts}</select>
          <select id="fType" class="i"><option value="">Todo</option><option value="gasto" ${F.type === 'gasto' ? 'selected' : ''}>Gastos</option><option value="ingreso" ${F.type === 'ingreso' ? 'selected' : ''}>Ingresos</option><option value="reserva" ${F.type === 'reserva' ? 'selected' : ''}>Reservas</option></select>
        </div>
        <label class="row muted" style="margin-top:10px;font-size:14px;gap:8px;flex:none"><input id="fAll" type="checkbox" ${F.all ? 'checked' : ''} style="flex:none;width:20px;height:20px"> Buscar en todos los meses</label>
      </div>
      <div id="fSum" class="muted" style="font-size:14px;margin:0 4px"></div>
      <div id="fList"></div>`;
    const draw = () => {
      const q = norm(F.q);
      let list = S.data.transactions.filter(t => {
        const res = isReserveMove(t);
        const typeMatch = !F.type || (F.type === 'reserva' ? res : (!res && t.type === F.type));
        return (F.all || ymOf(t.date) === S.ui.month) && (!F.cat || t.category_id === F.cat) && typeMatch &&
          (!q || norm(`${t.note || ''} ${catName(t.category_id)} ${t.method || ''} ${t.amount}`).includes(q));
      });
      list.sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at).localeCompare(String(a.created_at)));
      const realList = list.filter(t => !isReserveMove(t));
      const ing = realList.filter(t => t.type === 'ingreso').reduce((s, t) => s + +t.amount, 0);
      const gas = realList.filter(t => t.type === 'gasto').reduce((s, t) => s + +t.amount, 0);
      $('#fSum').innerHTML = `${list.length} movimientos · <span class="in">+${money(ing)}</span> · <span class="out">−${money(gas)}</span>`;
      if (!list.length) { $('#fList').innerHTML = `<div class="card empty">No hay movimientos${F.q || F.cat || F.type ? ' con esos filtros' : ' este mes'}.<br>Tocá <b>+</b> para cargar uno.</div>`; return; }
      const groups = {};
      list.slice(0, 600).forEach(t => (groups[t.date] = groups[t.date] || []).push(t));
      $('#fList').innerHTML = Object.entries(groups).map(([d, ts]) => {
        const net = ts.filter(t => !isReserveMove(t)).reduce((s, t) => s + (t.type === 'ingreso' ? +t.amount : -t.amount), 0);
        return `<div class="day"><span>${dayLabel(d)}</span><span>${net >= 0 ? '+' : '−'}${money(Math.abs(net))}</span></div><div class="card" style="padding:4px 12px;margin-top:4px"><ul class="list">${ts.map(txRow).join('')}</ul></div>`;
      }).join('');
      bindTxRows($('#fList'));
    };
    $('#fQ').oninput = e => { F.q = e.target.value; draw(); };
    $('#fCat').onchange = e => { F.cat = e.target.value; draw(); };
    $('#fType').onchange = e => { F.type = e.target.value; draw(); };
    $('#fAll').onchange = e => { F.all = e.target.checked; draw(); };
    draw();
  },
});

function openCategories() {
  sheet(`<h3>Categorías</h3>
    <div class="seg" id="kSeg" style="margin-bottom:8px"><button data-v="gasto" class="on">Gastos</button><button data-v="ingreso">Ingresos</button></div>
    <ul class="list" id="kList"></ul>
    <button class="btn" id="kAdd" style="margin-top:12px">+ Nueva categoría</button>`, (el) => {
    let kind = 'gasto';
    const draw = () => {
      $$('#kSeg button', el).forEach(b => b.classList.toggle('on', b.dataset.v === kind));
      $('#kList', el).innerHTML = cats(kind).map(c => `<li class="tx" data-id="${c.id}">
        <input type="color" value="${c.color}" style="width:42px;height:42px;border:0;background:none;padding:0;flex:none">
        <input class="i" value="${esc(c.name)}" style="flex:1">
        <button class="btn small sec" data-del aria-label="Borrar">🗑</button></li>`).join('');
      $$('#kList li', el).forEach(li => {
        const c = catById(li.dataset.id);
        const [col, name] = $$('input', li);
        col.onchange = () => put('categories', { ...c, color: col.value });
        name.onchange = () => name.value.trim() && put('categories', { ...c, name: name.value.trim() });
        $('[data-del]', li).onclick = () => {
          const n = S.data.transactions.filter(t => t.category_id === c.id).length;
          if (!confirm(n ? `"${c.name}" tiene ${n} movimientos que van a quedar sin categoría. ¿Borrar igual?` : `¿Borrar "${c.name}"?`)) return;
          S.data.transactions.forEach(t => { if (t.category_id === c.id) put('transactions', { ...t, category_id: null }, { silent: true }); });
          S.data.budgets.filter(b => b.category_id === c.id).forEach(b => del('budgets', b.id, { silent: true }));
          S.data.rules.filter(r => r.category_id === c.id).forEach(r => del('rules', r.id, { silent: true }));
          del('categories', c.id); draw();
        };
      });
    };
    $$('#kSeg button', el).forEach(b => b.onclick = () => { kind = b.dataset.v; draw(); });
    $('#kAdd', el).onclick = () => {
      const name = prompt('Nombre de la categoría'); if (!name?.trim()) return;
      const palette = ['#f97316', '#16a34a', '#2563eb', '#7c3aed', '#e11d48', '#0891b2', '#ca8a04', '#db2777', '#0d9488'];
      put('categories', { id: uuid(), name: name.trim(), kind, color: palette[S.data.categories.length % palette.length], sort: S.data.categories.length });
      draw();
    };
    draw();
  });
}

function openRecurring() {
  sheet(`<h3>Gastos e ingresos fijos</h3>
    <p class="muted" style="margin-top:-6px;font-size:14px">Se cargan solos cada mes el día que elijas (alquiler, SUBE, celular, servicios, sueldo…).</p>
    <ul class="list" id="rList"></ul>
    <button class="btn" id="rAdd" style="margin-top:12px">+ Nuevo fijo</button>`, (el) => {
    const draw = () => {
      const list = [...S.data.recurring].sort((a, b) => a.type.localeCompare(b.type) || a.day - b.day);
      $('#rList', el).innerHTML = list.map(r => `<li class="tx" data-id="${r.id}" style="${r.active ? '' : 'opacity:.5'}">
        <div class="ico" style="background:${catColor(r.category_id)}">${r.day}</div>
        <div class="mid"><b>${esc(r.name)}</b><small>${esc(catName(r.category_id))} · día ${r.day}${r.active ? '' : ' · pausado'}</small></div>
        <div class="amt ${r.type === 'ingreso' ? 'in' : ''}">${r.type === 'ingreso' ? '+' : '−'}${money(r.amount)}</div></li>`).join('') || '<div class="empty">Todavía no cargaste fijos.</div>';
      $$('#rList li', el).forEach(li => li.onclick = () => editRecurring(S.data.recurring.find(r => r.id === li.dataset.id), draw));
    };
    $('#rAdd', el).onclick = () => editRecurring(null, draw);
    draw();
  });
}
function editRecurring(r, done) {
  const st = r ? { ...r } : { id: uuid(), type: 'gasto', name: '', amount: '', category_id: null, method: 'Débito', day: 1, active: true, start_month: curYM(), last_generated: null };
  sheet(`<h3>${r ? 'Editar fijo' : 'Nuevo fijo'}</h3>
    <div class="seg" id="eType"><button data-v="gasto" class="g">Gasto</button><button data-v="ingreso" class="ig">Ingreso</button></div>
    <label class="f">Nombre</label><input id="eName" class="i" placeholder="Ej: Alquiler" value="${esc(st.name)}">
    <div class="row"><div><label class="f">Monto</label><input id="eAmt" class="i" inputmode="decimal" value="${st.amount ? String(st.amount).replace('.', ',') : ''}"></div>
    <div><label class="f">Día del mes</label><input id="eDay" class="i" type="number" min="1" max="31" value="${st.day}"></div></div>
    <label class="f">Categoría</label><select id="eCat" class="i"></select>
    <label class="f">Medio de pago</label><select id="eMeth" class="i">${METHODS.map(m => `<option ${m === st.method ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <label class="row" style="margin-top:14px;gap:8px"><input id="eAct" type="checkbox" ${st.active ? 'checked' : ''} style="flex:none;width:22px;height:22px"> <span>Activo</span></label>
    ${r ? '' : `<label class="row" style="margin-top:8px;gap:8px"><input id="eNow" type="checkbox" checked style="flex:none;width:22px;height:22px"> <span>Cargarlo también este mes</span></label>`}
    <button class="btn" id="eSave" style="margin-top:16px">Guardar</button>
    ${r ? '<button class="btn danger" id="eDel" style="margin-top:10px">Borrar fijo</button>' : ''}`, (el, close) => {
    const paint = () => {
      $$('#eType button', el).forEach(b => b.classList.toggle('on', b.dataset.v === st.type));
      $('#eCat', el).innerHTML = cats(st.type).map(c => `<option value="${c.id}" ${c.id === st.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    };
    $$('#eType button', el).forEach(b => b.onclick = () => { st.type = b.dataset.v; st.category_id = null; paint(); });
    $('#eSave', el).onclick = () => {
      const amount = parseAmount($('#eAmt', el).value), day = Math.max(1, Math.min(31, parseInt($('#eDay', el).value) || 1));
      if (!$('#eName', el).value.trim() || !(amount > 0)) return toast('Completá nombre y monto');
      Object.assign(st, { name: $('#eName', el).value.trim(), amount, day, category_id: $('#eCat', el).value || null, method: $('#eMeth', el).value, active: $('#eAct', el).checked });
      if (!r && !$('#eNow', el).checked) { st.start_month = addMonths(curYM(), 1); }
      put('recurring', st, { silent: true });
      generateRecurring(); commit();
      close(); done?.(); toast('Fijo guardado');
    };
    if (r) $('#eDel', el).onclick = () => { if (confirm('¿Borrar este fijo? Los movimientos ya cargados quedan.')) { del('recurring', r.id); close(); done?.(); } };
    paint();
  });
}

addView('more', {
  label: 'Más', icon: '⋯', noMonth: true, order: 99,
  render(main) {
    const items = [
      ...MoreItems,
      { icon: '🏷️', label: 'Categorías', action: openCategories },
      { icon: '🔁', label: 'Gastos e ingresos fijos', action: openRecurring },
      { icon: '🌓', label: `Tema: ${{ auto: 'automático', light: 'claro', dark: 'oscuro' }[S.ui.theme]}`, action: () => { S.ui.theme = { auto: 'dark', dark: 'light', light: 'auto' }[S.ui.theme]; saveUI(); applyTheme(); render(); } },
      { icon: '🔄', label: 'Sincronizar ahora', action: async () => { await pull(); afterSync(); toast(S.queue.length ? 'Quedan cambios pendientes (¿sin conexión?)' : 'Todo sincronizado'); } },
      { icon: '🚪', label: 'Cerrar sesión', action: logout },
    ];
    main.innerHTML = `<div class="card menu" style="padding:4px 14px">${items.map((it, i) => `<button class="item" data-i="${i}"><span class="ic">${it.icon}</span>${esc(it.label)}</button>`).join('')}</div>
      <p class="muted" style="text-align:center;font-size:13px">${esc(S.user?.email || '')}<br>${S.data.transactions.length} movimientos guardados</p>`;
    $$('.item', main).forEach(b => b.onclick = () => items[b.dataset.i].action());
  },
});

