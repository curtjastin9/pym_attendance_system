/* PYM — Reports page (Secretariat only). Needs app.js + records.js. Load after analytics.js.
   v3: events are PILED — one row per event (e.g. "SET A - MISA DE GALLO") with all its dates as chips.
   Tick the row to select every date, or tap single date chips. Clean on PC and mobile. */
(function () {
  const $ = id => document.getElementById(id);
  const E = s => escapeHtml(s);

  /* shared polish stylesheet (loaded once) */
  if (!document.querySelector('link[href^="polish.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'polish.css?v=1';
    document.head.appendChild(l);
  }

  const css = `
  #page-reports{max-width:1240px}
  .rp-switch{display:flex;align-items:flex-start;gap:12px;border:1.5px solid var(--border);border-radius:var(--radius);padding:14px 16px;margin:0 0 16px;background:var(--surface);cursor:pointer}
  .rp-switch input{width:20px;height:20px;accent-color:var(--emerald);margin-top:2px;flex:none}
  .rp-switch b{display:block;font-size:13.5px}.rp-switch small{color:var(--text-soft);font-size:12px}
  .rp-wrap{overflow:auto;max-height:70vh;border:1px solid var(--border);border-radius:var(--radius);-webkit-overflow-scrolling:touch}
  .rp-wrap table{border-collapse:separate;border-spacing:0;min-width:100%}
  .rp-wrap th{position:sticky;top:0;z-index:2}
  .rp-wrap td.c,.rp-wrap th.c{text-align:center;white-space:nowrap}
  .rp-wrap tfoot td{position:sticky;bottom:0;background:var(--surface-2);font-weight:800;border-top:2px solid var(--border-mid)}
  .rp-wrap th:nth-child(1),.rp-wrap td:nth-child(1){min-width:44px;max-width:44px;position:sticky;left:0;z-index:3;background:var(--surface)}
  .rp-wrap th:nth-child(2),.rp-wrap td:nth-child(2){position:sticky;left:44px;z-index:3;background:var(--surface);box-shadow:2px 0 0 var(--border);white-space:nowrap}
  .rp-wrap thead th:nth-child(1),.rp-wrap thead th:nth-child(2){background:var(--surface-2);z-index:4}
  .rp-wrap tfoot td:nth-child(1),.rp-wrap tfoot td:nth-child(2){background:var(--surface-2)}
  .rp-ns{background:var(--gold-pale)!important;color:var(--amber)!important}
  .rp-ev{background:var(--sapphire-pale)!important;color:var(--sapphire)!important}

  .rp-box{border:1.5px solid var(--border);border-radius:var(--radius);padding:14px 16px;margin:0 0 12px;background:var(--surface);transition:border-color .15s,background .15s}
  .rp-box.on{border-color:var(--amber);background:#FFFBEB}
  .rp-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .rp-head h4{font-size:14px;font-weight:800;flex:1;min-width:160px;display:flex;align-items:center;gap:8px;cursor:pointer}
  .rp-head label.rp-chk{display:flex;align-items:center;gap:9px;font-size:14px;font-weight:800;flex:1;min-width:200px;cursor:pointer}
  .rp-head input[type=checkbox]{width:18px;height:18px;accent-color:var(--sapphire)}
  .rp-cnt{font-size:11px;font-weight:700;color:var(--text-soft);background:var(--bg);border:1px solid var(--border);border-radius:99px;padding:3px 11px;white-space:nowrap}
  .rp-tog{width:32px;height:32px;border:1.5px solid var(--border);border-radius:9px;background:var(--surface);color:var(--text-mid);flex:none}
  .rp-tog i{transition:transform .2s}
  .rp-box.min .rp-tog i{transform:rotate(-90deg)}
  .rp-box.min .rp-body{display:none}
  .rp-body{margin-top:12px}
  .rp-dates{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-top:12px}

  /* piled events: one row per event, dates as chips */
  .rp-evs{max-height:400px;overflow:auto;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface)}
  .rp-g{display:flex;align-items:flex-start;gap:12px;padding:12px 14px;border-bottom:1px solid var(--border);border-left:4px solid transparent}
  .rp-g:last-child{border-bottom:none}
  .rp-g.some{border-left-color:var(--sapphire-glow);background:var(--sapphire-pale)}
  .rp-g.all{border-left-color:var(--sapphire);background:#E4EEFF}
  .rp-g>input{width:19px;height:19px;accent-color:var(--sapphire);flex:none;margin-top:2px;cursor:pointer}
  .rp-gm{flex:1;min-width:0}
  .rp-gt{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13.5px;font-weight:800;color:var(--text-primary);cursor:pointer}
  .rp-gt em{font-style:normal;font-size:10.5px;font-weight:800;color:var(--text-soft);background:var(--bg);border:1px solid var(--border);border-radius:99px;padding:2px 9px}
  .rp-gs{font-size:11.5px;color:var(--text-soft);margin:2px 0 8px}
  .rp-dc{display:flex;flex-wrap:wrap;gap:6px}
  .rp-dchip{display:inline-flex;align-items:center;gap:6px;border:1.5px solid #DDD6FE;background:#EDE9FE;color:#5B21B6;font-size:12px;font-weight:700;padding:6px 12px;border-radius:99px;transition:all .15s;min-height:34px}
  .rp-dchip i{font-size:10px;width:0;opacity:0;transition:all .15s}
  .rp-dchip:hover{border-color:#8B5CF6}
  .rp-dchip.on{background:var(--sapphire);border-color:var(--sapphire);color:#fff;box-shadow:0 3px 10px rgba(37,99,235,.28)}
  .rp-dchip.on i{width:10px;opacity:1}
  .rp-dchip.past{background:#E2E8F0;border-color:#CBD5E1;color:#64748B}
  .rp-dchip.past.on{background:#475569;border-color:#475569;color:#fff}
  .rp-bdg{font-size:9.5px;font-weight:800;border-radius:99px;padding:2px 8px;text-transform:uppercase;letter-spacing:.3px}
  .rp-bdg.s{background:#D1FAE5;color:#047857}.rp-bdg.l{background:#FEF3C7;color:#92400E}
  .rp-sel{border:1.5px solid var(--border);border-radius:var(--radius-sm);padding:10px 30px 10px 12px;font-size:14px;background-color:var(--surface);outline:none;max-width:100%;min-height:44px}
  .rp-m{display:inline-block;min-width:24px;text-align:center;border-radius:6px;padding:2px 6px;font-size:11.5px;font-weight:800}
  .rp-m.P{background:var(--emerald-pale);color:var(--emerald)}.rp-m.A{background:var(--crimson-pale);color:var(--crimson)}.rp-m.E{background:var(--amber-pale);color:var(--amber)}
  .rp-r{font-size:9px;font-weight:800;margin-left:3px;vertical-align:super}
  .rp-r.L{color:#B45309}.rp-r.S{color:#047857}
  .rp-hd small{display:block;font-weight:600;text-transform:none;letter-spacing:0;opacity:.8}
  @media(max-width:640px){
    .rp-g{padding:12px 10px;gap:10px}
    .rp-dchip{padding:7px 12px;font-size:12.5px;min-height:38px}
    .rp-head .rec-link{min-height:34px}
    .rp-evs{max-height:none}
  }
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const MIN = '2026-10-01';
  const R = { cats: [], sys: null, nsOn: true, selEv: new Set(), minC: new Set(), excP: false, roleF: 'all', rows: [], built: null, meta: null, q: '', eq: '', loaded: false, gmap: {} };
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const pct = (a, b) => (b > 0 ? Math.round(a / b * 100) : 0);
  const cls = v => (v >= 80 ? 'hi' : v >= 50 ? 'mid' : 'lo');
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dow = d => DOW[new Date(d + 'T00:00:00').getDay()];
  const shortD = d => { const x = new Date(d + 'T00:00:00'); return x.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  const evCats = () => R.cats.filter(c => Number(c.is_system) !== 1);
  const allEvents = () => { const o = []; evCats().forEach(c => (c.events || []).forEach(e => o.push(Object.assign({ cat: c.name }, e)))); return o; };
  const dOf = ev => String(ev.event_date).substring(0, 10);
  const today = () => ymd(new Date());

  async function post(url, body) {
    try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); return await r.json(); }
    catch (e) { return { success: false, message: 'Network error. Please check your connection.' }; }
  }

  function build(page) {
    page.innerHTML = `
    <div class="card rec-card">
      <div class="card-header"><div>
        <h3><i class="fas fa-file-lines" style="color:var(--gold-mid);margin-right:8px"></i>Reports</h3>
        <p class="card-sub">Pick Normal Serve dates and/or events, then generate the summary (leaders, servers and participants included)</p></div></div>

      <div class="rp-box on" id="rpNsBox">
        <div class="rp-head"><label class="rp-chk"><input type="checkbox" id="rpNsOn" checked/> <i class="fas fa-church" style="color:var(--amber)"></i> Normal Serve <small style="font-weight:600;color:var(--text-soft)">(all slots, Saturday and Sunday)</small></label></div>
        <div class="rp-dates" id="rpNsDates">
          <div class="form-field"><label>Start date</label><input type="date" id="rpNsFrom" min="${MIN}"/></div>
          <div class="form-field"><label>End date</label><input type="date" id="rpNsTo" min="${MIN}"/></div>
        </div>
      </div>

      <div class="rec-label"><span>Events <button type="button" class="rec-link" id="rpEvAll">Select all events</button><button type="button" class="rec-link" id="rpEvNone">Clear</button></span><small id="rpEvCount">—</small></div>
      <div class="rec-search" style="margin-bottom:10px;max-width:420px"><i class="fas fa-search"></i><input type="text" id="rpEvQ" placeholder="Search an event title or date..." autocomplete="off" style="width:100%"/></div>
      <div id="rpCats"><span class="coy-empty">Loading categories...</span></div>

      <div class="rec-label" style="margin-top:6px"><span>Show</span></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:0 0 14px">
        <select id="rpRole" class="rp-sel" aria-label="Role filter">
          <option value="all">Everyone (leaders, servers, participants)</option>
          <option value="L">Leaders only</option>
          <option value="S">Servers only</option>
          <option value="P">Participants only</option>
        </select>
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
      <p class="rec-summary-line">Legend: <span class="rp-r L" style="vertical-align:baseline">L</span> = Leader of that event, <span class="rp-r S" style="vertical-align:baseline">S</span> = Server, no mark = Participant</p>
      <div class="rec-toolbar"><div class="rec-search"><i class="fas fa-search"></i><input type="text" id="rpQ" placeholder="Search name..." autocomplete="off"/></div></div>
      <div class="rp-wrap"><table class="data-table" data-mob="1"><thead id="rpHead"></thead><tbody id="rpBody"></tbody><tfoot id="rpFoot"></tfoot></table></div>
    </div>`;

    $('rpNsOn').addEventListener('change', e => { R.nsOn = e.target.checked; $('rpNsBox').classList.toggle('on', R.nsOn); $('rpNsDates').classList.toggle('hidden', !R.nsOn); });
    const cats = $('rpCats');
    cats.addEventListener('click', e => {
      const chip = e.target.closest('[data-ev]');
      if (chip) { const id = chip.dataset.ev; R.selEv.has(id) ? R.selEv.delete(id) : R.selEv.add(id); drawCats(); return; }
      const t = e.target.closest('[data-tog]');
      if (t) { const id = t.dataset.tog; R.minC.has(id) ? R.minC.delete(id) : R.minC.add(id); drawCats(); return; }
      const a = e.target.closest('[data-all]');
      if (a) { visibleOf(a.dataset.all).forEach(ev => R.selEv.add(String(ev.id))); drawCats(); return; }
      const n = e.target.closest('[data-none]');
      if (n) { visibleOf(n.dataset.none).forEach(ev => R.selEv.delete(String(ev.id))); drawCats(); return; }
      const gt = e.target.closest('[data-gtitle]');
      if (gt) toggleGroup(gt.dataset.gtitle);
    });
    cats.addEventListener('change', e => {
      const g = e.target.closest('input[data-grp]');
      if (g) toggleGroup(g.dataset.grp, g.checked);
    });
    $('rpEvAll').onclick = () => { allEvents().forEach(ev => R.selEv.add(String(ev.id))); drawCats(); };
    $('rpEvNone').onclick = () => { R.selEv = new Set(); drawCats(); };
    $('rpEvQ').addEventListener('input', e => { R.eq = e.target.value.trim().toLowerCase(); drawCats(); });
    $('rpRole').addEventListener('change', e => { R.roleF = e.target.value; });
    $('rpExc').addEventListener('change', e => { R.excP = e.target.checked; if (R.rows.length) render(); });
    $('rpGo').addEventListener('click', generate);
    $('rpXl').addEventListener('click', exportXl);
    $('rpQ').addEventListener('input', e => { R.q = e.target.value.trim().toLowerCase(); if (R.rows.length) render(); });

    const n = new Date(), t = ymd(n);
    $('rpNsFrom').value = MIN;
    $('rpNsTo').value = t < MIN ? MIN : t;
  }

  /* ---------- Piling: same title + time + location in a category = ONE row with many dates ---------- */
  function matchEvent(c, ev) {
    const q = (R.eq || '').split(' ').filter(Boolean);
    if (!q.length) return true;
    const d = dOf(ev);
    const h = (c.name + ' ' + ev.title + ' ' + d + ' ' + formatDate(d) + ' ' + (ev.location || '')).toLowerCase();
    return q.every(w => h.includes(w));
  }
  function groupsOf(c) {
    const map = new Map();
    (c.events || []).filter(ev => matchEvent(c, ev)).forEach(ev => {
      const k = [String(ev.title || '').trim().toLowerCase(), String(ev.event_time || '').slice(0, 5), String(ev.location || '').trim().toLowerCase()].join('|');
      if (!map.has(k)) map.set(k, { title: ev.title, time: ev.event_time, loc: ev.location, events: [] });
      map.get(k).events.push(ev);
    });
    const list = [...map.values()];
    list.forEach(g => g.events.sort((a, b) => dOf(a).localeCompare(dOf(b))));
    list.sort((a, b) => dOf(a.events[0]).localeCompare(dOf(b.events[0])) || String(a.time || '').localeCompare(String(b.time || '')) || a.title.localeCompare(b.title));
    return list;
  }
  function visibleOf(cid) {
    const c = R.cats.find(x => String(x.id) === String(cid));
    return c ? groupsOf(c).reduce((a, g) => a.concat(g.events), []) : [];
  }
  function toggleGroup(gid, force) {
    const g = R.gmap[gid]; if (!g) return;
    const all = g.every(id => R.selEv.has(id));
    const on = force === undefined ? !all : force;
    g.forEach(id => on ? R.selEv.add(id) : R.selEv.delete(id));
    drawCats();
  }

  function drawCats() {
    const cs = evCats();
    const total = allEvents().length;
    $('rpEvCount').textContent = R.selEv.size + ' of ' + total + ' date(s) selected';
    if (!cs.length) { $('rpCats').innerHTML = '<span class="coy-empty">No event categories yet. Add them in Admin Events.</span>'; return; }

    const keep = Array.from($('rpCats').querySelectorAll('.rp-evs')).map(x => x.scrollTop);
    R.gmap = {};
    const now = today();
    const searching = !!(R.eq || '').trim();
    const html = cs.map(c => {
      const groups = groupsOf(c), all = c.events || [];
      if (searching && !groups.length) return '';
      const n = all.filter(e => R.selEv.has(String(e.id))).length;
      const min = searching ? false : R.minC.has(String(c.id));
      const rows = groups.map((g, gi) => {
        const gid = c.id + ':' + gi;
        const ids = g.events.map(e => String(e.id));
        R.gmap[gid] = ids;
        const k = ids.filter(id => R.selEv.has(id)).length;
        const state = k === 0 ? '' : (k === ids.length ? 'all' : 'some');
        const sv = Math.max(0, ...g.events.map(e => (e.servers || []).length));
        const sub = [g.time ? formatTime(String(g.time).substring(0, 5)) : '', g.loc || ''].filter(Boolean).join(' · ');
        return `<div class="rp-g ${state}"><input type="checkbox" data-grp="${gid}" data-state="${state}" aria-label="Select all dates of ${E(g.title)}"${state === 'all' ? ' checked' : ''}/>
          <div class="rp-gm">
            <div class="rp-gt" data-gtitle="${gid}">${E(g.title)}${sv ? ` <span class="rp-bdg s">${sv} server(s)</span>` : ''}<em>${k} of ${ids.length} date${ids.length === 1 ? '' : 's'}</em></div>
            ${sub ? `<div class="rp-gs">${E(sub)}</div>` : '<div class="rp-gs"></div>'}
            <div class="rp-dc">${g.events.map(ev => {
              const d = dOf(ev), on = R.selEv.has(String(ev.id));
              return `<button type="button" class="rp-dchip${on ? ' on' : ''}${d < now ? ' past' : ''}" data-ev="${ev.id}" aria-pressed="${on}"><i class="fas fa-check"></i>${E(formatDate(d))}</button>`;
            }).join('')}</div>
          </div></div>`;
      }).join('');
      return `<div class="rp-box${n ? ' on' : ''}${min ? ' min' : ''}">
        <div class="rp-head"><h4 data-tog="${c.id}"><button type="button" class="rp-tog" data-tog="${c.id}" aria-label="Show / hide events"><i class="fas fa-chevron-down"></i></button><i class="fas fa-tag" style="color:var(--gold-mid)"></i> ${E(c.name)}</h4>
          <span class="rp-cnt">${n} of ${all.length} dates</span>
          <button type="button" class="rec-link" data-all="${c.id}">Select all</button><button type="button" class="rec-link" data-none="${c.id}">Clear</button></div>
        <div class="rp-body">${groups.length ? `<div class="rp-evs">${rows}</div>` : '<p class="empty-msg" style="padding:10px">No events in this category yet.</p>'}</div></div>`;
    }).join('') || '<p class="empty-msg">No event matches your search.</p>';
    $('rpCats').innerHTML = html;
    $('rpCats').querySelectorAll('.rp-evs').forEach((el, i) => { if (keep[i]) el.scrollTop = keep[i]; });
    $('rpCats').querySelectorAll('input[data-grp][data-state="some"]').forEach(i => { i.indeterminate = true; });
  }

  async function loadRoles(ids, nameToId) {
    const out = {};
    if (!ids.length) return out;
    const u = await post('api_eventleaders.php?action=users', {});
    const users = u.success ? u.data : [];
    const uname = {}; users.forEach(x => { uname[String(x.id)] = String(x.full_name || '').trim().toLowerCase(); });
    const res = await Promise.all(ids.map(id => post('api_eventleaders.php?action=get', { event_id: id })));
    ids.forEach((id, i) => {
      const L = new Set();
      const d = res[i].success ? res[i].data : { user_ids: [], youth_ids: [] };
      (d.youth_ids || []).forEach(y => L.add(String(y)));
      (d.user_ids || []).forEach(uid => { const m = nameToId[uname[String(uid)]]; if (m != null) L.add(String(m)); });
      out[String(id)] = L;
    });
    return out;
  }

  async function generate() {
    const evs = allEvents().filter(e => R.selEv.has(String(e.id)));
    if (!R.nsOn && !evs.length) { alert('Select Normal Serve or at least one event.'); return; }
    let from = null, to = null;
    const widen = (a, b) => { if (!from || a < from) from = a; if (!to || b > to) to = b; };
    if (R.nsOn) {
      const f = $('rpNsFrom').value, t = $('rpNsTo').value;
      if (!f || !t) { alert('Please choose the Normal Serve start and end date.'); return; }
      if (f > t) { alert('The Normal Serve start date must be before the end date.'); return; }
      widen(f, t);
    }
    evs.forEach(e => { const d = dOf(e); widen(d, d); });
    if (from < MIN) from = MIN;
    if (to < from) { alert('Attendance records start on October 2026.'); return; }
    const catIds = new Set();
    if (R.nsOn && R.sys) catIds.add(R.sys.id);
    evs.forEach(e => { const c = R.cats.find(x => x.name === e.cat); if (c) catIds.add(c.id); });

    const btn = $('rpGo'), o = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading...';
    const res = await recApi('get_records', { from, to, category_ids: [...catIds], member_ids: [], scholar_types: ['none', 'shs', 'college'] });
    if (!res.success) { btn.disabled = false; btn.innerHTML = o; alert(res.message); return; }

    const sysName = R.sys ? R.sys.name : null;
    const nsF = R.nsOn ? $('rpNsFrom').value : null, nsT = R.nsOn ? $('rpNsTo').value : null;
    const evByKey = new Map(evs.map(e => [dOf(e) + '|' + e.cat + '|' + e.title, e]));
    const rows = [], nameToId = {};
    res.data.rows.forEach(r => {
      nameToId[String(r.member).trim().toLowerCase()] = r.member_id;
      if (r.category === sysName) { if (R.nsOn && r.date >= nsF && r.date <= nsT) rows.push(Object.assign({ _col: 'S|' + r.date }, r)); return; }
      const e = evByKey.get(r.date + '|' + r.category + '|' + r.event);
      if (e) rows.push(Object.assign({ _col: 'E|' + e.id, _ev: e }, r));
    });

    const L = await loadRoles(evs.map(e => String(e.id)), nameToId);
    btn.disabled = false; btn.innerHTML = o;
    const roleOf = (r) => {
      if (!r._ev) return '';
      if ((L[String(r._ev.id)] || new Set()).has(String(r.member_id))) return 'L';
      if ((r._ev.servers || []).some(s => String(s.member_id) === String(r.member_id))) return 'S';
      return 'P';
    };
    rows.forEach(r => { r._role = roleOf(r); });
    R.rows = rows;
    R.meta = { from: nsF && R.nsOn ? (evs.length ? from : nsF) : from, to, nsOn: R.nsOn, nsF, nsT, evs, L };
    $('rpResults').classList.remove('hidden');
    render();
    $('rpResults').scrollIntoView({ behavior: 'smooth' });
  }

  function compute() {
    const ep = R.excP, rf = R.roleF;
    let rows = R.rows;
    if (rf !== 'all') rows = rows.filter(r => r._ev && r._role === rf);
    const colMap = new Map();
    rows.forEach(r => {
      if (colMap.has(r._col)) return;
      colMap.set(r._col, r._ev ? { k: r._col, ev: true, top: r._ev.cat, label: r._ev.title, sub: shortD(r.date), date: r.date }
                               : { k: r._col, ev: false, top: 'Normal Serve', label: shortD(r.date), sub: dow(r.date), date: r.date });
    });
    const cols = [...colMap.values()].sort((a, b) => a.date.localeCompare(b.date) || (a.ev - b.ev) || a.label.localeCompare(b.label));
    const mem = new Map(), RK = { P: 3, E: 2, A: 1 };
    rows.forEach(r => {
      const k = r.member_id != null ? r.member_id : r.member;
      if (!mem.has(k)) mem.set(k, { name: r.member, slot: r.slot || '—', scholar: r.scholar, cells: {} });
      const m = mem.get(k), s = r.status === 'present' ? 'P' : r.status === 'excused' ? 'E' : 'A';
      const cur = m.cells[r._col];
      if (!cur || RK[s] > RK[cur.s]) m.cells[r._col] = { s, role: r._role };
    });
    const list = [...mem.values()].sort((a, b) => a.name.localeCompare(b.name));
    const colTot = {}; cols.forEach(c => { colTot[c.k] = { p: 0, t: 0 }; });
    list.forEach(m => {
      m.p = 0; m.x = 0; m.t = 0;
      cols.forEach(c => {
        const v = m.cells[c.k]; if (!v) return;
        const isP = v.s === 'P' || (ep && v.s === 'E');
        m.t++; if (isP) m.p++; if (v.s === 'E') m.x++;
        colTot[c.k].t++; if (isP) colTot[c.k].p++;
      });
      m.a = m.t - m.p; m.rate = pct(m.p, m.t);
    });
    const tot = list.reduce((s, m) => { s.p += m.p; s.t += m.t; s.x += m.x; return s; }, { p: 0, t: 0, x: 0 });
    R.built = { list, cols, colTot, tot };
    return R.built;
  }

  function periodText() {
    const m = R.meta, parts = [];
    if (m.nsOn) parts.push('Normal Serve: ' + recRange(m.nsF, m.nsT));
    if (m.evs.length) parts.push(m.evs.length + ' event date(s)');
    return parts.join(' · ');
  }

  function render() {
    const { list, cols, colTot, tot } = compute();
    const shown = list.filter(m => !R.q || m.name.toLowerCase().includes(R.q));
    $('rpLine').innerHTML = `<strong>${E(periodText())}</strong> · Excused counted as <strong>${R.excP ? 'Present' : 'Absent'}</strong>`;
    $('rpSMem').textContent = list.length.toLocaleString();
    $('rpSP').textContent = tot.p.toLocaleString();
    $('rpSA').textContent = (tot.t - tot.p).toLocaleString();
    $('rpSX').textContent = tot.x.toLocaleString();
    $('rpSR').textContent = pct(tot.p, tot.t) + '%';
    $('rpXl').disabled = !list.length;

    $('rpHead').innerHTML = '<tr><th>#</th><th>Name</th><th>Slot</th><th>Scholar</th>' +
      cols.map(c => `<th class="c rp-hd ${c.ev ? 'rp-ev' : 'rp-ns'}">${E(c.label)}<small>${E(c.top + ' · ' + c.sub)}</small></th>`).join('') +
      '<th class="c">Present</th><th class="c">Absent</th><th class="c">Excused</th><th class="c">Total</th><th class="c">Rate</th></tr>';
    $('rpBody').innerHTML = shown.length ? shown.map((m, i) => `<tr><td>${i + 1}</td><td><strong>${E(m.name)}</strong></td><td>${E(m.slot)}</td><td>${scholarBadge(m.scholar)}</td>` +
      cols.map(c => { const v = m.cells[c.k]; return `<td class="c">${v ? `<span class="rp-m ${v.s}">${v.s}</span>${v.role === 'L' || v.role === 'S' ? `<span class="rp-r ${v.role}">${v.role}</span>` : ''}` : '—'}</td>`; }).join('') +
      `<td class="c">${m.p}</td><td class="c">${m.a}</td><td class="c">${m.x}</td><td class="c">${m.t}</td><td class="c"><span class="rec-rate ${cls(m.rate)}">${m.rate}%</span></td></tr>`).join('')
      : `<tr><td colspan="${9 + cols.length}"><div class="rec-placeholder"><i class="fas fa-folder-open"></i>No records match.</div></td></tr>`;
    $('rpFoot').innerHTML = `<tr><td></td><td>TOTAL</td><td></td><td></td>` +
      cols.map(c => `<td class="c">${colTot[c.k].p} / ${colTot[c.k].t}</td>`).join('') +
      `<td class="c">${tot.p}</td><td class="c">${tot.t - tot.p}</td><td class="c">${tot.x}</td><td class="c">${tot.t}</td><td class="c">${pct(tot.p, tot.t)}%</td></tr>`;
  }

  async function exportXl() {
    if (!R.built || !R.built.list.length) { alert('There is nothing to export.'); return; }
    try { await window.pymLoadXLSX(); } catch (e) { alert('The Excel library could not be loaded. Check your internet connection and try again.'); return; }
    const { list, cols, colTot, tot } = R.built;
    const SCH = { none: 'Non Scholar', shs: 'Senior High School Scholar', college: 'College Scholar' };
    const RN = { L: ' (L)', S: ' (S)' };
    const aoa = [
      ['PYM ATTENDANCE REPORT'],
      ['Included', periodText()],
      ['Show', { all: 'Everyone', L: 'Leaders only', S: 'Servers only', P: 'Participants only' }[R.roleF]],
      ['Excused counted as', R.excP ? 'Present' : 'Absent'],
      ['Legend', 'P Present, A Absent, E Excused. (L) = Leader of the event, (S) = Server'],
      ['Generated', new Date().toLocaleString('en-US')], [],
      ['', '', '', '', ...cols.map(c => c.top)],
      ['#', 'Name', 'Slot', 'Scholar', ...cols.map(c => c.label + ' · ' + c.sub), 'Present', 'Absent', 'Excused', 'Total', 'Rate %'],
      ...list.map((m, i) => [i + 1, m.name, m.slot, SCH[m.scholar] || SCH.none,
        ...cols.map(c => { const v = m.cells[c.k]; return v ? v.s + (RN[v.role] || '') : ''; }), m.p, m.a, m.x, m.t, m.rate]),
      [],
      ['', 'TOTAL', '', '', ...cols.map(c => colTot[c.k].p + ' / ' + colTot[c.k].t), tot.p, tot.t - tot.p, tot.x, tot.t, pct(tot.p, tot.t)]
    ];
    const mk = a => {
      const ws = XLSX.utils.aoa_to_sheet(a), w = [];
      a.forEach(r => r.forEach((v, i) => { w[i] = Math.max(w[i] || 8, Math.min(String(v == null ? '' : v).length + 2, 40)); }));
      ws['!cols'] = w.map(x => ({ wch: x })); return ws;
    };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, mk(aoa), 'Report');

    const m = R.meta;
    if (m.evs.length) {
      const byEv = {};
      R.rows.forEach(r => { if (!r._ev) return; (byEv[r._ev.id] = byEv[r._ev.id] || []).push(r); });
      const ra = [['EVENT ROLES'], [], ['Date', 'Category', 'Event', 'Leaders', 'Servers', 'Participants (count)']];
      m.evs.slice().sort((a, b) => dOf(a).localeCompare(dOf(b))).forEach(e => {
        const rs = byEv[e.id] || [];
        const nm = role => [...new Set(rs.filter(r => r._role === role).map(r => r.member))].sort().join(', ');
        ra.push([formatDate(dOf(e)), e.cat, e.title, nm('L'), nm('S'), new Set(rs.filter(r => r._role === 'P').map(r => r.member_id)).size]);
      });
      const wsr = mk(ra); wsr['!cols'] = [{ wch: 14 }, { wch: 20 }, { wch: 28 }, { wch: 40 }, { wch: 50 }, { wch: 20 }];
      XLSX.utils.book_append_sheet(wb, wsr, 'Event Roles');
    }
    XLSX.writeFile(wb, `PYM_Report_${(m.nsOn ? m.nsF : m.from)}_to_${(m.nsOn ? m.nsT : m.to)}.xlsx`);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const page = $('page-reports');
    if (!page) return;
    build(page);
    const nav = document.querySelector('.nav-item[data-page="reports"]');
    if (nav) nav.addEventListener('click', async () => {
      document.querySelector('.page-title').textContent = 'Reports';
      document.querySelector('.page-subtitle').textContent = 'Summary of Normal Serve and selected events';
      const r = await apiCall('get_categories');
      if (r.success) {
        R.cats = r.data;
        R.sys = r.data.find(c => Number(c.is_system) === 1) || null;
        R.selEv = new Set(Array.from(R.selEv).filter(id => allEvents().some(e => String(e.id) === id)));
      }
      drawCats();
    });
  });
})();
