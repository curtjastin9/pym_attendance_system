/* "This event has attendees" checkbox (default ON). OFF = only servers appear in Attendance. Load after servers.js. */
(function () {
  const $ = id => document.getElementById(id);
  const post = async (a, p) => {
    try { const r = await fetch('api_bulk.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p || {}) }); return await r.json(); }
    catch (e) { return { success: false }; }
  };
  const flags = async () => { const r = await post('get_att_flags'); return new Set((r.success && Array.isArray(r.data) ? r.data : []).map(String)); };

  function mount(form) {
    const row = form && form.querySelector('.opt-row');
    if (!row || form.__att) return !!(form && form.__att);
    const box = document.createElement('div');
    box.className = 'srv-box';
    box.innerHTML = '<label class="srv-check"><input type="checkbox" class="att-on" checked/> <span>This event has attendees</span></label>';
    row.appendChild(box);
    const on = box.querySelector('input');
    form.__att = { get: () => (on.checked ? 1 : 0), set: v => { on.checked = !!v; } };
    form.addEventListener('reset', () => setTimeout(() => { on.checked = true; }, 0));
    return true;
  }

  let CUR = null;
  document.addEventListener('submit', e => { const f = e.target; CUR = f && f.__att ? f.__att.get() : null; }, true);

  document.addEventListener('click', async e => {
    const a = e.target.closest('#adminEventsTableBody .edit-btn[data-id]'), c = e.target.closest('.cat-ev-edit');
    const b = a || c;
    if (!b) return;
    const form = $(a ? 'adminEventForm' : 'categoryEventForm');
    if (!form || !form.__att) return;
    form.__att.set(1);
    const f = await flags();
    form.__att.set(f.has(String(b.dataset.id)) ? 0 : 1);
  });

  const _api = apiCall;
  apiCall = async function (action, payload) {
    const r = await _api(action, payload);
    try {
      if (action === 'save_category_event' && r && r.success && CUR !== null)
        await post('set_att_flag', { event_id: payload.id || 0, category_id: payload.category_id, title: payload.title, event_date: payload.event_date, value: CUR });
    } catch (e) {}
    return r;
  };

  if (typeof attApi === 'function') {
    const _att = attApi;
    attApi = async function (action, payload) {
      const r = await _att(action, payload);
      try {
        if (action === 'get_event_att' && r && r.success && Array.isArray(r.data) && (await flags()).has(String(payload.event_id)))
          r.data = r.data.filter(x => Number(x.is_server) === 1);
      } catch (e) {}
      return r;
    };
  }

  document.addEventListener('DOMContentLoaded', () => {
    let n = 0;
    const t = setInterval(() => {
      const a = mount($('adminEventForm')), c = mount($('categoryEventForm'));
      if ((a && c) || ++n > 40) clearInterval(t);
    }, 250);
  });
})();
