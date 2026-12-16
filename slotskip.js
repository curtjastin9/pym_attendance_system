/* Admin Panel > Groups / Slots: "Cancelled Time Slots" table. Load after app.js. */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const post = async (a, p) => {
    try { const r = await fetch('api_bulk.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p || {}) }); return await r.json(); }
    catch (e) { return { success: false, message: 'Network error. Please check your connection.' }; }
  };
  let SLOTS = [];
  const fmt = d => { const [y, m, dd] = String(d).substring(0, 10).split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };

  async function load() {
    const tb = $('skipTableBody');
    if (!tb) return;
    const r = await post('list_skips');
    if (!r.success) { tb.innerHTML = `<tr><td colspan="5" class="empty-msg">${esc(r.message)}</td></tr>`; return; }
    if (!r.data.length) { tb.innerHTML = '<tr><td colspan="5" class="empty-msg">No cancelled time slots.</td></tr>'; return; }
    tb.innerHTML = r.data.map(x => `
      <tr>
        <td>${esc(DAYS[Number(x.dow)] || '')} — ${esc(x.slot_name || '')}</td>
        <td>${esc(fmt(x.cancel_date))}</td>
        <td>${esc(x.reason)}</td>
        <td>${esc(x.added_by || '—')}</td>
        <td><button class="table-btn del-btn" data-id="${x.id}" title="Remove (show in Attendance again)"><i class="fas fa-trash"></i></button></td>
      </tr>`).join('');
  }

  async function loadSlots() {
    const sel = $('skipSlot');
    if (!sel) return;
    const r = await (typeof apiCall === 'function' ? apiCall('get_slots') : { success: false });
    if (!r.success) return;
    SLOTS = r.data;
    const keep = sel.value;
    sel.innerHTML = '<option value="">— Select time slot —</option>' + SLOTS.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    sel.value = keep;
  }

  function mount() {
    const sec = $('admin-slots');
    if (!sec || $('skipCard')) return !!$('skipCard');
    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'skipCard';
    card.style.marginTop = '20px';
    card.innerHTML = `
      <div class="card-header">
        <div>
          <h3>Cancelled Time Slots</h3>
          <p class="card-sub">Remove a time slot for one date only. It will not show in Attendance on that date.</p>
        </div>
      </div>
      <form id="skipForm" class="data-form">
        <div class="form-row">
          <div class="form-field"><label>Time Slot</label><select id="skipSlot" required></select></div>
          <div class="form-field"><label>Date</label><input type="date" id="skipDate" required/></div>
        </div>
        <div class="form-row">
          <div class="form-field"><label>Reason</label><input type="text" id="skipReason" maxlength="255" required placeholder="e.g. No mass — typhoon"/></div>
        </div>
        <div class="form-actions"><button type="submit" class="auth-btn small"><i class="fas fa-ban"></i> Cancel This Slot</button></div>
      </form>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Slot</th><th>Date</th><th>Reason</th><th>Added by</th><th>Actions</th></tr></thead>
          <tbody id="skipTableBody"><tr><td colspan="5" class="empty-msg">Loading...</td></tr></tbody>
        </table>
      </div>`;
    sec.appendChild(card);

    $('skipForm').addEventListener('submit', async e => {
      e.preventDefault();
      const slot = $('skipSlot').value, date = $('skipDate').value, reason = $('skipReason').value.trim();
      if (!slot || !date || !reason) { alert('Please fill up the time slot, date and reason.'); return; }
      const s = SLOTS.find(x => String(x.id) === String(slot));
      if (s) {
        const [y, m, d] = date.split('-').map(Number);
        if (new Date(y, m - 1, d).getDay() !== Number(s.dow)) { alert(s.name + ' is not scheduled on that date. Please pick a ' + DAYS[Number(s.dow)] + '.'); return; }
      }
      const r = await post('add_skip', { slot_id: slot, cancel_date: date, reason });
      alert(r.message || (r.success ? 'Saved.' : 'Failed.'));
      if (r.success) { $('skipForm').reset(); load(); }
    });

    $('skipTableBody').addEventListener('click', async e => {
      const b = e.target.closest('.del-btn');
      if (!b) return;
      if (!confirm('Remove this cancellation? The slot will show in Attendance again on that date.')) return;
      const r = await post('delete_skip', { id: b.dataset.id });
      alert(r.message || (r.success ? 'Removed.' : 'Failed.'));
      if (r.success) load();
    });

    loadSlots(); load();
    return true;
  }

  document.addEventListener('DOMContentLoaded', () => {
    let n = 0;
    const t = setInterval(() => { if (mount() || ++n > 40) clearInterval(t); }, 250);
  });
  document.addEventListener('click', e => { if (e.target.closest('[data-admin-tab="admin-slots"]')) { loadSlots(); load(); } });
})();
