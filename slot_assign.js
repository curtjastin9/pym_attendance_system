/* Admin Panel → "Assigned Time Slot" tab (Secretariat only). Sits right after "Manage User Accounts".
   Talks to api_bulk.php (→ api_timeslot.php). */
(function () {
  const css = `
  .ts-stats{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 14px}
  .ts-stat{border:1.5px solid var(--border);border-radius:var(--radius-sm);padding:8px 14px;font-size:12px;font-weight:700;color:var(--text-soft);background:var(--surface)}
  .ts-stat b{display:block;font-size:20px;color:var(--text-primary);line-height:1.25}
  .ts-stat.ok b{color:var(--emerald)}.ts-stat.warn b{color:var(--amber)}
  .ts-views{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;border-bottom:1px solid var(--border);padding-bottom:12px}
  .ts-view{border:1.5px solid var(--border);background:var(--surface);color:var(--text-mid);border-radius:99px;padding:8px 14px;font-size:12.5px;font-weight:700;cursor:pointer}
  .ts-view.active{background:var(--sapphire);border-color:var(--sapphire);color:#fff}
  .ts-bar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
  .ts-bar input[type=text],.ts-bar select,.ts-field{padding:10px 12px;border:1.5px solid var(--border);border-radius:var(--radius-sm);font-size:13px;outline:none;background:#fff;color:var(--text-primary);max-width:100%}
  .ts-bar input[type=text]{flex:1;min-width:200px;max-width:340px}
  .ts-bar input[type=text]:focus,.ts-bar select:focus{border-color:var(--sapphire-glow);box-shadow:0 0 0 3px rgba(59,130,246,.10)}
  .ts-note{font-size:12px;color:var(--text-soft);margin:0 0 12px;line-height:1.5}
  .ts-count{font-size:12.5px;font-weight:700;color:var(--text-soft)}
  .ts-btn{border:1.5px solid var(--sapphire);background:var(--sapphire);color:#fff;border-radius:var(--radius-sm);padding:10px 16px;font-size:12.5px;font-weight:800;cursor:pointer}
  .ts-btn.danger{border-color:var(--crimson);background:var(--crimson)}
  .ts-btn.light{background:#fff;color:var(--sapphire)}
  .ts-btn:disabled{opacity:.45;cursor:not-allowed}
  .ts-un{background:var(--amber-pale);color:var(--amber)}
  .ts-tag{background:var(--violet-pale);color:var(--violet)}
  .ts-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin-bottom:14px}
  .ts-card{text-align:left;border:1.5px solid var(--border);border-left-width:5px;border-radius:var(--radius-sm);background:#fff;padding:12px 14px;cursor:pointer;font-size:13px;font-weight:800;color:var(--text-primary)}
  .ts-card small{display:block;font-weight:600;color:var(--text-soft);margin-top:2px}
  .ts-card.active{background:var(--sapphire-pale);border-color:var(--sapphire)}
  .ts-list{border:1.5px solid var(--border);border-radius:var(--radius-sm);max-height:380px;overflow-y:auto;background:#fff;margin-bottom:12px}
  .ts-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--border);font-size:13px;cursor:pointer}
  .ts-row:last-child{border-bottom:none}
  .ts-row:hover{background:var(--sapphire-pale)}
  .ts-row input{width:17px;height:17px;accent-color:var(--sapphire);flex:none}
  .ts-row .status-pill{margin-left:auto}
  .ts-reset{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
  .ts-box{border:1.5px solid var(--border);border-radius:var(--radius-sm);padding:16px;display:flex;flex-direction:column;gap:10px;background:#fff}
  .ts-box h4{font-size:14px;font-weight:800}
  .ts-box p{font-size:12px;color:var(--text-soft);line-height:1.5;flex:1}
  .ts-box .ts-field{width:100%}
  .ts-back{position:fixed;inset:0;z-index:9998;background:rgba(8,16,31,.6);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px}
  .ts-modal{background:#fff;border-radius:18px;width:100%;max-width:440px;max-height:92vh;max-height:92dvh;overflow:auto;padding:22px;box-shadow:0 24px 70px rgba(0,0,0,.4);border-top:4px solid var(--amber)}
  .ts-modal.danger{border-top-color:var(--crimson)}
  .ts-modal h4{font-family:'Plus Jakarta Sans',sans-serif;font-size:17px;font-weight:800;margin-bottom:10px}
  .ts-facts{background:var(--bg);border-radius:var(--radius-sm);padding:10px 14px;margin-bottom:10px;font-size:13px}
  .ts-facts div{display:flex;justify-content:space-between;gap:12px;padding:3px 0}
  .ts-facts b{text-align:right}
  .ts-modal p{font-size:12.5px;color:var(--text-soft);line-height:1.55;margin-bottom:10px}
  .ts-agree{display:flex;gap:9px;align-items:flex-start;font-size:13px;font-weight:700;margin-bottom:8px;cursor:pointer}
  .ts-agree input{width:18px;height:18px;flex:none}
  .ts-act{display:flex;gap:10px}
  .ts-act button{flex:1;min-height:46px}
  #admin-timeslot .card{overflow:hidden}
  @media (max-width:640px){
    .ts-bar input[type=text]{max-width:none;flex-basis:100%}
    .ts-bar select,.ts-bar .ts-btn{width:100%}
    .ts-view{flex:1 1 auto;min-height:42px}
  }`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const $ = id => document.getElementById(id);
  const E = s => escapeHtml(s);
  const DAY = d => Number(d) === 6 ? 'Saturday' : 'Sunday';

  let SLOTS = [], MEMBERS = [];
  let VIEW = 'all';
  const F = { q: '', filter: '' };            // All Time Slots
  let PER = null;                             // Per Time Slot: selected slot id
  const BULK = { slot: '', q: '', sel: new Set() };
  const ONE = { q: '', id: null, slot: '' };
  const RS = { member: '', slot: '' };

  async function api(action, payload) {
    try {
      const r = await fetch('api_bulk.php?action=' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {}) });
      return await r.json();
    } catch (e) { return { success: false, message: 'Network error. Please check your connection.' }; }
  }

  const slotById = id => SLOTS.find(s => String(s.id) === String(id));
  const memberById = id => MEMBERS.find(m => String(m.id) === String(id));
  const inSlot = id => MEMBERS.filter(m => String(m.slot_id) === String(id));
  const assigned = () => MEMBERS.filter(m => m.slot_id !== null);
  const unassigned = () => MEMBERS.filter(m => m.slot_id === null && !m.blocked); // can be bulk assigned
  const matches = (m, q) => !q || m.full_name.toLowerCase().includes(q.trim().toLowerCase());
  const slotOptions = (cur, first) => `<option value="">${first}</option>` + ['6', '0'].map(d => {
    const list = SLOTS.filter(s => String(s.dow) === d);
    return list.length ? `<optgroup label="${DAY(d)}">` + list.map(s => `<option value="${s.id}"${String(s.id) === String(cur) ? ' selected' : ''}>${E(s.name)}</option>`).join('') + '</optgroup>' : '';
  }).join('');

  function slotPill(m) {
    if (m.slot_id !== null) return `<span class="status-pill approved">${E(m.slot_name)}</span>`;
    return '<span class="status-pill ts-un">Unassigned</span>';
  }
  function notePills(m) {
    if (m.leader_of !== null) return `<span class="status-pill ts-tag">Slot Leader · ${E(m.leader_of)}</span>`;
    return m.blocked ? `<span class="status-pill ${m.blocked === 'Inactive' ? 'inactive' : 'ts-tag'}">${E(m.blocked)}</span>` : '';
  }
  function actionButtons(m) {
    const assign = m.blocked ? '' : `<button type="button" class="table-btn edit-btn" data-go="${m.id}" title="${m.slot_id === null ? 'Assign time slot' : 'Change time slot'}" aria-label="Assign time slot"><i class="fas fa-clock"></i></button> `;
    const reset = m.slot_id === null ? '' : `<button type="button" class="table-btn delete-btn" data-reset="${m.id}" title="Reset time slot" aria-label="Reset time slot"><i class="fas fa-rotate-left"></i></button>`;
    return assign + reset || '—';
  }
  function table(list, empty) {
    return `<div class="table-wrap"><table class="data-table stack">
      <thead><tr><th>Full Name</th><th>Time Slot</th><th>Note</th><th>Actions</th></tr></thead>
      <tbody>${list.length ? list.map(m => `<tr>
        <td data-label="Full Name">${E(m.full_name)}</td>
        <td data-label="Time Slot">${slotPill(m)}</td>
        <td data-label="Note">${notePills(m) || '—'}</td>
        <td data-label="Actions">${actionButtons(m)}</td></tr>`).join('') : `<tr><td colspan="4" class="empty-msg">${empty}</td></tr>`}
      </tbody></table></div>`;
  }

  /* ---------- Confirmation: nothing is saved until the user presses the confirm button ---------- */
  function confirmBox({ title, facts, note, button, danger, agree }) {
    return new Promise(resolve => {
      const back = document.createElement('div');
      back.className = 'ts-back';
      back.innerHTML = `<div class="ts-modal${danger ? ' danger' : ''}" role="alertdialog" aria-modal="true" aria-label="${E(title)}">
        <h4><i class="fas fa-triangle-exclamation"></i> ${E(title)}</h4>
        <div class="ts-facts">${facts.map(([k, v]) => `<div><span>${E(k)}</span><b>${E(v)}</b></div>`).join('')}</div>
        <p>${E(note)}</p>
        ${agree ? `<label class="ts-agree"><input type="checkbox"/> <span>${E(agree)}</span></label>` : ''}
        <div class="ts-act">
          <button type="button" class="ts-btn light" data-no>Cancel</button>
          <button type="button" class="ts-btn${danger ? ' danger' : ''}" data-yes${agree ? ' disabled' : ''}>${E(button)}</button>
        </div></div>`;
      document.body.appendChild(back);
      const yes = back.querySelector('[data-yes]'), no = back.querySelector('[data-no]');
      const close = ok => { document.removeEventListener('keydown', key); back.remove(); resolve(ok); };
      const key = e => { if (e.key === 'Escape') close(false); };
      document.addEventListener('keydown', key);
      back.addEventListener('click', e => { if (e.target === back) close(false); });
      no.addEventListener('click', () => close(false));
      yes.addEventListener('click', () => close(true));
      const box = back.querySelector('input');
      if (box) box.addEventListener('change', () => { yes.disabled = !box.checked; });
      no.focus(); // safe default: Enter cancels
    });
  }

  let saving = false;
  async function save(action, payload) {
    if (saving) return false;
    saving = true;
    const res = await api(action, Object.assign({ confirm: true }, payload));
    saving = false;
    alert(res.message);
    await load();
    // refresh the other pages that show time slots
    try { if (typeof loadYouth === 'function') loadYouth(); } catch (_) {}
    try { if (typeof loadDashboardStats === 'function') loadDashboardStats(); } catch (_) {}
    try { if (typeof loadSlots === 'function') { loadSlots(true); loadSlots(false); } } catch (_) {}
    return !!res.success;
  }

  async function assignBulk() {
    const slot = slotById(BULK.slot);
    const ids = Array.from(BULK.sel);
    if (!slot || !ids.length) return;
    const ok = await confirmBox({
      title: 'Confirm bulk assignment',
      facts: [['Youth members affected', ids.length], ['Time slot', slot.name]],
      note: 'Only members without a time slot are included. Existing assignments are not changed.',
      button: 'Yes, assign ' + ids.length
    });
    if (ok && await save('assign_time_slot', { mode: 'bulk', slot_id: slot.id, member_ids: ids })) { BULK.sel.clear(); draw(); }
  }

  async function assignOne() {
    const m = memberById(ONE.id), slot = slotById(ONE.slot);
    if (!m || !slot) return;
    const moving = m.slot_id !== null;
    const facts = [['Youth members affected', 1], ['Member', m.full_name]];
    if (moving) facts.push(['Current time slot', m.slot_name]);
    facts.push([moving ? 'New time slot' : 'Time slot', slot.name]);
    const ok = await confirmBox({
      title: moving ? 'Change this time slot?' : 'Confirm assignment',
      facts,
      note: moving ? 'This member already has a time slot and will be moved. Past attendance stays in the old slot.' : 'The member will appear in this slot across the system.',
      button: moving ? 'Yes, move' : 'Yes, assign'
    });
    if (ok && await save('assign_time_slot', { mode: 'single', slot_id: slot.id, member_ids: [m.id], from_slot_id: m.slot_id || 0 })) { ONE.slot = ''; draw(); }
  }

  async function reset(scope, id) {
    let facts, expected, extra = {}, agree = '';
    if (scope === 'single') {
      const m = memberById(id);
      if (!m || m.slot_id === null) return;
      expected = 1; extra = { member_id: m.id };
      facts = [['Youth members affected', 1], ['Member', m.full_name], ['Time slot', m.slot_name]];
    } else if (scope === 'slot') {
      const slot = slotById(id);
      if (!slot) return;
      expected = inSlot(id).length; extra = { slot_id: slot.id };
      facts = [['Youth members affected', expected], ['Time slot', slot.name]];
    } else {
      expected = assigned().length;
      facts = [['Youth members affected', expected], ['Time slot', 'All time slots']];
      agree = 'I understand that every youth member will become unassigned.';
    }
    if (!expected) { alert('Please note: there are no assigned members to reset.'); return; }
    const ok = await confirmBox({
      title: scope === 'all' ? 'Reset ALL time slots?' : 'Confirm time slot reset',
      facts, agree, danger: true,
      note: 'Only the time slot assignment is cleared. Accounts, personal information, slot leader roles and attendance records are kept.',
      button: 'Yes, reset ' + expected
    });
    if (ok) await save('reset_time_slot', Object.assign({ scope, expected }, extra));
  }

  /* ---------- Views ---------- */
  function viewAll() {
    $('tsBody').innerHTML = `
      <div class="ts-bar">
        <input type="text" id="tsAllQ" placeholder="Search name..." autocomplete="off" value="${E(F.q)}"/>
        <select id="tsAllF" aria-label="Filter">
          <option value="">All youth members</option>
          <option value="assigned">Assigned only</option>
          <option value="unassigned">Unassigned only</option>
          ${SLOTS.map(s => `<option value="${s.id}">${E(s.name)}</option>`).join('')}
        </select>
        <span class="ts-count" id="tsAllN"></span>
      </div><div id="tsAllT"></div>`;
    $('tsAllF').value = F.filter;
    const paint = () => {
      const list = MEMBERS.filter(m => matches(m, F.q) && (!F.filter
        || (F.filter === 'assigned' ? m.slot_id !== null : F.filter === 'unassigned' ? m.slot_id === null : String(m.slot_id) === F.filter)));
      $('tsAllN').textContent = list.length + ' member(s)';
      $('tsAllT').innerHTML = table(list, 'No youth members found.');
    };
    $('tsAllQ').addEventListener('input', e => { F.q = e.target.value; paint(); });
    $('tsAllF').addEventListener('change', e => { F.filter = e.target.value; paint(); });
    paint();
  }

  function viewSlot() {
    if (!slotById(PER)) PER = SLOTS.length ? SLOTS[0].id : null;
    const slot = slotById(PER);
    if (!slot) { $('tsBody').innerHTML = '<p class="empty-msg">No Saturday or Sunday time slots yet.</p>'; return; }
    const list = inSlot(PER);
    $('tsBody').innerHTML = `
      <div class="ts-cards">${SLOTS.map(s => `<button type="button" class="ts-card${String(s.id) === String(PER) ? ' active' : ''}" data-slot="${s.id}" style="border-left-color:${E(s.color)}">${E(s.name)}<small>${inSlot(s.id).length} member(s)</small></button>`).join('')}</div>
      <div class="ts-bar">
        <span class="ts-count">${E(slot.name)}: ${list.length} member(s)</span>
        <button type="button" class="ts-btn" data-add="${slot.id}"><i class="fas fa-user-plus"></i> Add unassigned members</button>
        <button type="button" class="ts-btn danger" data-reset-slot="${slot.id}"${list.length ? '' : ' disabled'}><i class="fas fa-rotate-left"></i> Reset this slot</button>
      </div>${table(list, 'No youth members in this time slot yet.')}`;
  }

  function viewBulk() {
    const pool = unassigned();
    const ids = new Set(pool.map(m => m.id));
    BULK.sel.forEach(id => { if (!ids.has(id)) BULK.sel.delete(id); });
    $('tsBody').innerHTML = `
      <p class="ts-note">Choose a time slot, then tick the members. Only active members <b>without</b> a time slot are listed, so no existing assignment is overwritten. Slot leaders and Commission On Youth members are not listed.</p>
      <div class="ts-bar">
        <select id="tsBulkS" aria-label="Time slot">${slotOptions(BULK.slot, '— Select time slot —')}</select>
        <input type="text" id="tsBulkQ" placeholder="Search name..." autocomplete="off" value="${E(BULK.q)}"/>
      </div>
      <div class="ts-bar">
        <button type="button" class="ts-btn light" id="tsBulkAll">Select all shown</button>
        <button type="button" class="ts-btn light" id="tsBulkNone">Clear</button>
        <span class="ts-count" id="tsBulkN"></span>
      </div>
      <div class="ts-list" id="tsBulkL"></div>
      <div class="ts-bar"><button type="button" class="ts-btn" id="tsBulkGo"><i class="fas fa-check"></i> Assign selected</button></div>`;
    const shown = () => pool.filter(m => matches(m, BULK.q));
    const count = () => {
      $('tsBulkN').textContent = BULK.sel.size + ' selected of ' + pool.length + ' unassigned';
      $('tsBulkGo').disabled = !BULK.sel.size || !BULK.slot;
    };
    const paint = () => {
      const list = shown();
      $('tsBulkL').innerHTML = list.length
        ? list.map(m => `<label class="ts-row"><input type="checkbox" value="${m.id}"${BULK.sel.has(m.id) ? ' checked' : ''}/> <span>${E(m.full_name)}</span><span class="status-pill ts-un">Unassigned</span></label>`).join('')
        : `<p class="empty-msg">${pool.length ? 'No name matches your search.' : 'Every eligible youth member already has a time slot.'}</p>`;
      count();
    };
    $('tsBulkS').addEventListener('change', e => { BULK.slot = e.target.value; count(); });
    $('tsBulkQ').addEventListener('input', e => { BULK.q = e.target.value; paint(); });
    $('tsBulkAll').addEventListener('click', () => { shown().forEach(m => BULK.sel.add(m.id)); paint(); });
    $('tsBulkNone').addEventListener('click', () => { BULK.sel.clear(); paint(); });
    $('tsBulkL').addEventListener('change', e => {
      const id = Number(e.target.value);
      if (e.target.checked) BULK.sel.add(id); else BULK.sel.delete(id);
      count();
    });
    $('tsBulkGo').addEventListener('click', assignBulk);
    paint();
  }

  function viewOne() {
    $('tsBody').innerHTML = `
      <p class="ts-note">Search a youth member, select them, then choose their time slot.</p>
      <div class="ts-bar"><input type="text" id="tsOneQ" placeholder="Search name..." autocomplete="off" value="${E(ONE.q)}"/></div>
      <div class="ts-list" id="tsOneL"></div><div id="tsOneP"></div>`;
    const panel = () => {
      const m = memberById(ONE.id);
      if (!m || m.blocked) { $('tsOneP').innerHTML = ''; return; }
      $('tsOneP').innerHTML = `
        <div class="ts-bar"><span class="ts-count">${E(m.full_name)}</span> ${slotPill(m)}</div>
        <div class="ts-bar">
          <select id="tsOneS" aria-label="Time slot">${slotOptions(ONE.slot, '— Select time slot —')}</select>
          <button type="button" class="ts-btn" id="tsOneGo"><i class="fas fa-check"></i> ${m.slot_id === null ? 'Assign' : 'Change slot'}</button>
          ${m.slot_id === null ? '' : `<button type="button" class="ts-btn danger" data-reset="${m.id}"><i class="fas fa-rotate-left"></i> Reset</button>`}
        </div>`;
      const check = () => { $('tsOneGo').disabled = !ONE.slot || String(ONE.slot) === String(m.slot_id); };
      $('tsOneS').addEventListener('change', e => { ONE.slot = e.target.value; check(); });
      $('tsOneGo').addEventListener('click', assignOne);
      check();
    };
    const paint = () => {
      const list = MEMBERS.filter(m => matches(m, ONE.q));
      $('tsOneL').innerHTML = list.length
        ? list.map(m => `<label class="ts-row"><input type="radio" name="tsOne" value="${m.id}"${m.id === ONE.id ? ' checked' : ''}${m.blocked ? ' disabled' : ''}/> <span>${E(m.full_name)}${m.blocked ? ` <small>(${E(m.blocked)})</small>` : ''}</span>${slotPill(m)}</label>`).join('')
        : '<p class="empty-msg">No youth members found.</p>';
    };
    $('tsOneQ').addEventListener('input', e => { ONE.q = e.target.value; paint(); });
    $('tsOneL').addEventListener('change', e => { ONE.id = Number(e.target.value); ONE.slot = ''; panel(); });
    paint(); panel();
  }

  function viewReset() {
    const list = assigned();
    if (!list.some(m => String(m.id) === RS.member)) RS.member = '';
    $('tsBody').innerHTML = `
      <p class="ts-note">Resetting only clears the time slot. Accounts, personal information and attendance records are never deleted.</p>
      <div class="ts-reset">
        <div class="ts-box">
          <h4><i class="fas fa-user"></i> Single</h4>
          <p>Reset one youth member.</p>
          <input type="text" class="ts-field" id="tsRsQ" placeholder="Search name..." autocomplete="off"/>
          <select class="ts-field" id="tsRsM" aria-label="Youth member"></select>
          <button type="button" class="ts-btn danger" id="tsRsOne">Reset member</button>
        </div>
        <div class="ts-box">
          <h4><i class="fas fa-clock"></i> Per Time Slot</h4>
          <p>Reset everyone assigned to one time slot.</p>
          <select class="ts-field" id="tsRsS" aria-label="Time slot">${slotOptions(RS.slot, '— Select time slot —')}</select>
          <span class="ts-count" id="tsRsSN"></span>
          <button type="button" class="ts-btn danger" id="tsRsSlot">Reset this slot</button>
        </div>
        <div class="ts-box">
          <h4><i class="fas fa-users"></i> All</h4>
          <p>Reset every youth member's time slot.</p>
          <span class="ts-count">${list.length} member(s) currently assigned</span>
          <button type="button" class="ts-btn danger" id="tsRsAll"${list.length ? '' : ' disabled'}>Reset ALL time slots</button>
        </div>
      </div>`;
    const members = () => {
      const q = $('tsRsQ').value;
      const found = list.filter(m => matches(m, q));
      $('tsRsM').innerHTML = `<option value="">— Select member (${found.length}) —</option>` + found.map(m => `<option value="${m.id}">${E(m.full_name)} · ${E(m.slot_name)}</option>`).join('');
      if (found.some(m => String(m.id) === RS.member)) $('tsRsM').value = RS.member; else RS.member = '';
      $('tsRsOne').disabled = !RS.member;
    };
    const slot = () => {
      const n = RS.slot ? inSlot(RS.slot).length : 0;
      $('tsRsSN').textContent = RS.slot ? n + ' member(s) assigned' : '';
      $('tsRsSlot').disabled = !n;
    };
    $('tsRsQ').addEventListener('input', members);
    $('tsRsM').addEventListener('change', e => { RS.member = e.target.value; $('tsRsOne').disabled = !RS.member; });
    $('tsRsS').addEventListener('change', e => { RS.slot = e.target.value; slot(); });
    $('tsRsOne').addEventListener('click', () => reset('single', RS.member));
    $('tsRsSlot').addEventListener('click', () => reset('slot', RS.slot));
    $('tsRsAll').addEventListener('click', () => reset('all'));
    members(); slot();
  }

  const VIEWS = { all: viewAll, slot: viewSlot, bulk: viewBulk, one: viewOne, reset: viewReset };

  function draw() {
    $('tsStats').innerHTML = `
      <div class="ts-stat">Youth members<b>${MEMBERS.length}</b></div>
      <div class="ts-stat ok">Assigned<b>${assigned().length}</b></div>
      <div class="ts-stat warn">Unassigned<b>${MEMBERS.length - assigned().length}</b></div>`;
    document.querySelectorAll('.ts-view').forEach(b => b.classList.toggle('active', b.dataset.view === VIEW));
    VIEWS[VIEW]();
  }

  async function load() {
    const res = await api('get_slot_assignments');
    if (!res.success) { $('tsBody').innerHTML = `<p class="empty-msg">${E(res.message)}</p>`; return; }
    SLOTS = res.data.slots; MEMBERS = res.data.members;
    draw();
  }

  function mount(page, tabs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'admin-tab';
    btn.dataset.adminTab = 'admin-timeslot';
    btn.innerHTML = '<i class="fas fa-user-clock"></i> Assigned Time Slot';
    const accounts = tabs.querySelector('[data-admin-tab="admin-accounts"]');
    if (accounts) accounts.after(btn); else tabs.appendChild(btn);

    const sec = document.createElement('div');
    sec.className = 'admin-section';
    sec.id = 'admin-timeslot';
    sec.innerHTML = `
      <div class="card">
        <div class="card-header"><div>
          <h3>Assigned Time Slot</h3>
          <p class="card-sub">Assign or reset the Saturday and Sunday time slots of youth members</p>
        </div></div>
        <div class="ts-stats" id="tsStats"></div>
        <div class="ts-views">
          <button type="button" class="ts-view" data-view="all">All Time Slots</button>
          <button type="button" class="ts-view" data-view="slot">Per Time Slot</button>
          <button type="button" class="ts-view" data-view="bulk">Bulk Assign</button>
          <button type="button" class="ts-view" data-view="one">Individual Assign</button>
          <button type="button" class="ts-view" data-view="reset">Reset Youths' Time Slots</button>
        </div>
        <div id="tsBody"><p class="empty-msg">Loading...</p></div>
      </div>`;
    page.appendChild(sec);

    btn.addEventListener('click', () => {
      page.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
      page.querySelectorAll('.admin-section').forEach(x => x.classList.remove('active'));
      btn.classList.add('active'); sec.classList.add('active');
      load();
    });

    sec.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.view) { VIEW = b.dataset.view; draw(); }
      else if (b.dataset.slot) { PER = b.dataset.slot; draw(); }
      else if (b.dataset.add) { VIEW = 'bulk'; BULK.slot = b.dataset.add; draw(); }
      else if (b.dataset.resetSlot) reset('slot', b.dataset.resetSlot);
      else if (b.dataset.reset) reset('single', b.dataset.reset);
      else if (b.dataset.go) { const m = memberById(b.dataset.go); VIEW = 'one'; ONE.id = m.id; ONE.q = m.full_name; ONE.slot = ''; draw(); }
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const page = $('page-admin');
    if (!page || typeof apiCall !== 'function') return;
    const s = await apiCall('check_session');
    if (!(s.success && s.data.role === 'secretariat')) return;
    const tabs = page.querySelector('.admin-tabs-wrap');
    if (!tabs) return;
    // wait (max ~4s) for the "Manage User Accounts" tab so ours lands right after it
    let tries = 0;
    const wait = setInterval(() => {
      if (tabs.querySelector('[data-admin-tab="admin-accounts"]') || ++tries > 20) {
        clearInterval(wait);
        mount(page, tabs);
      }
    }, 200);
  });
})();
