/* PYM — Admin Panel → "Edit Normal Serve" tab (Secretariat only).
   Bulk add time slots, delete empty slots, clean all Normal Serve attendance.
   Talks to api_bulk.php (→ api_normalserve.php). Load LAST on index.php. */
(function () {
  const css = `
  .ns-sec{margin-bottom:22px}
  .ns-h{font-size:13.5px;font-weight:800;color:var(--text-primary);margin:0 0 6px;display:flex;align-items:center;gap:8px}
  .ns-note{font-size:12px;color:var(--text-soft);margin:0 0 12px;line-height:1.5}
  .ns-days,.ns-times{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
  .ns-day{border:1.5px solid var(--border);background:var(--surface);color:var(--text-mid);font-size:13px;font-weight:700;padding:9px 16px;border-radius:99px;min-height:40px}
  .ns-day.on{background:var(--sapphire-pale);border-color:var(--sapphire-glow);color:var(--sapphire)}
  .ns-add{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
  .ns-add input[type=time]{min-height:42px}
  .ns-add button{min-height:42px}
  .ns-chip{display:inline-flex;align-items:center;gap:6px;background:var(--amber-pale);border:1px solid #FCD34D;color:#92400E;font-size:12.5px;font-weight:700;padding:5px 7px 5px 12px;border-radius:99px}
  .ns-chip button{border:none;background:rgba(0,0,0,.08);width:20px;height:20px;border-radius:50%;font-size:11px;line-height:1;color:inherit}
  .ns-count{font-size:12.5px;font-weight:700;color:var(--text-soft);margin:2px 0 12px}
  .ns-danger{border:1.5px solid #FCA5A5;background:#FEF2F2;border-radius:var(--radius);padding:16px 18px}
  .ns-danger .ns-h{color:#991B1B}
  .ns-danger .ns-note{color:#B91C1C}
  .ns-dbtn{border:none;background:var(--crimson);color:#fff;font-size:13.5px;font-weight:800;padding:11px 18px;border-radius:var(--radius-sm);min-height:44px;display:inline-flex;align-items:center;gap:8px}
  .ns-dbtn:hover{background:#B91C1C}
  .ns-lock{color:var(--text-faint);font-size:11.5px;font-style:italic}
  .ns-chk{display:flex;align-items:flex-start;gap:10px;font-size:13px;font-weight:600;color:#991B1B;margin:0 0 14px;cursor:pointer;line-height:1.45}
  .ns-chk input{width:18px;height:18px;accent-color:var(--crimson);margin-top:1px;flex:none}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const $ = id => document.getElementById(id);
  const E = s => escapeHtml(s);
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  const api = async (action, payload) => {
    try {
      const r = await fetch('api_bulk.php?action=' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {}) });
      return await r.json();
    } catch (e) { return { success: false, message: 'Network error. Please check your connection.' }; }
  };
  const t12 = t => { const [h, m] = String(t).split(':'); const H = +h; return (H % 12 || 12) + ':' + m + ' ' + (H >= 12 ? 'PM' : 'AM'); };

  /* ---------- confirmation window (reuses the .yd-* look from adminevents.js) ---------- */
  function confirmBox(o) {
    return new Promise(resolve => {
      const back = document.createElement('div');
      back.className = 'yd-back';
      back.innerHTML =
        '<div class="yd-box" role="dialog" aria-modal="true"><div class="yd-pane"><div class="yd-body">' +
        '<div class="yd-head"><div class="yd-ic"><i class="fas ' + (o.icon || 'fa-triangle-exclamation') + '"></i></div>' +
        '<div><h4 class="yd-title">' + E(o.title) + '</h4><p class="yd-sub">' + E(o.sub || '') + '</p></div></div>' +
        (o.facts && o.facts.length ? '<ul class="yd-facts">' + o.facts.map(f => '<li><i class="fas ' + f[0] + '"></i><span>' + f[1] + '</span></li>').join('') + '</ul>' : '') +
        (o.checkbox ? '<label class="ns-chk"><input type="checkbox" class="ns-x"/><span>' + o.checkbox + '</span></label>' : '') +
        (o.word ? '<label class="yd-label" for="nsWord">Type <b>' + E(o.word) + '</b> to confirm</label><input id="nsWord" class="yd-input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="' + E(o.word) + '"/>' : '') +
        '</div><div class="yd-foot"><button type="button" class="cancel">Cancel</button><button type="button" class="go"' + (o.word ? ' disabled' : '') + '>' + (o.btn || 'Confirm') + '</button></div></div></div>';
      document.body.appendChild(back);
      const inp = back.querySelector('#nsWord'), go = back.querySelector('.go'), x = back.querySelector('.ns-x');
      const valid = () => !o.word || inp.value.trim().toUpperCase() === o.word;
      const done = v => { document.removeEventListener('keydown', onKey, true); back.remove(); resolve(v); };
      const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); done(null); }
        else if (e.key === 'Enter' && valid()) { e.preventDefault(); done({ checked: !!(x && x.checked) }); }
      };
      document.addEventListener('keydown', onKey, true);
      if (inp) { setTimeout(() => inp.focus(), 80); inp.addEventListener('input', () => { const v = valid(); go.disabled = !v; inp.classList.toggle('ok', v); }); }
      go.addEventListener('click', () => { if (valid()) done({ checked: !!(x && x.checked) }); });
      back.querySelector('.cancel').addEventListener('click', () => done(null));
      back.addEventListener('mousedown', e => { if (e.target === back) done(null); });
    });
  }

  /* ---------- state ---------- */
  const days = new Set([6, 0]);   // Saturday + Sunday by default
  const times = new Set(['19:00']);
  let SLOTS = [], ATT_TOTAL = 0;

  function drawPicker() {
    $('nsDays').innerHTML = DAY_ORDER.map(d => `<button type="button" class="ns-day${days.has(d) ? ' on' : ''}" data-d="${d}">${DAYS[d]}</button>`).join('');
    const arr = [...times].sort();
    $('nsTimes').innerHTML = arr.length
      ? arr.map(t => `<span class="ns-chip">${E(t12(t))}<button type="button" data-rm="${t}" aria-label="Remove">&times;</button></span>`).join('')
      : '<span class="coy-empty">No times added yet.</span>';
    const n = days.size * times.size;
    $('nsCount').textContent = n ? n + ' slot(s) will be created (existing ones are skipped).' : 'Pick at least one day and one time.';
    $('nsAddBtn').disabled = !n;
  }

  function drawSlots() {
    const tb = $('nsBody');
    tb.innerHTML = SLOTS.length ? SLOTS.map(s => {
      const used = Number(s.members) > 0 || Number(s.attendance) > 0;
      return `<tr>
        <td><span class="slot-dot" style="display:inline-block;background:${E(s.color)}"></span> <b>${E(s.name)}</b></td>
        <td>${s.leaders}</td><td>${s.members}</td><td>${s.attendance}</td>
        <td>${used
          ? '<span class="ns-lock"><i class="fas fa-lock"></i> In use</span>'
          : `<button class="table-btn delete-btn" data-del="${s.id}" data-name="${E(s.name)}" title="Delete empty slot"><i class="fas fa-trash"></i></button>`}</td></tr>`;
    }).join('') : '<tr><td colspan="5" class="empty-msg">No time slots yet. Add some above.</td></tr>';
    $('nsAttTotal').textContent = Number(ATT_TOTAL).toLocaleString();
  }

  async function load() {
    const r = await api('get_ns_slots');
    if (!r.success) { $('nsBody').innerHTML = `<tr><td colspan="5" class="empty-msg">${E(r.message)}</td></tr>`; return; }
    SLOTS = r.data.slots; ATT_TOTAL = r.data.attendance_total;
    drawSlots();
  }

  async function refreshApp() {
    try { ALL_SLOTS = []; } catch (_) {}
    try { if (typeof loadSlots === 'function') await loadSlots(true); } catch (_) {}
    try { if (typeof loadDashboardStats === 'function') loadDashboardStats(); } catch (_) {}
    await load();
  }

  /* ---------- build the tab ---------- */
  function mount(page, tabs) {
    const btn = document.createElement('button');
    btn.className = 'admin-tab';
    btn.dataset.adminTab = 'admin-normalserve';
    btn.innerHTML = '<i class="fas fa-sliders"></i> Edit Normal Serve';
    const anchor = tabs.querySelector('[data-admin-tab="admin-accounts"]');
    if (anchor) anchor.after(btn); else tabs.appendChild(btn);

    const sec = document.createElement('div');
    sec.className = 'admin-section';
    sec.id = 'admin-normalserve';
    sec.innerHTML = `
      <div class="card">
        <div class="card-header"><div><h3>Edit Normal Serve</h3>
          <p class="card-sub">Bulk add weekly time slots, remove empty ones, or clean all Normal Serve attendance</p></div></div>

        <div class="ns-sec">
          <p class="ns-h"><i class="fas fa-calendar-plus" style="color:var(--sapphire)"></i> Bulk add time slots</p>
          <p class="ns-note">Choose the days, then add every time. One slot is created for each day + time (for example Saturday and Sunday at 7:00 PM).</p>
          <div class="ns-days" id="nsDays"></div>
          <div class="ns-add">
            <input type="time" id="nsTime" value="19:00"/>
            <button type="button" class="cancel-btn" id="nsAddTime"><i class="fas fa-plus"></i> Add time</button>
            <button type="button" class="cancel-btn" id="nsHourly"><i class="fas fa-clock"></i> Hourly 7 AM – 7 PM</button>
            <button type="button" class="cancel-btn" id="nsClearTimes">Clear times</button>
          </div>
          <div class="ns-times" id="nsTimes"></div>
          <p class="ns-count" id="nsCount"></p>
          <button type="button" class="auth-btn small" id="nsAddBtn"><i class="fas fa-layer-group"></i> Add time slots</button>
        </div>

        <div class="ns-sec">
          <p class="ns-h"><i class="fas fa-table-list" style="color:var(--amber)"></i> Current time slots</p>
          <p class="ns-note">A slot can only be deleted while it has no members and no attendance.</p>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Slot</th><th>Leaders</th><th>Members</th><th>Attendance rows</th><th>Actions</th></tr></thead>
            <tbody id="nsBody"><tr><td colspan="5" class="empty-msg">Loading...</td></tr></tbody></table></div>
        </div>

        <div class="ns-danger">
          <p class="ns-h"><i class="fas fa-triangle-exclamation"></i> Clean Normal Serve</p>
          <p class="ns-note">Permanently deletes <b id="nsAttTotal">0</b> Normal Serve attendance record(s). Members, leaders, events and event attendance are not touched unless you tick the full reset below. This cannot be undone.</p>
          <button type="button" class="ns-dbtn" id="nsClean"><i class="fas fa-broom"></i> Clean Normal Serve</button>
        </div>
      </div>`;
    page.appendChild(sec);

    btn.addEventListener('click', () => {
      page.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
      page.querySelectorAll('.admin-section').forEach(x => x.classList.remove('active'));
      btn.classList.add('active'); sec.classList.add('active');
      drawPicker(); load();
    });

    $('nsDays').addEventListener('click', e => {
      const b = e.target.closest('[data-d]'); if (!b) return;
      const d = +b.dataset.d; days.has(d) ? days.delete(d) : days.add(d); drawPicker();
    });
    $('nsTimes').addEventListener('click', e => {
      const b = e.target.closest('[data-rm]'); if (b) { times.delete(b.dataset.rm); drawPicker(); }
    });
    $('nsAddTime').addEventListener('click', () => {
      const v = $('nsTime').value;
      if (!v) { alert('Choose a time first.'); return; }
      times.add(v.substring(0, 5)); drawPicker();
    });
    $('nsHourly').addEventListener('click', () => {
      for (let h = 7; h <= 19; h++) times.add(String(h).padStart(2, '0') + ':00');
      drawPicker();
    });
    $('nsClearTimes').addEventListener('click', () => { times.clear(); drawPicker(); });

    $('nsAddBtn').addEventListener('click', async () => {
      if (!days.size || !times.size) return;
      const n = days.size * times.size;
      const ok = await confirmBox({
        icon: 'fa-calendar-plus', title: 'Add ' + n + ' time slot' + (n === 1 ? '?' : 's?'),
        sub: [...days].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b)).map(d => DAYS[d]).join(', ') + ' at ' + [...times].sort().map(t12).join(', '),
        facts: [['fa-circle-check i-lock', 'Slots that already exist are skipped automatically.']],
        btn: '<i class="fas fa-plus"></i> Add'
      });
      if (!ok) return;
      const b = $('nsAddBtn'); b.disabled = true;
      const r = await api('bulk_add_slots', { days: [...days], times: [...times] });
      b.disabled = false;
      alert(r.message);
      if (r.success) await refreshApp();
    });

    $('nsBody').addEventListener('click', async e => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      const ok = await confirmBox({
        icon: 'fa-trash-can', title: 'Delete ' + b.dataset.name + '?',
        sub: 'This empty time slot will be removed, together with its leader assignments.',
        word: 'DELETE', btn: '<i class="fas fa-trash"></i> Delete'
      });
      if (!ok) return;
      const r = await api('delete_ns_slot', { id: b.dataset.del });
      alert(r.message);
      if (r.success) await refreshApp();
    });

    $('nsClean').addEventListener('click', async () => {
      const ok = await confirmBox({
        icon: 'fa-broom', title: 'Clean Normal Serve?',
        sub: 'All Normal Serve attendance will be permanently deleted.',
        facts: [
          ['fa-clipboard-list i-bin', '<b>' + Number(ATT_TOTAL).toLocaleString() + ' attendance record(s)</b> will be deleted forever.'],
          ['fa-user-check i-lock', 'Members, leaders and event attendance are kept (unless you tick full reset).']
        ],
        checkbox: '<b>Full reset:</b> also delete ALL time slots, leader assignments and slot history. Members become slot-less.',
        word: 'CLEAN', btn: '<i class="fas fa-broom"></i> Clean'
      });
      if (!ok) return;
      const b = $('nsClean'); b.disabled = true;
      const r = await api('clean_normal_serve', { confirm: 'CLEAN', delete_slots: ok.checked ? 1 : 0 });
      b.disabled = false;
      alert(r.message);
      if (r.success) await refreshApp();
    });

    drawPicker();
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
        if (!$('admin-normalserve')) mount(page, tabs);
      }
    }, 200);
  });
})();
