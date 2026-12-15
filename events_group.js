/* PYM — Admin Events: one row per multi-date event. Edit = pick dates, set options, people and details. Loaded after adminevents.js. */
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

  .eg-back{position:fixed;inset:0;z-index:9000;background:rgba(7,13,38,.62);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:14px;animation:egF .18s ease-out}
  .eg-box{background:#fff;border-radius:20px;width:100%;max-width:660px;max-height:92vh;max-height:92dvh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 0 0 1px rgba(8,16,31,.06),0 30px 80px -12px rgba(8,16,31,.55);animation:egP .22s cubic-bezier(.2,.9,.3,1.1)}
  @keyframes egF{from{opacity:0}to{opacity:1}}@keyframes egP{from{transform:translateY(14px) scale(.98);opacity:0}to{transform:none;opacity:1}}
  .eg-hd{display:flex;align-items:center;gap:12px;padding:18px 22px;border-bottom:1px solid var(--border);background:linear-gradient(180deg,#F7F9FF,#fff)}
  .eg-hd .ic{flex:none;width:42px;height:42px;border-radius:12px;display:grid;place-items:center;background:var(--sapphire-pale);color:var(--sapphire);font-size:17px}
  .eg-hd h4{font-family:'Plus Jakarta Sans',sans-serif;font-size:17px;font-weight:800;letter-spacing:-.3px;margin:0;line-height:1.25;overflow:hidden;text-overflow:ellipsis}
  .eg-hd p{font-size:12px;color:var(--text-soft);margin:2px 0 0}
  .eg-hd>div{flex:1;min-width:0}
  .eg-x2{flex:none;width:36px;height:36px;border:1.5px solid var(--border);background:#fff;border-radius:10px;color:var(--text-mid);font-size:14px}
  .eg-x2:hover{background:var(--bg)}
  .eg-bd{flex:1;overflow:auto;padding:6px 22px 18px;overscroll-behavior:contain}
  .eg-sec{padding:16px 0;border-bottom:1px solid var(--border)}
  .eg-sec:last-child{border-bottom:none}
  .eg-st{display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:800;margin-bottom:4px}
  .eg-st b{flex:none;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:var(--ink);color:#fff;font-size:12px}
  .eg-hint{font-size:12px;color:var(--text-soft);margin:0 0 12px 34px;line-height:1.5}
  .eg-opts{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .eg-opt{display:flex;align-items:flex-start;gap:10px;border:1.5px solid var(--border);border-radius:12px;padding:11px 12px;cursor:pointer;font-size:13px;font-weight:700;line-height:1.35;transition:border-color .15s,background .15s}
  .eg-opt:hover{border-color:var(--sapphire-glow)}
  .eg-opt.on{background:var(--sapphire-pale);border-color:var(--sapphire-glow)}
  .eg-opt input{width:18px;height:18px;margin-top:1px;flex:none;accent-color:var(--sapphire)}
  .eg-opt small{display:block;font-weight:500;color:var(--text-soft);font-size:11.5px;margin-top:2px}
  .eg-warn{display:none;margin-top:10px;font-size:12px;font-weight:600;color:#991B1B;background:#FEF2F2;border:1.5px solid #FCA5A5;border-radius:10px;padding:9px 12px;line-height:1.5}
  .eg-warn.show{display:block}
  .eg-dates{border:1.5px solid var(--border);border-radius:12px;max-height:230px;overflow:auto}
  .eg-dr{display:flex;align-items:center;gap:12px;padding:10px 14px;border-bottom:1px solid var(--border);cursor:pointer;font-size:13px}
  .eg-dr:last-child{border-bottom:none}
  .eg-dr:hover{background:var(--sapphire-pale)}
  .eg-dr.all{background:var(--surface-2);position:sticky;top:0;z-index:1}
  .eg-dr input{width:17px;height:17px;flex:none;accent-color:var(--sapphire)}
  .eg-dr span{flex:1;min-width:0}
  .eg-dr small{display:block;color:var(--text-soft);font-size:11.5px;margin-top:1px}
  .eg-pill{flex:none;font-size:10.5px;font-weight:800;border-radius:99px;padding:3px 9px;background:#EDE9FE;color:#5B21B6}
  .eg-pill.done{background:#E2E8F0;color:#64748B}
  .eg-bd input.eg-f,.eg-bd select.eg-f{width:100%;min-height:42px;padding:9px 12px;border:1.5px solid var(--border);border-radius:10px;font-size:14px;outline:none;background:#fff;margin-bottom:8px}
  .eg-bd input.eg-f:focus,.eg-bd select.eg-f:focus{border-color:var(--sapphire-glow);box-shadow:0 0 0 3px rgba(59,130,246,.12)}
  .eg-list{max-height:190px;overflow:auto;border:1.5px solid var(--border);border-radius:12px;margin-bottom:10px}
  .eg-pr{display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--border);cursor:pointer;font-size:13px}
  .eg-pr:last-child{border-bottom:none}.eg-pr:hover{background:var(--sapphire-pale)}
  .eg-pr input{width:17px;height:17px;flex:none;accent-color:var(--sapphire)}
  .eg-pr span{flex:1;min-width:0}.eg-pr small{color:var(--text-soft);font-size:11.5px;white-space:nowrap}
  .eg-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .eg-ac{display:flex;gap:8px;flex-wrap:wrap}
  .eg-b{min-height:42px;border-radius:10px;padding:0 18px;font-size:13px;font-weight:800;border:1.5px solid var(--border);background:#fff;color:var(--text-mid);cursor:pointer;display:inline-flex;align-items:center;gap:7px}
  .eg-b:hover:not(:disabled){background:var(--bg)}
  .eg-b.p{background:linear-gradient(135deg,var(--sapphire),#1D4ED8);border-color:var(--sapphire);color:#fff;box-shadow:0 8px 18px -8px rgba(37,99,235,.7)}
  .eg-b.p:hover:not(:disabled){background:linear-gradient(135deg,#2F6BF0,#1D4ED8)}
  .eg-b.d{color:var(--crimson);border-color:#FCA5A5}
  .eg-b.d:hover:not(:disabled){background:var(--crimson);color:#fff;border-color:var(--crimson)}
  .eg-b:disabled{opacity:.45;cursor:not-allowed}
  .eg-ft{display:flex;gap:8px;flex-wrap:wrap;padding:14px 22px;border-top:1px solid var(--border);background:#F7F9FF}
  .eg-ft .sp{flex:1}
  .eg-sel{font-size:12px;font-weight:700;color:var(--text-soft);align-self:center}
  @media(max-width:640px){
    .eg-back{align-items:flex-end;padding:0}
    .eg-box{max-width:none;border-radius:22px 22px 0 0}
    .eg-opts,.eg-row{grid-template-columns:1fr}
    .eg-hd,.eg-ft{padding-left:16px;padding-right:16px}.eg-bd{padding:4px 16px 16px}
    .eg-b{flex:1;justify-content:center}
  }`;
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
    let multi = true;
    const list = role => role === 'account' ? d.accountList : d.youthList;
    const on = (role, eid) => d[role].filter(r => String(r.event_id) === String(eid));
    const flagRow = id => (d.events || []).find(x => String(x.id) === String(id)) || {};
    const init = {
      servers: events.some(e => Number(flagRow(e.id).has_servers) === 1) || d.server.length > 0,
      leaders: d.youth.length + d.account.length > 0,
      attendees: events.some(e => Number(flagRow(e.id).has_attendees) !== 0)
    };
    const cur = Object.assign({}, init);
    const fmt = e => formatDate(String(e.event_date).slice(0, 10));

    const back = document.createElement('div');
    back.className = 'eg-back';
    back.innerHTML = `<div class="eg-box" role="dialog" aria-modal="true">
      <div class="eg-hd"><div class="ic"><i class="fas fa-calendar-check"></i></div>
        <div><h4>${E(first.title)}</h4><p>${events.length} dates · changes apply only to the dates you choose</p></div>
        <button type="button" class="eg-x2" data-close aria-label="Close"><i class="fas fa-times"></i></button></div>
      <div class="eg-bd">
        <div class="eg-sec"><div class="eg-st"><b>1</b> Choose the dates</div>
          <p class="eg-hint">Everything below is applied to the dates you tick here.</p>
          <div class="eg-dates"></div></div>

        <div class="eg-sec"><div class="eg-st"><b>2</b> Event options</div>
          <p class="eg-hint">Tick or untick, then press Apply options.</p>
          <div class="eg-opts">
            <label class="eg-opt" data-o="servers"><input type="checkbox"><span>This event needs servers</span></label>
            <label class="eg-opt" data-o="leaders"><input type="checkbox"><span>This event needs leaders</span></label>
            <label class="eg-opt" data-o="attendees"><input type="checkbox"><span>This event has attendees</span></label>
            <label class="eg-opt" data-o="multi"><input type="checkbox"><span>This event has multiple slots<small>Select several dates</small></span></label>
          </div>
          <div class="eg-warn"></div>
          <div class="eg-ac" style="margin-top:12px"><button type="button" class="eg-b p" data-flags><i class="fas fa-check"></i> Apply options</button></div></div>

        <div class="eg-sec"><div class="eg-st"><b>3</b> Add or remove people</div>
          <p class="eg-hint">Only the people you tick are changed on the chosen dates.</p>
          <select class="eg-f eg-role"><option value="server">Servers</option><option value="youth">Youth leaders</option><option value="account">Leader accounts</option></select>
          <input class="eg-f eg-q" placeholder="Search name..." autocomplete="off">
          <div class="eg-list"></div>
          <div class="eg-ac"><button type="button" class="eg-b p" data-op="add"><i class="fas fa-user-plus"></i> Add to dates</button><button type="button" class="eg-b" data-op="remove"><i class="fas fa-user-minus"></i> Remove from dates</button></div></div>

        <div class="eg-sec"><div class="eg-st"><b>4</b> Event details</div>
          <p class="eg-hint">Title, time and location for the chosen dates.</p>
          <input class="eg-f eg-title" value="${E(first.title)}" placeholder="Title">
          <div class="eg-row"><input class="eg-f eg-time" type="time" value="${E((first.event_time || '').slice(0, 5))}"><input class="eg-f eg-loc" value="${E(first.location || '')}" placeholder="Location"></div>
          <div class="eg-ac"><button type="button" class="eg-b p" data-save><i class="fas fa-floppy-disk"></i> Update chosen dates</button></div></div>
      </div>
      <div class="eg-ft"><span class="eg-sel"></span><span class="sp"></span>
        <button type="button" class="eg-b d" data-del><i class="fas fa-trash"></i> Delete chosen dates</button>
        <button type="button" class="eg-b" data-close>Close</button></div></div>`;
    document.body.appendChild(back);
    const $ = s => back.querySelector(s);

    const sync = () => {
      back.querySelectorAll('.eg-opt').forEach(l => {
        const o = l.dataset.o, v = o === 'multi' ? multi : cur[o];
        l.querySelector('input').checked = v; l.classList.toggle('on', v);
      });
      const msg = [];
      if (init.servers && !cur.servers) msg.push('servers');
      if (init.leaders && !cur.leaders) msg.push('leaders');
      if (init.attendees && !cur.attendees) msg.push('attendees');
      const w = $('.eg-warn');
      w.classList.toggle('show', msg.length > 0);
      w.innerHTML = msg.length ? '<i class="fas fa-triangle-exclamation"></i> Unchecking removes the ' + msg.join(', ') + ' and their saved attendance on the chosen dates.' : '';
      $('.eg-sel').textContent = picked.size ? picked.size + ' date(s) chosen' : 'No date chosen';
    };
    const people_n = (role, eid) => on(role, eid).length;
    const drawDates = () => {
      const t = multi ? 'checkbox' : 'radio';
      $('.eg-dates').innerHTML = (multi ? `<label class="eg-dr all"><input type="checkbox" class="eg-allbox"${picked.size === events.length ? ' checked' : ''}><span><b>All ${events.length} dates</b></span></label>` : '') +
        events.map(e => `<label class="eg-dr"><input type="${t}" name="egd" class="eg-date" value="${e.id}"${picked.has(e.id) ? ' checked' : ''}>
          <span><b>${E(fmt(e))}</b><small>${people_n('server', e.id)} server(s) · ${people_n('youth', e.id) + people_n('account', e.id)} leader(s)</small></span>
          <em class="eg-pill${e.event_date < today() ? ' done' : ''}" style="font-style:normal">${e.event_date < today() ? 'Done' : 'Upcoming'}</em></label>`).join('');
      sync();
    };
    const draw = () => {
      const role = $('.eg-role').value, q = $('.eg-q').value.trim().toLowerCase();
      $('.eg-list').innerHTML = list(role).map(p => {
        const n = events.filter(e => on(role, e.id).some(r => String(r.pid) === String(p.id))).length;
        if ((p.status === 'inactive' && !n) || (q && !p.full_name.toLowerCase().includes(q))) return '';
        return `<label class="eg-pr"><input type="checkbox" class="eg-p" value="${p.id}" ${people.has(String(p.id)) ? 'checked' : ''}><span>${E(p.full_name)}</span>${n ? `<small>on ${n} of ${events.length}</small>` : ''}</label>`;
      }).join('') || '<div class="eg-pr">No match</div>';
    };
    drawDates(); draw();

    const done = async (r, reopen) => {
      alert(r.message);
      if (!r.success) return;
      back.remove();
      await loadEvents(true);
      if (reopen && datesOf(reopen).length) open(reopen);
    };
    const need = () => {
      const ids = events.filter(e => picked.has(e.id)).map(e => e.id);
      if (!ids.length) { alert('Please choose at least one date.'); return null; }
      return ids;
    };
    const when = ids => events.filter(x => ids.includes(x.id)).map(fmt).join(', ');

    back.addEventListener('change', e => {
      const t = e.target;
      if (t.classList.contains('eg-allbox')) { events.forEach(x => t.checked ? picked.add(x.id) : picked.delete(x.id)); drawDates(); }
      else if (t.classList.contains('eg-date')) {
        if (!multi) picked.clear();
        t.checked ? picked.add(+t.value) : picked.delete(+t.value);
        drawDates();
      }
      else if (t.classList.contains('eg-p')) t.checked ? people.add(t.value) : people.delete(t.value);
      else if (t.classList.contains('eg-role')) { people.clear(); draw(); }
      else {
        const l = t.closest('.eg-opt');
        if (!l) return;
        if (l.dataset.o === 'multi') {
          multi = t.checked;
          if (!multi && picked.size > 1) { const f = [...picked][0]; picked.clear(); picked.add(f); }
          drawDates();
        } else { cur[l.dataset.o] = t.checked; sync(); }
      }
    });
    $('.eg-q').addEventListener('input', draw);
    back.addEventListener('mousedown', e => { if (e.target === back) back.remove(); });
    document.addEventListener('keydown', function esc(ev) {
      if (!document.body.contains(back)) { document.removeEventListener('keydown', esc); return; }
      if (ev.key === 'Escape') { back.remove(); document.removeEventListener('keydown', esc); }
    });
    back.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-close')) { back.remove(); return; }
      if (b.hasAttribute('data-flags')) {
        const ids = need(); if (!ids) return;
        const body = { ids };
        ['servers', 'leaders', 'attendees'].forEach(f => { if (cur[f] !== init[f]) body[f] = cur[f] ? 1 : 0; });
        if (Object.keys(body).length === 1) { alert('No option was changed.'); return; }
        const off = ['servers', 'leaders', 'attendees'].filter(f => f in body && !body[f]);
        if (!confirm((off.length ? 'This will remove the ' + off.join(', ') + ' and their saved attendance on: ' : 'Save the options on: ') + when(ids) + '. Continue?')) return;
        done(await api('apply_group_flags', body), k);
        return;
      }
      const ids = need(); if (!ids) return;
      if (b.dataset.op) {
        if (!people.size) { alert('Please select at least one person.'); return; }
        if (!confirm(`${b.dataset.op === 'add' ? 'Add' : 'Remove'} ${people.size} person(s) on: ${when(ids)}?`)) return;
        done(await api('apply_group_people', { ids, role: $('.eg-role').value, op: b.dataset.op, people: [...people] }), k);
      } else if (b.hasAttribute('data-save')) {
        if (!confirm(`Update these dates (no new events will be added): ${when(ids)}?`)) return;
        done(await api('save_group_details', { ids, title: $('.eg-title').value, event_time: $('.eg-time').value, location: $('.eg-loc').value }));
      } else if (b.hasAttribute('data-del')) {
        if (!confirm(`Permanently delete these dates AND their attendance: ${when(ids)}?`)) return;
        done(await api('bulk_delete_events', { ids }));
      }
    });
  }

  /* The pencil on a grouped row opens the editor instead of the add/duplicate form */
  tb.addEventListener('click', e => {
    const b = e.target.closest('.edit-btn');
    const tr = b && b.closest('tr.eg-main');
    if (!tr) return;
    e.preventDefault(); e.stopImmediatePropagation();
    open(tr.dataset.eg);
  }, true);
})();
