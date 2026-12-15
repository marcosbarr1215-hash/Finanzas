const ESSENTIAL_CATS = new Set(['alquiler', 'servicios', 'supermercado', 'salud', 'transporte']);

function history(refYM, maxMonths = 6) {
  const months = [];
  for (let i = 1; i <= 24 && months.length < maxMonths; i++) {
    const m = addMonths(refYM, -i);
    if (txOfMonth(m).length) months.push(m);
  }
  const avgCat = {}; let ing = 0, gas = 0;
  for (const m of months) {
    const t = totals(m); ing += t.ing; gas += t.gas;
    for (const c of byCategory(m, 'gasto')) avgCat[c.id || ''] = (avgCat[c.id || ''] || 0) + c.total;
  }
  const n = months.length || 1;
  Object.keys(avgCat).forEach(k => avgCat[k] /= n);
  return { months, avgIng: ing / n, avgGas: gas / n, avgCat };
}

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

function proposeBudgets(refYM) {
  return buildBudgetAssistantPlan(refYM);
}

const budgetOf = catId => +(S.data.budgets.find(b => b.category_id === catId)?.amount || 0);

function budgetStatus(ym) {
  const spent = Object.fromEntries(byCategory(ym, 'gasto').map(c => [c.id || '', c.total]));
  const rows = cats('gasto').filter(c => !/^reserva/i.test(c.name)).map(c => ({ c, budget: budgetOf(c.id), spent: spent[c.id] || 0 }))
    .filter(r => r.budget > 0 || r.spent > 0)
    .map(r => ({ ...r, p: r.budget ? (r.spent / r.budget) * 100 : (r.spent ? Infinity : 0) }))
    .sort((a, b) => b.p - a.p);
  const totalBudget = rows.reduce((s, r) => s + r.budget, 0);
  const totalSpent = Object.values(spent).reduce((s, v) => s + v, 0);
  return { rows, totalBudget, totalSpent, alerts: rows.filter(r => r.budget > 0 && r.p >= 80) };
}

function perDay(ym) {
  const st = budgetStatus(ym), t = totals(ym);
  const isCur = ym === curYM();
  const left = isCur ? daysIn(ym) - Number(todayISO().slice(8)) + 1 : (ym > curYM() ? daysIn(ym) : 0);
  const base = st.totalBudget > 0 ? st.totalBudget : t.ing;
  const remaining = base - st.totalSpent;
  return { left, remaining, perDay: left > 0 ? remaining / left : 0, basis: st.totalBudget > 0 ? 'presupuesto' : 'ingresos' };
}

function alertsHTML(ym) {
  const { alerts } = budgetStatus(ym);
  return alerts.map(a => `<div class="alert ${a.p >= 100 ? 'x' : ''}">${a.p >= 100 ? '⛔' : '⚠️'} <b>${esc(a.c.name)}</b>: ${a.p >= 100 ? 'te pasaste del presupuesto' : 'llegaste al ' + pct(a.p)} (${money0(a.spent)} de ${money0(a.budget)})</div>`).join('');
}

function buildSpendingDiagnosis(ym) {
  const t = totals(ym);
  const tp = totals(addMonths(ym, -1));
  const h = history(ym, 6);
  const st = budgetStatus(ym);
  const catsNow = byCategory(ym, 'gasto');
  const catsPrev = Object.fromEntries(byCategory(addMonths(ym, -1), 'gasto').map(c => [c.id || '', c.total]));

  const items = [];

  for (const r of st.alerts) {
    const over = r.p >= 100;
    items.push({
      severity: over ? 'x' : 'w',
      score: over ? 1000 + r.p : 500 + r.p,
      title: over ? `Te pasaste en ${r.c.name}` : `${r.c.name} cerca del límite (${pct(r.p)})`,
      detail: over
        ? `Gastaste ${money0(r.spent)} sobre ${money0(r.budget)} (+${money0(r.spent - r.budget)}).`
        : `Llevás ${money0(r.spent)} de ${money0(r.budget)} (quedan ${money0(r.budget - r.spent)}).`,
    });
  }

  for (const c of catsNow) {
    const name = catName(c.id);
    const prevVal = catsPrev[c.id || ''] || 0;
    const avgVal = h.avgCat[c.id || ''] || 0;
    const baseRef = avgVal > 0 ? avgVal : prevVal;
    const diffRef = baseRef > 0 ? ((c.total - baseRef) / baseRef) * 100 : null;
    const diffPrev = prevVal > 0 ? ((c.total - prevVal) / prevVal) * 100 : null;
    const hasBud = budgetOf(c.id) > 0;

    if (!hasBud && diffRef !== null && diffRef >= 35 && c.total >= 5000) {
      items.push({
        severity: diffRef >= 70 ? 'x' : 'w',
        score: 300 + Math.min(200, diffRef),
        title: `Subió ${pct(diffRef)} en ${name}`,
        detail: `Gastaste ${money0(c.total)} (prom. ref. ${money0(baseRef)})${prevVal > 0 && diffPrev !== null ? ` · vs. mes ant.: ${diffPrev >= 0 ? '+' : ''}${pct(diffPrev)}` : ''}.`,
      });
    } else if (!hasBud && t.gas > 0 && (c.total / t.gas) >= 0.25 && !st.alerts.some(a => a.c.id === c.id)) {
      items.push({
        severity: 'w',
        score: 200 + (c.total / t.gas) * 100,
        title: `${name} concentra ${pct((c.total / t.gas) * 100)} del gasto`,
        detail: `Llevás ${money0(c.total)} sin tope presupuestado definido.`,
      });
    }
  }

  if (ym === curYM()) {
    const totalDays = daysIn(ym);
    const elapsed = Number(todayISO().slice(8));
    const timePct = (elapsed / totalDays) * 100;
    const refSpend = st.totalBudget > 0 ? st.totalBudget : t.ing;
    if (refSpend > 0) {
      const spendPct = (st.totalSpent / refSpend) * 100;
      if (spendPct - timePct >= 15 && elapsed >= 5) {
        items.push({
          severity: spendPct >= 100 ? 'x' : 'w',
          score: 150 + (spendPct - timePct),
          title: `Ritmo acelerado (${pct(spendPct)} usado en ${pct(timePct)} del mes)`,
          detail: `Vas día ${elapsed} de ${totalDays}: gastaste ${money0(st.totalSpent)} sobre ${money0(refSpend)} (${st.totalBudget > 0 ? 'presupuesto' : 'ingresos'}).`,
        });
      }
    }
  }

  if (t.ing > 0 && t.gas > t.ing) {
    items.push({
      severity: 'x',
      score: 900,
      title: 'Gastos reales superan los ingresos del mes',
      detail: `Gastaste ${money0(t.gas)} y te ingresaron ${money0(t.ing)} (balance ${money0(t.bal)}, sin contar reservas).`,
    });
  }

  items.sort((a, b) => b.score - a.score);

  const topCut = catsNow
    .map(c => {
      const prevVal = catsPrev[c.id || ''] || 0;
      const avgVal = h.avgCat[c.id || ''] || 0;
      const bud = budgetOf(c.id);
      const excessBud = bud > 0 ? Math.max(0, c.total - bud) : 0;
      const excessAvg = avgVal > 0 ? Math.max(0, c.total - avgVal) : 0;
      const priority = excessBud * 1.5 + excessAvg + (bud === 0 && avgVal === 0 ? c.total * 0.25 : 0);
      return {
        id: c.id,
        name: catName(c.id),
        color: catColor(c.id),
        spent: c.total,
        prev: prevVal,
        avg: avgVal,
        bud,
        priority,
        shareGas: t.gas > 0 ? (c.total / t.gas) * 100 : 0,
      };
    })
    .filter(x => x.priority > 0)
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 4);

  return {
    items,
    topCut,
    spendVsIncomePct: t.ing > 0 ? (t.gas / t.ing) * 100 : null,
    resNet: t.resNet,
    hasHistory: h.months.length > 0,
  };
}

function diagnosisHTML(ym) {
  const d = buildSpendingDiagnosis(ym);
  const alertsBlock = d.items.length
    ? `<div style="display:grid;gap:8px;margin-bottom:12px">${d.items.slice(0, 4).map(it => `<div class="alert ${it.severity === 'x' ? 'x' : ''}"><b>${esc(it.title)}</b><div style="font-size:13px;margin-top:2px;opacity:.92">${esc(it.detail)}</div></div>`).join('')}</div>`
    : `<div class="muted" style="font-size:13.5px;margin-bottom:10px">Sin desvíos críticos detectados este mes${d.resNet ? ` · reservas netas (${money0(d.resNet)}) excluidas del gasto real` : ''}.</div>`;

  const cutBlock = d.topCut.length
    ? `<div style="font-size:13px;color:var(--muted);margin-bottom:6px;font-weight:600">Dónde conviene frenar primero</div>
       <ul class="list">${d.topCut.map(x => {
         const refTxt = x.bud > 0
           ? `presup. ${money0(x.bud)}`
           : x.avg > 0
             ? `prom. ${money0(x.avg)}`
             : `${pct(x.shareGas)} del gasto`;
         return `<li class="tx" style="padding:8px 2px">
           <div class="ico" style="background:${x.color};width:30px;height:30px;border-radius:9px;font-size:13px">${esc(x.name[0])}</div>
           <div class="mid"><b>${esc(x.name)}</b><small>${refTxt}${x.prev > 0 ? ` · mes ant. ${money0(x.prev)}` : ''}</small></div>
           <div style="text-align:right"><b>${money0(x.spent)}</b><br><small class="muted">${pct(x.shareGas)} gasto</small></div>
         </li>`;
       }).join('')}</ul>`
    : '';

  const ratioNote = d.spendVsIncomePct !== null
    ? `<div class="muted" style="font-size:12.5px;margin-top:10px">Gasto real vs. ingresos del mes: <b>${pct(d.spendVsIncomePct)}</b>${d.resNet ? ` · Movimientos de reserva: <b>${money0(d.resNet)}</b> (no cuentan como gasto)` : ''}</div>`
    : '';

  return `<div class="card"><h2>Diagnóstico: en qué gastar menos</h2>${alertsBlock}${cutBlock}${ratioNote}</div>`;
}

function barHTML(r) {
  const w = r.budget ? Math.min(100, r.p) : 100;
  const cls = !r.budget ? 'w' : r.p >= 100 ? 'x' : r.p >= 80 ? 'w' : '';
  return `<div style="margin:12px 0">
    <div class="row" style="justify-content:space-between;font-size:14px;margin-bottom:5px">
      <span style="flex:1;display:flex;align-items:center;gap:6px"><span class="dot" style="background:${r.c.color}"></span><b>${esc(r.c.name)}</b></span>
      <span style="flex:none" class="${cls === 'x' ? 'out' : ''}">${money0(r.spent)} <span class="muted">/ ${r.budget ? money0(r.budget) : 'sin presupuesto'}</span></span></div>
    <div class="bar"><i class="${cls}" style="width:${w}%"></i></div>
    ${r.budget ? `<small class="muted">${r.p >= 100 ? `Excedido por ${money0(r.spent - r.budget)}` : `Quedan ${money0(r.budget - r.spent)} · ${pct(r.p)}`}</small>` : ''}</div>`;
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
            <input class="i" inputmode="numeric" data-id="${c.id}" value="${curB > 0 ? String(Math.round(curB)) : ''}" placeholder="0">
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
      <button type="button" class="btn sec small" id="bUse">Usar propuesta</button>
      ${plan.hasMonthIncome && plan.avgIng > 0 ? '<button type="button" class="btn sec small" id="bScale">Escalar a ingresos del mes</button>' : ''}
      <button type="button" class="btn sec small" id="bClear">Poner todo en 0</button>
    </div>
    <table class="bud"><tbody>${renderRows(plan.lines, id => budgetOf(id))}</tbody></table>
    <div class="card" style="margin-top:12px;padding:12px 14px;font-size:13.5px">
      <div class="row" style="justify-content:space-between"><span>Total presupuestado</span><b id="bTot" style="flex:none"></b></div>
      <div class="row muted" style="justify-content:space-between;margin-top:4px"><span>Disponible total (vs. gastado ${money0(spentNow)})</span><b id="bRem" style="flex:none"></b></div>
      <div class="row muted" style="justify-content:space-between;margin-top:4px"><span>Disponible por día (${daysLeft} días)</span><b id="bDay" style="flex:none"></b></div>
    </div>
    <button type="button" class="btn" id="bSave" style="margin-top:14px">Guardar presupuesto</button>`, (el, close) => {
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
      $$('input[data-id]', el).forEach(inp => {
        const v = Number(fn(inp.dataset.id)) || 0;
        inp.value = v > 0 ? String(Math.round(v)) : '';
      });
      syncSummary();
    };
    $$('input[data-id]', el).forEach(i => i.oninput = syncSummary);
    const bUseBtn = $('#bUse', el);
    const bClearBtn = $('#bClear', el);
    const bScaleBtn = $('#bScale', el);
    if (bUseBtn) bUseBtn.onclick = e => { e.preventDefault(); setVals(id => plan.proposal[id] || 0); };
    if (bScaleBtn) bScaleBtn.onclick = e => {
      e.preventDefault();
      const ratio = plan.avgIng > 0 ? plan.refIncome / plan.avgIng : 1;
      setVals(id => Math.round(((plan.proposal[id] || 0) * ratio) / 1000) * 1000);
    };
    if (bClearBtn) bClearBtn.onclick = e => { e.preventDefault(); setVals(() => 0); };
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

addView('budget', {
  label: 'Presupuesto', icon: '🎯', order: 30,
  render(main) {
    const ym = S.ui.month, st = budgetStatus(ym), pd = perDay(ym), t = totals(ym);
    const hasBudget = st.totalBudget > 0;
    main.innerHTML = `
      ${hasBudget ? '' : `<div class="card"><b>Armemos tu presupuesto</b><p class="muted" style="margin:6px 0 12px;font-size:14px">Calculo una propuesta por categoría con el promedio de tus últimos meses y lo que ganás. Después la ajustás.</p><div class="row"><button class="btn" id="bOpen1">Calcular propuesta</button><button class="btn sec" id="bImp">📥 Resumen MP</button></div></div>`}
      <div class="grid2">
        <div class="stat"><small>${pd.left > 0 ? `Por día (${pd.left} ${pd.left === 1 ? 'día' : 'días'})` : 'Te quedó'}</small><b class="${pd.remaining < 0 ? 'out' : 'in'}">${pd.left > 0 ? money0(pd.perDay) : money0(pd.remaining)}</b></div>
        <div class="stat"><small>Disponible de ${pd.basis}</small><b class="${pd.remaining < 0 ? 'out' : ''}">${money0(pd.remaining)}</b></div>
      </div>
      ${diagnosisHTML(ym)}
      <div class="card">
        <h2>Gastado vs. presupuestado (sin reservas)</h2>
        ${hasBudget ? `<div class="row" style="justify-content:space-between;font-size:14px"><span>Total</span><b style="flex:none">${money0(st.totalSpent)} / ${money0(st.totalBudget)}</b></div>
          <div class="bar" style="height:14px;margin-top:6px"><i class="${st.totalSpent >= st.totalBudget ? 'x' : st.totalSpent >= st.totalBudget * .8 ? 'w' : ''}" style="width:${Math.min(100, st.totalSpent / st.totalBudget * 100)}%"></i></div>` : ''}
        ${st.rows.length ? st.rows.map(barHTML).join('') : '<div class="empty">Sin gastos ni presupuesto este mes.</div>'}
      </div>
      ${hasBudget ? '<div class="row"><button class="btn sec" id="bOpen2">Ajustar presupuesto</button><button class="btn sec" id="bImp2">📥 Resumen MP</button></div>' : ''}
      <p class="muted" style="font-size:13px;text-align:center">Ingresos reales del mes: ${money0(t.ing)} · Flujo neto reservas: ${money0(t.resNet)}</p>`;
    $('#bOpen1', main)?.addEventListener('click', openBudgetEditor);
    $('#bOpen2', main)?.addEventListener('click', openBudgetEditor);
    $('#bImp', main)?.addEventListener('click', openImport);
    $('#bImp2', main)?.addEventListener('click', openImport);
  },
});

