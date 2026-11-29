/* PYM — Reports page (Secretariat only). Needs app.js + records.js. Load after analytics.js. */
(function () {
  const $ = id => document.getElementById(id);
  const E = s => escapeHtml(s);
  const css = `
  .rp-mode{display:flex;gap:4px;background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:4px;width:fit-content;max-width:100%;margin:0 0 14px}
  .rp-mode button{border:none;background:none;padding:9px 16px;font-size:12.5px;font-weight:700;color:var(--text-soft);border-radius:7px}
  .rp-mode button.on{background:var(--ink);color:#fff}
  .rp-switch{display:flex;align-items:flex-start;gap:12px;border:1.5px solid var(--border);border-radius:var(--radius);padding:14px 16px;margin:0 0 18px;background:var(--surface);cursor:pointer}
  .rp-switch input{width:20px;height:20px;accent-color:var(--emerald);margin-top:2px;flex:none}
  .rp-switch b{display:block;font-size:13.5px}
  .rp-switch small{color:var(--text-soft);font-size:12px}
  .rp-wrap{overflow:auto;max-height:70vh;border:1px solid var(--border);border-radius:var(--radius)}
  .rp-wrap table{border-collapse:separate;border-spacing:0;min-width:100%}
  .rp-wrap th{position:sticky;top:0;z-index:2}
  .rp-wrap td.c,.rp-wrap th.c{text-align:center;white-space:nowrap}
  .rp-wrap tfoot td{position:sticky;bottom:0;background:var(--surface-2);font-weight:800;border-top:2px solid var(--border-mid)}
  .rp-cat{background:var(--gold-pale)!important;color:var(--amber)!important}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const R = { cats: [], sel: new Set(), mode: 'month', excusedPresent: false, rows: [], meta: null, built: null, q: '' };
  const MIN = '2026-10-01';
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const pct = (a, b) => (b > 0 ? Math.round(a / b * 100) : 0);
  const cls = v => (v >= 80 ? 'hi' : v >= 50 ? 'mid' : 'lo');

  function build(page) {
    page.innerHTML = `
    <div class="card rec-card">
      <div class="card-header"><div>
        <h3><i class="fas fa-file-lines" style="color:var(--gold-mid);margin-right:8px"></i>Reports</h3>
        <p class="card-sub">Choose what to include, then generate a summary of all youth (leaders included)</p></div></div>

      <div class="rec-label"><span>Include in report <button type="button" class="rec-link" id="rpAll">Select all</button><button type="button" class="rec-link" id="rpNone">Clear</button></span><small id="rpCatCount">—</small></div>
      <div class="rec-chips" id="rpChips"><span class="coy-empty">Loading...</span></div>

      <div class="rec-label"><span>Period</span></div>
      <div class="rp-mode" id="rpMode">
        <button type="button" data-m="month" class="on">By month</button>
        <button type="button" data-m="day">Specific dates</button>
      </div>
      <div class="rec-filters" id="rpMonthBox">
        <div class="form-field"><label>Start month</label><input type="month" id="rpFromM" min="2026-10"/></div>
        <div class="form-field"><label>Until month</label><input type="month" id="rpToM" min="2026-10"/></div>
      </div>
      <div class="rec-filters hidden" id="rpDayBox">
        <div class="form-field"><label>From date</label><input type="date" id="rpFromD" min="${MIN}"/></div>
        <div class="form-field"><label>To date</label><input type="date" id="rpToD" min="${MIN}"/></div>
      </div>

      <label class="rp-switch"><input type="checkbox" id="rpExc"/>
        <span><b>Count Excused as Present</b><small>On: excused counts as present in the rate. Off: excused counts as absent.</small></span></label>

      <div class="rec-actions"><button type="button" class="auth-btn small" id="rpGo"><i class="fas fa-table"></i> Generate Report</button></div>
    </div>

    <div class="card hidden" id="rpResults">
      <div class="card-header"><div><h3>Summary</h3><p class="rec-summary-line" id="rpLine" style="margin:4px 0 0">—</p></div>
        <button type="button" class="rec-excel-btn" id="rpXl"><i class="fas fa-download"></i> Download Excel</button></div>
      <div class="rec-stats">
        <div class="rec-stat blue"><b id="rpSMem">0</b><span>Youth</span></div>
        <div class="rec-stat green"><b id="rpSP">0</b><span>Present</span></div>
        <div class="rec-stat red"><b id="rpSA">0</b><span>Absent</span></div>
        <div class="rec-stat amber"><b id="rpSX">0</b><span>Of which excused</span></div>
        <div class="rec-stat gold"><b id="rpSR">0%</b><span>Attendance rate</span></div>
      </div>
      <div class="rec-toolbar"><div class="rec-search"><i class="fas fa-search"></i><input type="text" id="rpQ" placeholder="Search name..." autocomplete="off"/></div></div>
      <div class="rp-wrap"><table class="data-table"><thead id="rpHead"></thead><tbody id="rpBody"></tbody><tfoot id="rpFoot"></tfoot></table></div>
    </div>`;

    page.querySelector('#rpChips').addEventListener('click', e => {
      const c = e.target.closest('.rec-chip'); if (!c) return;
      const id = c.dataset.id; R.sel.has(id) ? R.sel.delete(id) : R.sel.add(id); chips();
    });
    $('rpAll').onclick = () => { R.sel = new Set(R.cats.map(c => String(c.id))); chips(); };
    $('rpNone').onclick = () => { R.sel = new Set(); chips(); };
    $('rpMode').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      R.mode = b.dataset.m;
      $('rpMode').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      $('rpMonthBox').classList.toggle('hidden', R.mode !== 'month');
      $('rpDayBox').classList.toggle('hidden', R.mode !== 'day');
    });
    $('rpExc').addEventListener('change', e => { R.excusedPresent = e.target.checked; if (R.rows.length) render(); });
    $('rpGo').addEventListener('click', generate);
    $('rpXl').addEventListener('click', exportXl);
    $('rpQ').addEventListener('input', e => { R.q = e.target.value.trim().toLowerCase(); if (R.rows.length) render(); });

    const n = new Date(), m = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0');
    $('rpFromM').value = $('rpToM').value = m < '2026-10' ? '2026-10' : m;
    $('rpFromD').value = $('rpToD').value = ymd(n) < MIN ? MIN : ymd(n);
  }

  function chips() {
    $('rpChips').innerHTML = R.cats.length ? R.cats.map(c => `
      <button type="button" class="rec-chip ${R.sel.has(String(c.id)) ? 'active' : ''}" data-id="${c.id}"><i class="fas fa-check"></i>${E(c.name)}${Number(c.is_system) === 1 ? '<span class="rec-sys">Normal Serve</span>' : ''}</button>`).join('')
      : '<span class="coy-empty">No categories yet.</span>';
    $('rpCatCount').textContent = R.sel.size + ' of ' + R.cats.length + ' selected';
  }

  function range() {
    if (R.mode === 'month') {
      const a = $('rpFromM').value, b = $('rpToM').value;
      if (!a || !b) return null;
      const [by, bm] = b.split('-').map(Number);
      if (a > b) return { err: 'The start month must be before the end month.' };
      return { from: a + '-01', to: ymd(new Date(by, bm, 0)) };
    }
    const f = $('rpFromD').value, t = $('rpToD').value;
    if (!f || !t) return null;
    if (f > t) return { err: 'The start date must be before the end date.' };
    return { from: f, to: t };
  }

  async function generate() {
    if (!R.sel.size) { alert('Select at least one event or Normal Serve.'); return; }
    const r = range();
    if (!r) { alert('Please choose the period.'); return; }
    if (r.err) { alert(r.err); return; }
    const btn = $('rpGo'), o = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading...';
    const res = await recApi('get_records', { from: r.from, to: r.to, category_ids: [...R.sel], member_ids: [], scholar_types: ['none', 'shs', 'college'] });
    btn.disabled = false; btn.innerHTML = o;
    if (!res.success) { alert(res.message); return; }
    R.rows = res.data.rows;
    R.meta = { from: r.from < MIN ? MIN : r.from, to: r.to, cats: res.data.categories };
    $('rpResults').classList.remove('hidden');
    render();
    $('rpResults').scrollIntoView({ behavior: 'smooth' });
  }

  function compute() {
    const cats = R.meta.cats, ep = R.excusedPresent;
    const map = new Map();
    R.rows.forEach(r => {
      const k = r.member_id != null ? r.member_id : r.member;
      if (!map.has(k)) map.set(k, { name: r.member, slot: r.slot || '—', scholar: r.scholar, per: {}, p: 0, x: 0, t: 0 });
      const m = map.get(k);
      const isP = r.status === 'present' || (ep && r.status === 'excused');
      m.t++; if (isP) m.p++; if (r.status === 'excused') m.x++;
      const c = m.per[r.category] || (m.per[r.category] = { p: 0, t: 0 });
      c.t++; if (isP) c.p++;
    });
    const list = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
    list.forEach(m => { m.a = m.t - m.p; m.rate = pct(m.p, m.t); });
    const tot = list.reduce((s, m) => { s.p += m.p; s.t += m.t; s.x += m.x; return s; }, { p: 0, t: 0, x: 0 });
    const catTot = {}; cats.forEach(c => { catTot[c] = { p: 0, t: 0 }; });
    list.forEach(m => cats.forEach(c => { const v = m.per[c]; if (v) { catTot[c].p += v.p; catTot[c].t += v.t; } }));
    R.built = { list, tot, catTot, cats };
    return R.built;
  }

  function render() {
    const { list, tot, catTot, cats } = compute();
    const shown = list.filter(m => !R.q || m.name.toLowerCase().includes(R.q));
    $('rpLine').innerHTML = `<strong>${E(recRange(R.meta.from, R.meta.to))}</strong> · ${E(cats.join(', '))} · Excused counted as <strong>${R.excusedPresent ? 'Present' : 'Absent'}</strong>`;
    $('rpSMem').textContent = list.length.toLocaleString();
    $('rpSP').textContent = tot.p.toLocaleString();
    $('rpSA').textContent = (tot.t - tot.p).toLocaleString();
    $('rpSX').textContent = tot.x.toLocaleString();
    $('rpSR').textContent = pct(tot.p, tot.t) + '%';
    $('rpXl').disabled = !list.length;

    $('rpHead').innerHTML = '<tr><th>#</th><th>Name</th><th>Slot</th><th>Scholar</th>' +
      cats.map(c => `<th class="c rp-cat">${E(c)}</th>`).join('') +
      '<th class="c">Present</th><th class="c">Absent</th><th class="c">Excused</th><th class="c">Total</th><th class="c">Rate</th></tr>';
    $('rpBody').innerHTML = shown.length ? shown.map((m, i) => `<tr><td>${i + 1}</td><td><strong>${E(m.name)}</strong></td><td>${E(m.slot)}</td><td>${scholarBadge(m.scholar)}</td>` +
      cats.map(c => { const v = m.per[c]; return `<td class="c">${v ? v.p + ' / ' + v.t : '—'}</td>`; }).join('') +
      `<td class="c">${m.p}</td><td class="c">${m.a}</td><td class="c">${m.x}</td><td class="c">${m.t}</td><td class="c"><span class="rec-rate ${cls(m.rate)}">${m.rate}%</span></td></tr>`).join('')
      : `<tr><td colspan="${9 + cats.length}"><div class="rec-placeholder"><i class="fas fa-folder-open"></i>No records match.</div></td></tr>`;
    $('rpFoot').innerHTML = `<tr><td></td><td>TOTAL</td><td></td><td></td>` +
      cats.map(c => `<td class="c">${catTot[c].p} / ${catTot[c].t}</td>`).join('') +
      `<td class="c">${tot.p}</td><td class="c">${tot.t - tot.p}</td><td class="c">${tot.x}</td><td class="c">${tot.t}</td><td class="c">${pct(tot.p, tot.t)}%</td></tr>`;
  }

  async function exportXl() {
    if (!R.built || !R.built.list.length) { alert('There is nothing to export.'); return; }
    try { await window.pymLoadXLSX(); } catch (e) { alert('The Excel library could not be loaded. Check your internet connection and try again.'); return; }
    const { list, tot, catTot, cats } = R.built;
    const SCH = { none: 'Non Scholar', shs: 'Senior High School Scholar', college: 'College Scholar' };
    const aoa = [
      ['PYM ATTENDANCE REPORT'],
      ['Period', recRange(R.meta.from, R.meta.to)],
      ['Included', cats.join(', ')],
      ['Excused counted as', R.excusedPresent ? 'Present' : 'Absent'],
      ['Generated', new Date().toLocaleString('en-US')], [],
      ['#', 'Name', 'Slot', 'Scholar', ...cats, 'Present', 'Absent', 'Excused', 'Total', 'Rate %'],
      ...list.map((m, i) => [i + 1, m.name, m.slot, SCH[m.scholar] || SCH.none,
        ...cats.map(c => (m.per[c] ? m.per[c].p + ' / ' + m.per[c].t : '')), m.p, m.a, m.x, m.t, m.rate]),
      [],
      ['', 'TOTAL', '', '', ...cats.map(c => catTot[c].p + ' / ' + catTot[c].t), tot.p, tot.t - tot.p, tot.x, tot.t, pct(tot.p, tot.t)]
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const w = [];
    aoa.forEach(r => r.forEach((v, i) => { w[i] = Math.max(w[i] || 8, Math.min(String(v == null ? '' : v).length + 2, 40)); }));
    ws['!cols'] = w.map(x => ({ wch: x }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `PYM_Report_${R.meta.from}_to_${R.meta.to}.xlsx`);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const page = $('page-reports');
    if (!page) return;
    build(page);
    const nav = document.querySelector('.nav-item[data-page="reports"]');
    if (nav) nav.addEventListener('click', async () => {
      document.querySelector('.page-title').textContent = 'Reports';
      document.querySelector('.page-subtitle').textContent = 'Summary of attendance for all youth, leaders included';
      if (!R.cats.length) {
        const r = await recApi('get_record_categories');
        if (r.success) { R.cats = r.data; R.sel = new Set(R.cats.map(c => String(c.id))); }
        chips();
      }
    });
  });
})();
