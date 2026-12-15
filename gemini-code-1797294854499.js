// --- Navegación de mes persistida en S.ui ---
// En shell():
// $('#mPrev').onclick = () => { S.ui.month = addMonths(S.ui.month, -1); saveUI(); render(); };
// $('#mNext').onclick = () => { S.ui.month = addMonths(S.ui.month, 1); saveUI(); render(); };

const KEYWORDS = {
  supermercado: ['carrefour', 'coto', 'jumbo', 'disco', 'vea', 'changomas', 'chango mas', 'dia tienda', 'supermercado', 'super ', 'walmart', 'la anonima', 'diarco', 'maxiconsumo', 'makro', 'vital'],
  transporte: ['sube', 'uber', 'cabify', 'didi', 'ypf', 'shell', 'axion', 'puma energy', 'peaje', 'trenes', 'colectivo', 'estacionamiento', 'autopista'],
  servicios: ['edesur', 'edenor', 'aysa', 'metrogas', 'naturgy', 'camuzzi', 'telecentro', 'personal', 'movistar', 'claro', 'fibertel', 'flow', 'abl', 'arba', 'telefonica', 'internet', 'luz', 'gas natural'],
  ocio: ['netflix', 'spotify', 'disney', 'hbo', 'max ', 'prime video', 'amazon prime', 'steam', 'cine', 'cinemark', 'hoyts', 'youtube', 'paramount', 'passline', 'ticketek', 'eventbrite'],
  salud: ['farmacia', 'farmacity', 'osde', 'swiss medical', 'galeno', 'medife', 'omint', 'odontolog', 'medic'],
  comida: ['rappi', 'pedidosya', 'pedidos ya', 'mcdonald', 'burger', 'cafe', 'resto', 'restaurant', 'panaderia', 'pizzeria', 'heladeria', 'grido', 'starbucks', 'havanna', 'verduleria', 'carniceria', 'almacen', 'kiosco', 'parrilla'],
  ropa: ['zara', 'dexter', 'nike', 'adidas', 'h m', 'falabella', 'grimoldi'],
  musica: ['instrumentos', 'musical', 'cuerdas', 'guitarra', 'bandcamp'],
  reserva: ['reserva programada', 'dinero reservado', 'dinero retirado'],
};
const INCOME_WORDS = /(recibi|recibida|recibido|cobro|cobraste|ingreso|acreditaci|devoluci|reintegro|rendimiento|reembolso|liquidacion de dinero|venta)/;
const STOP = new Set(['compra', 'pago', 'pagaste', 'pagos', 'en', 'de', 'del', 'a', 'al', 'la', 'el', 'los', 'las', 'con', 'por', 'qr', 'mercado', 'mercadopago', 'mp', 'transferencia', 'enviada', 'recibida', 'recibido', 'debito', 'automatico', 'tarjeta', 'cuotas', 'cuota', 'dinero', 'cobro', 'movimiento', 'operacion', 'suscripcion', 'liquidacion', 'link', 'servicio', 'online', 'srl', 'sa', 'sas', 'y', 'n']);

function ruleKey(desc) {
  const words = norm(desc).split(' ').filter(w => w && !STOP.has(w) && !/\d/.test(w) && w.length > 1);
  return words.slice(0, 2).join(' ');
}

function suggestCategory(desc, type) {
  const n = ' ' + norm(desc) + ' ';
  const rules = [...S.data.rules].sort((a, b) => b.pattern.length - a.pattern.length);
  for (const r of rules) {
    const c = catById(r.category_id);
    if (c && c.kind === type && n.includes(' ' + r.pattern + ' ')) return { id: c.id, learned: true };
  }
  for (const r of rules) {
    const c = catById(r.category_id), w = r.pattern.split(' ')[0];
    if (c && c.kind === type && w.length >= 5 && n.includes(' ' + w + ' ')) return { id: c.id, learned: true };
  }
  if (type === 'gasto') {
    for (const [key, words] of Object.entries(KEYWORDS)) {
      if (words.some(w => n.includes(w.endsWith(' ') ? ' ' + w : w))) {
        const c = cats('gasto').find(c => norm(c.name) === key || norm(c.name).startsWith(key.slice(0, 5)));
        if (c) return { id: c.id, learned: false, isReserve: key === 'reserva' };
      }
    }
  }
  const fallback = cats(type).find(c => /^otros/i.test(c.name));
  return { id: fallback?.id || null, learned: false, isReserve: false };
}

function parseDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) { let y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  const MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
  m = norm(s).match(/^(\d{1,2}) (?:de )?([a-z]{3})[a-z]* (?:de )?(\d{4})/);
  if (m && MES[m[2]]) return `${m[3]}-${pad(MES[m[2]])}-${pad(m[1])}`;
  return null;
}

function parseCSVText(text) {
  const first = text.split(/\r?\n/).find(l => l.trim()) || '';
  const delim = [';', ',', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

function movesFromCSV(text) {
  const rows = parseCSVText(text);
  const hi = rows.findIndex(r => r.some(c => /fecha|date/i.test(c)));
  if (hi < 0) return null;
  const H = rows[hi].map(h => norm(h));
  const find = (re, not) => H.findIndex(h => re.test(h) && !(not && not.test(h)));
  let dCol = find(/release date|fecha de (liberacion|aprobacion|origen|operacion)/); if (dCol < 0) dCol = find(/fecha|date/);
  const descCol = find(/descripcion|detalle|concepto|transaction type|description|tipo de operacion|operacion|motivo/);
  let aCol = find(/net amount|transaction net|neto|importe|monto|valor|amount/, /saldo|balance|bruto|gross|fee|comision/);
  const crCol = find(/credito|credit|ingreso|entrada/), dbCol = find(/debito|debit|egreso|salida/);
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const date = parseDate(r[dCol]);
    if (!date) continue;
    let amt;
    if (aCol > -1) amt = parseAmount(r[aCol]);
    else if (crCol > -1 || dbCol > -1) { const c = parseAmount(r[crCol]) || 0, d = parseAmount(r[dbCol]) || 0; amt = c ? Math.abs(c) : -Math.abs(d); }
    if (!amt || isNaN(amt)) continue;
    const desc = (descCol > -1 ? r[descCol] : r.filter((_, i) => i !== dCol && i !== aCol).join(' ')).trim();
    out.push({ date, desc: desc || 'Movimiento', amount: Math.abs(amt), type: amt < 0 ? 'gasto' : 'ingreso' });
  }
  return out;
}

const DATE_START = /^(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2} (?:de )?(?:ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]* (?:de )?\d{4})\b\s*(.*)$/i;
const AMOUNT_RE = /(-\s*)?\$\s*(-\s*)?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|(-\s*)?\b\d{1,3}(?:\.\d{3})*,\d{2}\b/g;
function movesFromText(text) {
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const recs = []; let cur = null;
  for (const l of lines) {
    const m = l.match(DATE_START);
    if (m && parseDate(m[1])) { cur = { date: parseDate(m[1]), text: m[2] }; recs.push(cur); }
    else if (cur && !/^(saldo|total|fecha|página|pagina|resumen|cvu|periodo)/i.test(l)) cur.text += ' ' + l;
  }
  const out = [];
  for (const r of recs) {
    const found = [...r.text.matchAll(AMOUNT_RE)];
    if (!found.length) continue;
    const f = found[0];
    const n = parseAmount(f[0].replace(/\s/g, ''));
    if (!n || isNaN(n)) continue;
    const desc = r.text.slice(0, f.index).replace(/\b\d{8,}\b/g, '').replace(/\s+/g, ' ').trim();
    out.push({ date: r.date, desc: desc || 'Movimiento', amount: Math.abs(n), type: n < 0 ? 'gasto' : null });
  }
  const signed = out.some(o => o.type === 'gasto');
  out.forEach(o => { if (!o.type) o.type = signed ? 'ingreso' : (INCOME_WORDS.test(norm(o.desc)) ? 'ingreso' : 'gasto'); });
  return out;
}

async function pdfToText(file) {
  const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let row = rows.find(r => Math.abs(r.y - y) < 3);
      if (!row) rows.push(row = { y, parts: [] });
      row.parts.push({ x, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y).forEach(r => lines.push(r.parts.sort((a, b) => a.x - b.x).map(p => p.s).join(' ')));
  }
  return lines.join('\n');
}

function withHashes(moves) {
  const seen = {};
  return moves.map(m => {
    const base = `mp:${m.date}:${m.type}:${m.amount.toFixed(2)}:${norm(m.desc).slice(0, 40)}`;
    seen[base] = (seen[base] || 0) + 1;
    const hash = seen[base] > 1 ? `${base}#${seen[base]}` : base;
    const exact = S.data.transactions.some(t => t.import_hash === hash);
    const similar = !exact && S.data.transactions.some(t => t.date === m.date && t.type === m.type && Math.abs(+t.amount - m.amount) < 0.01);
    return { ...m, hash, dup: exact ? 'ya importado' : similar ? 'posible duplicado' : null };
  });
}

function openImport() {
  sheet(`<h3>Importar resumen de Mercado Pago</h3>
    <p class="muted" style="margin-top:-6px;font-size:14px">En la app de MP: Tu dinero → Resumen de cuenta (o Actividad) → descargar CSV o PDF.</p>
    <label class="drop" style="display:block"><input id="iFile" type="file" accept=".csv,.pdf,.txt,text/csv,application/pdf" class="hidden">
      <div style="font-size:34px">📄</div><b>Elegir archivo CSV o PDF</b></label>
    <label class="f">…o pegá el texto del resumen</label>
    <textarea id="iText" class="i" rows="5" placeholder="01-11-2026 Pago en Carrefour $ -12.345,67 $ 50.000,00"></textarea>
    <button class="btn" id="iGo" style="margin-top:12px">Leer movimientos</button>
    <p id="iMsg" class="muted" style="font-size:14px"></p>`, (el, close) => {
    const run = async (file) => {
      $('#iMsg', el).textContent = 'Leyendo…';
      try {
        let moves = null;
        if (file) {
          if (/pdf$/i.test(file.name) || file.type === 'application/pdf') moves = movesFromText(await pdfToText(file));
          else { const t = await file.text(); moves = movesFromCSV(t); if (!moves?.length) moves = movesFromText(t); }
        } else {
          const t = $('#iText', el).value;
          moves = /[;\t]/.test(t.split('\n')[0]) ? movesFromCSV(t) : null;
          if (!moves?.length) moves = movesFromText(t);
        }
        if (!moves?.length) { $('#iMsg', el).textContent = 'No encontré movimientos. Probá con el CSV o pegá el texto.'; return; }
        close(); reviewImport(withHashes(moves));
      } catch (e) { console.error(e); $('#iMsg', el).textContent = 'No pude leer el archivo' + (navigator.onLine ? '.' : ': para leer PDF la primera vez necesitás conexión.'); }
    };
    $('#iFile', el).onchange = e => e.target.files[0] && run(e.target.files[0]);
    $('#iGo', el).onclick = () => run(null);
  });
}

function reviewImport(moves) {
  const items = moves.map(m => {
    const s = suggestCategory(m.desc, m.type);
    return { ...m, cat: s.id, learned: s.learned, isReserve: !!s.isReserve, on: !m.dup, changed: false };
  });
  sheet(`<h3>Revisá antes de confirmar</h3>
    <div class="grid2" style="margin-bottom:6px"><div class="stat"><small>Ingresos</small><b class="in" id="rIn"></b></div><div class="stat"><small>Gastos</small><b class="out" id="rOut"></b></div></div>
    <div class="row muted" style="font-size:13px;justify-content:space-between"><span id="rCount"></span><button class="btn small sec" id="rAll" style="flex:none">Todos / ninguno</button></div>
    <div id="rList"></div>
    <button class="btn" id="rOk" style="margin-top:14px;position:sticky;bottom:0">Confirmar</button>`, (el, close) => {
    const sums = () => {
      const sel = items.filter(i => i.on && !/^reserva/i.test(catName(i.cat)));
      $('#rIn', el).textContent = money(sel.filter(i => i.type === 'ingreso').reduce((s, i) => s + i.amount, 0));
      $('#rOut', el).textContent = money(sel.filter(i => i.type === 'gasto').reduce((s, i) => s + i.amount, 0));
      const totalSel = items.filter(i => i.on).length;
      $('#rCount', el).textContent = `${totalSel} de ${items.length} seleccionados`;
      $('#rOk', el).textContent = `Confirmar ${totalSel} movimientos`;
    };
    const draw = () => {
      $('#rList', el).innerHTML = items.map((it, i) => {
        const resTag = it.isReserve || /^reserva/i.test(catName(it.cat)) ? '<span class="badge">reserva</span>' : '';
        return `<div class="imp-item ${it.on ? '' : 'off'}" data-i="${i}">
          <input type="checkbox" ${it.on ? 'checked' : ''}>
          <div style="min-width:0"><b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.desc)}</b>
            <small class="muted">${shortDate(it.date)}${it.dup ? `<span class="badge">${it.dup}</span>` : ''}${resTag}${it.learned ? '<span class="badge ok">aprendida</span>' : ''}</small></div>
          <button class="amt ${it.type === 'ingreso' ? 'in' : 'out'}" data-flip style="border:0;background:none;font-weight:700" title="Tocar para cambiar ingreso/gasto">${it.type === 'ingreso' ? '+' : '−'}${money(it.amount)}</button>
          <select class="i">${cats(it.type).map(c => `<option value="${c.id}" ${c.id === it.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>`;
      }).join('');
      $$('.imp-item', el).forEach(row => {
        const it = items[row.dataset.i];
        $('input', row).onchange = e => { it.on = e.target.checked; row.classList.toggle('off', !it.on); sums(); };
        $('select', row).onchange = e => {
          it.cat = e.target.value; it.changed = true;
          it.isReserve = /^reserva/i.test(catName(it.cat));
          const k = ruleKey(it.desc);
          if (k) items.forEach(o => { if (o !== it && !o.changed && o.type === it.type && ruleKey(o.desc) === k) { o.cat = it.cat; o.isReserve = it.isReserve; } });
          draw(); sums();
        };
        $('[data-flip]', row).onclick = () => {
          it.type = it.type === 'ingreso' ? 'gasto' : 'ingreso';
          if (!it.changed) {
            const s = suggestCategory(it.desc, it.type);
            it.cat = s.id; it.learned = s.learned; it.isReserve = !!s.isReserve;
          } else {
            const valid = cats(it.type).find(c => c.id === it.cat);
            if (!valid) it.cat = cats(it.type)[0]?.id || null;
          }
          draw(); sums();
        };
      });
    };
    $('#rAll', el).onclick = () => { const v = !items.every(i => i.on); items.forEach(i => i.on = v); draw(); sums(); };
    $('#rOk', el).onclick = () => {
      const sel = items.filter(i => i.on);
      if (!sel.length) return toast('No seleccionaste ningún movimiento');
      for (const it of sel) {
        put('transactions', {
          id: uuid(), type: it.type, amount: Math.round(it.amount * 100) / 100,
          category_id: it.cat || null, date: it.date, note: it.desc.slice(0, 120),
          method: 'Mercado Pago', income_kind: it.type === 'ingreso' ? 'variable' : null,
          import_hash: it.hash, source: 'mercadopago', created_at: new Date().toISOString(),
        }, { silent: true });
      }
      let learned = 0;
      for (const it of items.filter(i => i.changed && i.cat)) {
        const k = ruleKey(it.desc); if (!k) continue;
        const ex = S.data.rules.find(r => r.pattern === k);
        if (ex?.category_id === it.cat) continue;
        put('rules', { id: ex?.id || uuid(), pattern: k, category_id: it.cat, created_at: ex?.created_at || new Date().toISOString() }, { silent: true });
        learned++;
      }
      commit(); close();
      const realSel = sel.filter(i => !/^reserva/i.test(catName(i.cat)));
      const ing = realSel.filter(i => i.type === 'ingreso').reduce((s, i) => s + i.amount, 0);
      const gas = realSel.filter(i => i.type === 'gasto').reduce((s, i) => s + i.amount, 0);
      toast(`Importados ${sel.length}: +${money0(ing)} / −${money0(gas)}${learned ? ` · ${learned} reglas aprendidas` : ''}`);
    };
    draw(); sums();
  });
}

function openRules() {
  sheet(`<h3>Reglas aprendidas</h3><p class="muted" style="margin-top:-6px;font-size:14px">Cuando un movimiento importado contiene estas palabras, se categoriza solo.</p><ul class="list" id="ruList"></ul>`, el => {
    const draw = () => {
      $('#ruList', el).innerHTML = S.data.rules.map(r => `<li class="tx"><div class="mid"><b>"${esc(r.pattern)}"</b><small>→ ${esc(catName(r.category_id))}</small></div><button class="btn small sec" data-id="${r.id}">🗑</button></li>`).join('') || '<div class="empty">Todavía no hay reglas. Se crean al cambiar categorías en una importación.</div>';
      $$('[data-id]', el).forEach(b => b.onclick = () => { del('rules', b.dataset.id); draw(); });
    };
    draw();
  });
}
MoreItems.push({ icon: '📥', label: 'Importar resumen de Mercado Pago', action: openImport }, { icon: '🧠', label: 'Reglas aprendidas', action: openRules });