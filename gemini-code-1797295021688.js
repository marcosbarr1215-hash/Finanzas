function buildSpendingDiagnosis(ym) {
  const t = totals(ym);
  const tp = totals(addMonths(ym, -1));
  const h = history(ym, 6);
  const st = budgetStatus(ym);
  const catsNow = byCategory(ym, 'gasto');
  const catsPrev = Object.fromEntries(byCategory(addMonths(ym, -1), 'gasto').map(c => [c.id || '', c.total]));

  const items = [];

  // 1. Alertas de presupuesto (80% / 100%+)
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

  // 2. Categorías sin presupuesto con gasto alto o suba fuerte vs mes anterior / promedio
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

  // 3. Ritmo del mes vs días transcurridos (solo mes actual)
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

  // 4. Gasto total superior a ingresos reales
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