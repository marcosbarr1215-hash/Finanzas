const ESSENTIAL_CATS = new Set(['alquiler', 'servicios', 'supermercado', 'salud', 'transporte']);

function buildBudgetAssistantPlan(ym) {
  const h = history(ym, 6);
  const t = totals(ym);
  const refIncome = t.ing > 0 ? t.ing : h.avgIng;
  const targetSpend = refIncome > 0 ? refIncome * 0.9 : h.avgGas;
  const factor = h.avgGas > targetSpend && h.avgGas > 0 ? targetSpend / h.avgGas : 1;

  const expenseCats = cats('gasto').filter(c => !/^reserva/i.test(c.name));
  const proposal = {};
  const lines = [];

  for (const c of expenseCats) {
    const avg = h.avgCat[c.id] || 0;
    const raw = avg > 0 ? avg * factor : 0;
    const suggested = Math.round(raw / 1000) * 1000;
    proposal[c.id] = suggested;
    const isEssential = ESSENTIAL_CATS.has(norm(c.name));
    lines.push({
      id: c.id,
      name: c.name,
      color: c.color,
      isEssential,
      avg,
      suggested,
      shareIncome: refIncome > 0 ? (suggested / refIncome) * 100 : null,
    });
  }

  lines.sort((a, b) => (b.isEssential - a.isEssential) || (b.suggested - a.suggested) || a.name.localeCompare(b.name));
  const totalSuggested = lines.reduce((s, l) => s + l.suggested, 0);
  const estSavings = refIncome > 0 ? refIncome - totalSuggested : null;

  return {
    ...h,
    refIncome,
    hasMonthIncome: t.ing > 0,
    factor,
    proposal,
    lines,
    totalSuggested,
    estSavings,
  };
}

function openBudgetEditor() {
  const ym = S.ui.month;
  const plan = buildBudgetAssistantPlan(ym);
  const isCur = ym === curYM();
  const daysLeft = isCur ? Math.max(1, daysIn(ym) - Number(todayISO().slice(8)) + 1) : daysIn(ym);
  const spentNow = totals(ym).gas;

  const renderRows = (lines, getVal) => {
    const essentials = lines.filter(l => l.isEssential);
    const variables = lines.filter(l => !l.isEssential);
    const section = (title, arr) => arr.length ? `
      <tr><td colspan="2" style="padding-top:12px;font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.03em">${esc(title)}</td></tr>
      ${arr.map(c => {
        const curB = getVal(c.id);
        const incHint = plan.refIncome > 0 && curB > 0 ? ` · ${pct((curB / plan.refIncome) * 100)} ing.` : '';
        return `<tr>
          <td>
            <span class="dot" style="background:${c.color}"></span> <b>${esc(c.name)}</b><br>
            <small class="muted">prom. ${money0(c.avg)}${c.suggested ? ` · sug. ${money0(c.suggested)}` : ''}${incHint}</small>
          </td>
          <td style="text-align:right">
            <input class="i" inputmode="numeric" data-id="${c.id}" value="${curB ? Math.round(curB).toLocaleString('es-AR') : ''}" placeholder="0">
          </td>
        </tr>`;
      }).join('')}` : '';
    return section('Esenciales / fijas', essentials) + section('Variables / ajustables', variables);
  };

  sheet(`<h3>Asistente de presupuesto · ${esc(monthName(ym, true))} ${ym.slice(2, 4)}</h3>
    <div class="card" style="margin-top:0;font-size:13.5px">
      ${plan.months.length
        ? `Base histórica: <b>${plan.months.length}</b> ${plan.months.length === 1 ? 'mes' : 'meses'} (${plan.months.map(m => monthName(m, true)).reverse().join(', ')}) · Prom. ingresos <b class="in">${money0(plan.avgIng)}</b> · Prom. gastos <b class="out">${money0(plan.avgGas)}</b><br>
           ${plan.factor < 1
             ? `<span class="warn">Ajuste sugerido (${pct((1 - plan.factor) * 100)} de recorte en promedio) para apuntar a ~10% de ahorro.</span>`
             : '<span class="in">Tu promedio histórico ya deja margen para ahorrar.</span>'}`
        : 'Todavía no tenés meses anteriores con datos. Podés cargar tus límites a mano o usar el mes actual.'}
      ${plan.hasMonthIncome ? `<br><span class="muted">Ingresos cargados en ${monthName(ym, true)}: <b>${money0(plan.refIncome)}</b></span>` : ''}
    </div>
    <div class="row" style="margin-bottom:8px;flex-wrap:wrap">
      <button class="btn sec small" id="bUse">Usar propuesta</button>
      ${plan.hasMonthIncome && plan.avgIng > 0 ? '<button class="btn sec small" id="bScale">Escalar a ingresos del mes</button>' : ''}
      <button class="btn sec small" id="bClear">Poner todo en 0</button>
    </div>
    <table class="bud"><tbody>${renderRows(plan.lines, id => budgetOf(id))}</tbody></table>
    <div class="card" style="margin-top:12px;padding:12px 14px;font-size:13.5px">
      <div class="row" style="justify-content:space-between"><span>Total presupuestado</span><b id="bTot" style="flex:none"></b></div>
      <div class="row muted" style="justify-content:space-between;margin-top:4px"><span>Disponible total (vs. gastado ${money0(spentNow)})</span><b id="bRem" style="flex:none"></b></div>
      <div class="row muted" style="justify-content:space-between;margin-top:4px"><span>Disponible por día (${daysLeft} días)</span><b id="bDay" style="flex:none"></b></div>
    </div>
    <button class="btn" id="bSave" style="margin-top:14px">Guardar presupuesto</button>`, (el, close) => {
    const syncSummary = () => {
      const tot = $$('input[data-id]', el).reduce((s, i) => s + (parseAmount(i.value) || 0), 0);
      const rem = tot - spentNow;
      const perD = daysLeft > 0 ? rem / daysLeft : 0;
      $('#bTot', el).textContent = money0(tot);
      const remEl = $('#bRem', el);
      remEl.textContent = money0(rem);
      remEl.className = rem < 0 ? 'out' : 'in';
      const dayEl = $('#bDay', el);
      dayEl.textContent = money0(perD);
      dayEl.className = perD < 0 ? 'out' : 'in';
    };
    const setVals = fn => {
      $$('input[data-id]', el).forEach(i => {
        const v = fn(i.dataset.id);
        i.value = v > 0 ? Math.round(v).toLocaleString('es-AR') : '';
      });
      syncSummary();
    };
    $$('input[data-id]', el).forEach(i => i.oninput = syncSummary);
    $('#bUse', el).onclick = () => setVals(id => plan.proposal[id] || 0);
    $('#bScale', el)?.addEventListener('click', () => {
      const ratio = plan.avgIng > 0 ? plan.refIncome / plan.avgIng : 1;
      setVals(id => Math.round(((plan.proposal[id] || 0) * ratio) / 1000) * 1000);
    });
    $('#bClear', el).onclick = () => setVals(() => 0);
    $('#bSave', el).onclick = () => {
      for (const i of $$('input[data-id]', el)) {
        const amount = Math.max(0, parseAmount(i.value) || 0);
        const ex = S.data.budgets.find(b => b.category_id === i.dataset.id);
        if (ex && +ex.amount === amount) continue;
        if (!ex && !amount) continue;
        put('budgets', { id: ex?.id || uuid(), category_id: i.dataset.id, amount, created_at: ex?.created_at || new Date().toISOString() }, { silent: true });
      }
      commit(); close(); toast('Presupuesto guardado');
    };
    syncSummary();
  });
}