/* PYM — Admin Events: one row per multi-date event. Edit = pick dates, then UPDATE only those dates (never adds new events). Loaded after adminevents.js. */
(function () {
  const tb = document.getElementById('adminEventsTableBody');
  if (!tb) return;
  const E = s => escapeHtml(s);
  const st = document.createElement('style');
  st.textContent = `
  #adminEventsTableBody tr.eg-hide{display:none!important}
  #adminEventsTableBody tr.eg-main td:nth-child(2){max-width:360px}
  #adminEventsTableBody tr.eg-main td:nth-child(2)>.ev-st,#adminEventsTableBody tr.eg-main td:nth-child(2)>.ev-br{display:none}
  #adminEventsTableBody tr.eg-main td:nth-child(2) .eg-orig{display:none}
  #adminEventsTableBody tr.eg-main td:nth-child(6)>.delete-btn{display:none}
  .eg-d{display:inline-block;font-size:12px;font-weight:700;background:#EDE9FE;color:#5B21B6;border-radius:99px;padding:3px 10px;margin:2px}
  .eg-d.done{background:#E2E8F0;color:#64748B}
  .eg-back{position:fixed;inset:0;z-index:9000;background:rgba(8,16,31,.6);display:flex;align-items:center;justify-content:center;padding:12px}
  .eg-box{background:#fff;border-radius:16px;width:100%;max-width:640px;max-height:92vh;overflow:auto;padding:20px}
  .eg-box h4{font-size:17px}.eg-box h5{font-size:13px;margin:16px 0 8px}
  .eg-line{display:flex;align-items:center;gap:8px;padding:7px 4px;border-bottom:1px solid var(--border);font-size:13px;cursor:pointer}
  .eg-line span{flex:1}.eg-line small{display:block;color:var(--text-soft)}
  .eg-box input:not([type=checkbox]):not([type=radio]),.eg-box select{width:100%;padding:9px;margin-bottom:8px;border:1.5px solid var(--border);border-radius:8px}
  .eg-list{max-height:200px;overflow:auto;border:1.5px solid var(--border);border-radius:8px;margin-bottom:8px}
  .eg-acts{display:flex;gap:8px;flex-wrap:wrap}`;
  document.head.appendChild(st);

  const key = e => [e.category_id, String(e.title).trim().toLowerCase(), e.event_time || '',
    String(e.location || '').trim().toLowerCase()].join('|');
  const datesOf = k => ALL_EVENTS.filter(e => e.category_id && key(e) === k).sort((a, b) => a.event_date.localeCompare(b.event_date));
  const today = () => { const n = new Date(); return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); };

  const obs = new MutationObserver(group);
  const watch = () => obs.observe(tb, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  function group() {
    obs.disconnect();
    tb.querySelectorAll('.eg-x').forEach(x => x.remove());
    const seen = new Set();
    tb.querySelectorAll('tr').forEach(tr => {
      tr.classList.remove('eg-main', 'eg-hide');
      tr.removeAttribute('data-eg');
      const b = tr.querySelector('.edit-btn[data-id]');
      const ev = b && ALL_EVENTS.find(x => String(x.id) === b.dataset.id);
      if (!ev || !ev.category_id || tr.style.display === 'none') return;
      const k = key(ev), all = datesOf(k);
      if (all.length < 2) return;
      if (seen.has(k)) { tr.classList.add('eg-hide'); return; }
      seen.add(k);
      tr.classList.add('eg-main');
      tr.dataset.eg = k;
      const td = tr.cells[1];
      Array.from(td.childNodes).forEach(n => { if (n.nodeType === 3) n.remove(); });
      td.insertAdjacentHTML('afterbegin', '<span class="eg-x">' + all.map(e =>
        `<span class="eg-d${e.event_date < today() ? ' done' : ''}">${E(formatDate(String(e.event_date).slice(0, 10)))}</span>`).join('') + '</span>');
    });
    watch();
  }
  watch();

  const api = async (action, body) => {
    try {
      const r = await fetch('api_bulk.php?action=' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return await r.json();
    } catch (e) { return { success: false, message: 'Network error. Please check your connection.' }; }
  };

  async function open(k) {
    const events = datesOf(k), first = events[0];
    if (!events.length) return;
    const res = await api('get_group', { ids: events.map(e => e.id) });
    if (!res.success) { alert(res.message); return; }
    const d = res.data, picked = new Set(), people = new Set();
    let all = false;
    const list = role => role === 'account' ? d.accountList : d.youthList;
    const on = (role, eid) => d[role].filter(r => String(r.event_id) === String(eid));
    const names = (role, eid) => on(role, eid).map(r => (list(role).find(p => String(p.id) === String(r.pid)) || {}).full_name).filter(Boolean).join(', ') || 'none';

    const back = document.createElement('div');
    back.className = 'eg-back';
    back.innerHTML = `<div class="eg-box" role="dialog" aria-modal="true">
      <h4>Edit: ${E(first.title)}</h4>
      <h5>1. Choose the date(s) to edit</h5>
      <label class="eg-line"><input type="checkbox" class="eg-allbox"> <span><b>All ${events.length} dates</b></span></label>
      ${events.map(e => `<label class="eg-line"><input type="checkbox" class="eg-date" value="${e.id}">
        <span><b>${E(formatDate(String(e.event_date).slice(0, 10)))}</b><small>Servers: ${E(names('server', e.id))}</small><small>Leaders: ${E([names('youth', e.id), names('account', e.id)].filter(n => n !== 'none').join(', ') || 'none')}</small></span></label>`).join('')}
      <h5>2. Add or remove people on the chosen dates</h5>
      <select class="eg-role"><option value="server">Servers</option><option value="youth">Youth leaders</option><option value="account">Leader accounts</option></select>
      <input class="eg-q" placeholder="Search name..." autocomplete="off">
      <div class="eg-list"></div>
      <div class="eg-acts"><button type="button" class="auth-btn small" data-op="add">Add to dates</button><button type="button" class="cancel-btn" data-op="remove">Remove from dates</button></div>
      <h5>3. Event details (applied to the chosen dates)</h5>
      <input class="eg-title" value="${E(first.title)}">
      <input class="eg-time" type="time" value="${E((first.event_time || '').slice(0, 5))}">
      <input class="eg-loc" value="${E(first.location || '')}" placeholder="Location">
      <div class="eg-acts"><button type="button" class="auth-btn small" data-save>Update chosen dates</button>
        <button type="button" class="cancel-btn" data-del>Delete chosen dates</button><button type="button" class="cancel-btn" data-close>Close</button></div></div>`;
    document.body.appendChild(back);
    const $ = s => back.querySelector(s);
    const target = () => all ? events.map(e => e.id) : [...picked];
    const draw = () => {
      const role = $('.eg-role').value, q = $('.eg-q').value.trim().toLowerCase();
      $('.eg-list').innerHTML = list(role).map(p => {
        const n = events.filter(e => on(role, e.id).some(r => String(r.pid) === String(p.id))).length;
        if ((p.status === 'inactive' && !n) || (q && !p.full_name.toLowerCase().includes(q))) return '';
        return `<label class="eg-line"><input type="checkbox" class="eg-p" value="${p.id}" ${people.has(String(p.id)) ? 'checked' : ''}><span>${E(p.full_name)}</span>${n ? `<small>on ${n} of ${events.length}</small>` : ''}</label>`;
      }).join('') || '<div class="eg-line">No match</div>';
    };
    draw();
    const done = async (r, reopen) => {
      alert(r.message);
      if (!r.success) return;
      back.remove();
      await loadEvents(true);
      if (reopen && datesOf(reopen).length) open(reopen);
    };

    back.addEventListener('change', e => {
      const t = e.target;
      if (t.classList.contains('eg-allbox')) { all = t.checked; back.querySelectorAll('.eg-date').forEach(c => { c.checked = all; c.disabled = all; }); }
      else if (t.classList.contains('eg-date')) t.checked ? picked.add(+t.value) : picked.delete(+t.value);
      else if (t.classList.contains('eg-p')) t.checked ? people.add(t.value) : people.delete(t.value);
      else if (t.classList.contains('eg-role')) { people.clear(); draw(); }
    });
    $('.eg-q').addEventListener('input', draw);
    back.addEventListener('mousedown', e => { if (e.target === back) back.remove(); });
    back.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-close')) { back.remove(); return; }
      const ids = target();
      if (!ids.length) { alert('Please choose at least one date.'); return; }
      const when = events.filter(x => ids.map(String).includes(String(x.id))).map(x => formatDate(String(x.event_date).slice(0, 10))).join(', ');
      if (b.dataset.op) {
        if (!people.size) { alert('Please select at least one person.'); return; }
        if (!confirm(`${b.dataset.op === 'add' ? 'Add' : 'Remove'} ${people.size} person(s) on: ${when}?`)) return;
        done(await api('apply_group_people', { ids, role: $('.eg-role').value, op: b.dataset.op, people: [...people] }), k);
      } else if (b.hasAttribute('data-save')) {
        if (!confirm(`Update these dates (no new events will be added): ${when}?`)) return;
        done(await api('save_group_details', { ids, title: $('.eg-title').value, event_time: $('.eg-time').value, location: $('.eg-loc').value }));
      } else if (b.hasAttribute('data-del')) {
        if (!confirm(`Permanently delete these dates AND their attendance: ${when}?`)) return;
        done(await api('bulk_delete_events', { ids }));
      }
    });
  }

  /* The pencil on a grouped row opens the date picker instead of the add/duplicate form */
  tb.addEventListener('click', e => {
    const b = e.target.closest('.edit-btn');
    const tr = b && b.closest('tr.eg-main');
    if (!tr) return;
    e.preventDefault(); e.stopImmediatePropagation();
    open(tr.dataset.eg);
  }, true);
})();
