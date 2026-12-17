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

  const leaders = async eid => { const r = await post('get_event_roles', { event_id: eid }); return new Set((r.success && Array.isArray(r.data) ? r.data : []).map(Number)); };

  if (typeof attApi === 'function') {
    const _att = attApi;
    attApi = async function (action, payload) {
      const r = await _att(action, payload);
      try {
        if (action === 'get_event_att' && r && r.success && Array.isArray(r.data)) {
          const eid = String(payload.event_id);
          const [off, lead] = await Promise.all([flags(), leaders(eid)]);
          const noAtt = off.has(eid);
          r.data.forEach(x => {
            x.is_leader = lead.has(Number(x.member_id)) ? 1 : 0;
            x.is_vol = (noAtt && !x.is_leader && Number(x.is_server) !== 1 && (x.status === 'present' || x.status === 'excused')) ? 1 : 0;
          });
          if (noAtt) r.data = r.data.filter(x => x.is_leader || Number(x.is_server) === 1 || x.is_vol);
        }
      } catch (e) {}
      return r;
    };
  }

  /* Leaders first, then servers, then volunteers, then attendees */
  const H = (t, g) => `<tr class="att-group" data-g="${g}"><td colspan="5">${t}</td></tr>`;
  attEventRowsHtml = function (data) {
    const L = data.filter(r => Number(r.is_leader) === 1);
    const S = data.filter(r => Number(r.is_leader) !== 1 && Number(r.is_server) === 1);
    const V = data.filter(r => Number(r.is_leader) !== 1 && Number(r.is_server) !== 1 && Number(r.is_vol) === 1);
    const A = data.filter(r => Number(r.is_leader) !== 1 && Number(r.is_server) !== 1 && Number(r.is_vol) !== 1);
    if (!L.length && !S.length && !V.length) return A.map(attRowHtml).join('');
    const sec = (rows, t, g) => rows.length ? H(t + ' (' + rows.length + ')', g) + rows.map(attRowHtml).join('') : '';
    return sec(L, 'Leaders', 'lead') + sec(S, 'Servers', 'srv') + sec(V, 'Volunteers', 'vol') + sec(A, 'Attendees', 'att');
  };

  /* Insert volunteer (event) — same as Normal Serve */
  function mountVolunteer() {
    const qa = document.querySelector('#eventAttPanel .att-quick-actions');
    if (!qa || $('evVisInput')) return !!$('evVisInput');
    const box = document.createElement('div');
    box.className = 'vis-box';
    box.innerHTML = '<div class="vis-search"><i class="fas fa-user-plus"></i><input type="text" id="evVisInput" placeholder="Insert volunteer — pick from youth members..." autocomplete="off"/><div id="evVisList" class="vis-list hidden"></div></div>';
    qa.after(box);
    const inp = $('evVisInput'), list = $('evVisList');
    let t = null;
    inp.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        if (typeof CURRENT_EVENT_ID === 'undefined' || !CURRENT_EVENT_ID) { alert('Please open an event first.'); return; }
        const tb = $('evAttTableBody');
        const exclude = tb ? [...tb.querySelectorAll('tr[data-member-id]')].map(r => Number(r.dataset.memberId)) : [];
        const r = await post('get_event_search', { event_id: CURRENT_EVENT_ID, q: inp.value.trim(), exclude });
        list.innerHTML = r.success && r.data && r.data.length
          ? r.data.map(m => `<div class="evvis-opt vis-opt" data-id="${m.id}" data-name="${escapeHtml(m.full_name)}" data-slot="${escapeHtml(m.slot_name || '')}">${escapeHtml(m.full_name)}<small>${escapeHtml(m.slot_name || 'No slot')}</small></div>`).join('')
          : '<div class="vis-opt" style="color:var(--text-faint);cursor:default">' + escapeHtml(r.success ? 'No match' : (r.message || 'No match')) + '</div>';
        list.classList.remove('hidden');
      }, 300);
    });
    inp.addEventListener('focus', () => inp.dispatchEvent(new Event('input')));
    document.addEventListener('mousedown', e => {
      const o = e.target.closest('.evvis-opt');
      if (o) {
        e.preventDefault(); e.stopPropagation();
        addVolunteer({ id: o.dataset.id, full_name: o.dataset.name, slot_name: o.dataset.slot });
        inp.value = ''; list.classList.add('hidden');
      } else if (!e.target.closest('#evVisInput') && !e.target.closest('#evVisList')) list.classList.add('hidden');
    }, true);
    return true;
  }

  function addVolunteer(m) {
    const tb = $('evAttTableBody');
    if (!tb) return;
    if (tb.querySelector(`tr[data-member-id="${m.id}"]`)) { alert('That member is already in the list.'); return; }
    const em = tb.querySelector('td.empty-msg'); if (em) em.closest('tr').remove();
    let h = tb.querySelector('tr.att-group[data-g="vol"]');
    const now = new Date().toTimeString().substring(0, 5);
    const row = attRowHtml({ member_id: m.id, full_name: m.full_name, slot_name: m.slot_name, status: 'present', time_in: now + ':00', visitor: 1 });
    if (!h) {
      const rows = tb.querySelectorAll('tr.att-group');
      const att = tb.querySelector('tr.att-group[data-g="att"]');
      const html = H('Volunteers (1)', 'vol') + row;
      if (att) att.insertAdjacentHTML('beforebegin', html); else tb.insertAdjacentHTML('beforeend', html);
      return;
    }
    let last = h, n = h.nextElementSibling;
    while (n && !n.classList.contains('att-group')) { last = n; n = n.nextElementSibling; }
    last.insertAdjacentHTML('afterend', row);
    let c = 0; n = h.nextElementSibling;
    while (n && !n.classList.contains('att-group')) { c++; n = n.nextElementSibling; }
    h.firstElementChild.textContent = 'Volunteers (' + c + ')';
  }

  document.addEventListener('DOMContentLoaded', () => {
    let n = 0;
    const t = setInterval(() => {
      const a = mount($('adminEventForm')), c = mount($('categoryEventForm')), v = mountVolunteer();
      if ((a && c && v) || ++n > 40) clearInterval(t);
    }, 250);
  });
})();
