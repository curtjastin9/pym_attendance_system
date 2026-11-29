/* PYM — Slot change requests (members + leader swap), highlighted slot leaders in Youth Members. Loaded last on index.php. */
(function () {
  const css = `
  .sc-btn:hover{background:var(--amber)!important;color:#fff!important;border-color:var(--amber)!important}
  .ls-btn{color:var(--amber)!important;border-color:#FCD34D!important}
  .ls-btn:hover{background:var(--amber)!important;color:#fff!important;border-color:var(--amber)!important}
  .sc-card{margin-bottom:18px;border-top:3px solid var(--amber)}
  .sc-row{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--border);flex-wrap:wrap}
  .sc-row:last-child{border-bottom:none}
  .sc-txt{flex:1;min-width:220px;font-size:13px;line-height:1.5}
  .sc-txt small{display:block;color:var(--text-soft);font-size:11.5px}
  .sc-act{display:flex;gap:8px}
  .sc-act button{border:none;border-radius:8px;padding:9px 14px;font-size:12.5px;font-weight:700;min-height:38px}
  .sc-ok{background:var(--emerald);color:#fff}.sc-no{background:var(--crimson-pale);color:var(--crimson)}.sc-cn{background:var(--surface-2);color:var(--text-mid);border:1.5px solid var(--border)!important}
  .sc-h{font-size:12px;color:var(--text-soft);padding:6px 0;border-bottom:1px dashed var(--border)}
  .sc-h b.approved{color:var(--emerald)}.sc-h b.rejected,.sc-h b.cancelled{color:var(--crimson)}
  .sc-tag{display:inline-block;font-size:9.5px;font-weight:800;letter-spacing:.4px;text-transform:uppercase;border-radius:99px;padding:2px 8px;background:#FEF3C7;color:#92400E;margin-left:6px;vertical-align:middle}
  .sc-back{position:fixed;inset:0;z-index:10000;background:rgba(8,16,31,.6);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px}
  .sc-box{background:#fff;border-radius:18px;width:100%;max-width:440px;padding:22px;box-shadow:0 24px 70px rgba(0,0,0,.4);border-top:4px solid var(--amber);max-height:92vh;overflow:auto}
  .sc-box h4{font-family:'Plus Jakarta Sans',sans-serif;font-size:17px;font-weight:800;margin-bottom:4px}
  .sc-box p{font-size:12.5px;color:var(--text-soft);margin-bottom:10px}
  .sc-box p b{color:var(--text-primary)}
  .sc-box label{display:block;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.6px;color:var(--text-soft);margin:12px 0 5px}
  .sc-box select{width:100%;border:1.5px solid var(--border);border-radius:10px;padding:11px 13px;font-size:16px;outline:none;background-color:#fff}
  .sc-box .sc-n{font-size:11.5px;color:var(--text-soft);margin-top:10px;line-height:1.5}
  .sc-box .sc-b{display:flex;gap:10px;margin-top:14px}
  .sc-box .sc-b button{flex:1;min-height:46px;border-radius:10px;font-size:14px;font-weight:700;border:1.5px solid var(--border);background:#fff;color:var(--text-mid)}
  .sc-box .sc-b button.ok{background:var(--amber);border-color:var(--amber);color:#fff}
  .sc-box .sc-b button:disabled{opacity:.6}
  /* highlighted slot leaders in Youth Members */
  tr.yl-row td{background:#FFFBEB!important}
  tr.yl-row td:first-child{box-shadow:inset 5px 0 0 #D97706}
  tr.yl-row:hover td{background:#FEF3C7!important}
  .yl-tag{display:inline-flex;align-items:center;gap:5px;font-size:9.5px;font-weight:800;letter-spacing:.4px;text-transform:uppercase;border-radius:99px;padding:3px 9px;margin-left:8px;background:#FDE68A;color:#78350F;vertical-align:middle;white-space:nowrap}
  .yl-tag i{font-size:9px}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const $ = id => document.getElementById(id);
  const sc = async (a, p) => {
    try {
      const r = await fetch('api_slotchange.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p || {}) });
      return await r.json();
    } catch (e) { return { success: false, message: 'Network error. Please check your connection.' }; }
  };
  const E = s => escapeHtml(s);
  const when = s => { if (!s) return ''; const [d, t] = String(s).split(' '); return formatDate(d) + (t ? ' · ' + formatTime(t.substring(0, 5)) : ''); };

  /* ---------- Member slot-change modal (unchanged) ---------- */
  async function openModal(memberId) {
    const res = await sc('options');
    if (!res.success) { alert(res.message); return; }
    const { slots, members } = res.data;
    const m = members.find(x => String(x.id) === String(memberId));
    if (!m) { alert('Only active members that already have a slot can change slot.'); return; }
    const cur = slots.find(s => String(s.id) === String(m.slot_id));
    const targets = slots.filter(s => String(s.id) !== String(m.slot_id));
    const back = document.createElement('div');
    back.className = 'sc-back';
    back.innerHTML = `<div class="sc-box" role="dialog" aria-modal="true">
      <h4>Request Slot Change</h4>
      <p><b>${E(m.full_name)}</b> is now in <b>${E(cur ? cur.name : '—')}</b>.</p>
      <label>Move to</label>
      <select id="scTo"><option value="">— Select new slot —</option>${targets.map(s => `<option value="${s.id}">${E(s.name)}${s.leaders.length ? ' · Leader: ' + E(s.leaders.join(', ')) : ''}</option>`).join('')}</select>
      <label>Swap with (optional)</label>
      <select id="scSwap"><option value="">No swap — just move</option></select>
      <div class="sc-n">The request goes to the leader of the new slot. The change only happens after they confirm. Past attendance stays in the old slot.</div>
      <div class="sc-b"><button type="button" class="cancel">Cancel</button><button type="button" class="ok">Send Request</button></div></div>`;
    document.body.appendChild(back);
    const to = back.querySelector('#scTo'), sw = back.querySelector('#scSwap'), ok = back.querySelector('.ok');
    to.addEventListener('change', () => {
      sw.innerHTML = '<option value="">No swap — just move</option>' +
        members.filter(x => String(x.slot_id) === to.value).map(x => `<option value="${x.id}">${E(x.full_name)}</option>`).join('');
    });
    const close = () => { document.removeEventListener('keydown', onKey, true); back.remove(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey, true);
    back.querySelector('.cancel').addEventListener('click', close);
    back.addEventListener('mousedown', e => { if (e.target === back) close(); });
    ok.addEventListener('click', async () => {
      if (!to.value) { alert('Please choose the new slot.'); return; }
      ok.disabled = true;
      const r = await sc('create', { member_id: m.id, to_slot: to.value, swap_member_id: sw.value || null });
      ok.disabled = false;
      alert(r.message);
      if (r.success) { close(); refresh(); }
    });
  }

  /* ---------- Leader slot-change modal (leaders only) ---------- */
  async function openLeaderModal() {
    const res = await sc('get_leader_options');
    if (!res.success) { alert(res.message); return; }
    const { my_slot, slots } = res.data;
    if (!slots.length) { alert('No other slot has a leader to swap with yet. Ask the Secretariat.'); return; }
    const back = document.createElement('div');
    back.className = 'sc-back';
    back.innerHTML = `<div class="sc-box" role="dialog" aria-modal="true">
      <h4>Change My Time Slot</h4>
      <p>You are a leader of <b>${E(my_slot ? my_slot.name : '—')}</b>.</p>
      <label>Move to</label>
      <select id="lsTo"><option value="">— Select new slot —</option>${slots.map(s => `<option value="${s.id}">${E(s.name)}</option>`).join('')}</select>
      <label>Swap with leader</label>
      <select id="lsWith"><option value="">— Select a slot first —</option></select>
      <div class="sc-n">You and the leader you pick swap places. It applies right away once <b>they confirm</b>: you become a leader of the new slot and they take yours. Past attendance stays where it was.</div>
      <div class="sc-b"><button type="button" class="cancel">Cancel</button><button type="button" class="ok">Send Request</button></div></div>`;
    document.body.appendChild(back);
    const to = back.querySelector('#lsTo'), wi = back.querySelector('#lsWith'), ok = back.querySelector('.ok');
    to.addEventListener('change', () => {
      const s = slots.find(x => String(x.id) === to.value);
      wi.innerHTML = s
        ? '<option value="">— Select leader —</option>' + s.leaders.map(l => `<option value="${l.user_id}">${E(l.full_name)}</option>`).join('')
        : '<option value="">— Select a slot first —</option>';
      if (s && s.leaders.length === 1) wi.value = String(s.leaders[0].user_id);
    });
    const close = () => { document.removeEventListener('keydown', onKey, true); back.remove(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey, true);
    back.querySelector('.cancel').addEventListener('click', close);
    back.addEventListener('mousedown', e => { if (e.target === back) close(); });
    ok.addEventListener('click', async () => {
      if (!to.value) { alert('Please choose the new slot.'); return; }
      if (!wi.value) { alert('Please choose the leader you want to swap with.'); return; }
      ok.disabled = true;
      const r = await sc('leader_request', { with_user_id: wi.value });
      ok.disabled = false;
      alert(r.message);
      if (r.success) { close(); refresh(); }
    });
  }

  /* ---------- Icon on each Youth Members row (members only, not leaders) ---------- */
  function addIcons() {
    document.querySelectorAll('#youthTableBody tr').forEach(tr => {
      if (tr.classList.contains('yl-row')) return;
      const d = tr.querySelector('.delete-btn, .edit-btn');
      if (!d || tr.querySelector('.sc-btn')) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'table-btn sc-btn'; b.dataset.id = d.dataset.id;
      b.title = 'Request slot change'; b.setAttribute('aria-label', 'Request slot change');
      b.innerHTML = '<i class="fas fa-right-left"></i>';
      d.parentElement.appendChild(b);
    });
  }

  /* ---------- Highlight slot leaders in Youth Members (and show them to leaders too) ---------- */
  const TAG = '<span class="yl-tag"><i class="fas fa-star"></i> Slot Leader</span>';
  function leaderActions(x, me, sec) {
    // hidden dummy keeps the row searchable by the existing filters
    let h = '<span class="delete-btn ls-dummy" data-id="' + E(x.id) + '" style="display:none"></span>';
    if (!sec && String(x.user_id) === String(me)) {
      h += '<button type="button" class="table-btn ls-btn" title="Change my time slot (needs the other leader to agree)" aria-label="Change my time slot"><i class="fas fa-people-arrows"></i></button>';
    }
    return h;
  }
  async function decorateLeaders() {
    const tb = $('youthTableBody');
    if (!tb) return;
    const r = await sc('get_leaders_youth');
    if (!r.success || !r.data) return;
    const { rows, me, sec } = r.data;
    const byId = {};
    rows.forEach(x => { byId[String(x.id)] = x; });

    // 1) mark leader rows that are already in the table
    tb.querySelectorAll('tr').forEach(tr => {
      if (tr.classList.contains('yl-row')) return;
      const b = tr.querySelector('.delete-btn[data-id], .edit-btn[data-id]');
      if (!b) return;
      const x = byId[String(b.dataset.id)];
      if (!x) return;
      tr.classList.add('yl-row');
      tr.dataset.lid = x.id;
      const td = tr.cells[0];
      if (td && !td.querySelector('.yl-tag')) td.insertAdjacentHTML('beforeend', TAG);
      const sb = tr.querySelector('.sc-btn'); if (sb) sb.remove();
      if (!sec) { // leaders can't delete / edit other leaders
        const act = tr.cells[tr.cells.length - 1];
        if (act) act.innerHTML = leaderActions(x, me, sec);
      }
    });

    // 2) leaders only: add the leader rows that the member list does not contain
    if (!sec) {
      const have = new Set(Array.from(tb.querySelectorAll('tr[data-lid]')).map(t => t.dataset.lid));
      const add = rows.filter(x => !have.has(String(x.id)));
      if (add.length) {
        tb.querySelectorAll('td.empty-msg').forEach(td => { const tr = td.closest('tr'); if (tr && !tr.classList.contains('no-match-row') && !tr.querySelector('.delete-btn')) tr.remove(); });
        const html = add.map(x => `
          <tr class="yl-row" data-lid="${E(x.id)}" data-scholar="${E(x.scholar_type || 'none')}" data-slot="${E(x.slot_name || '')}">
            <td>${E(x.full_name)}${TAG}</td>
            <td><span class="slot-dot" style="display:inline-block;background:${E(x.slot_color || '#D97706')}"></span> Slot Leader · ${E(x.slot_name || '')}</td>
            <td>${joinedLabel(x.joined_pym_since)}</td>
            <td>${scholarBadge(x.scholar_type)}</td>
            <td><span class="status-pill ${E(x.status)}">${E(x.status)}</span></td>
            <td>${leaderActions(x, me, sec)}</td>
          </tr>`).join('');
        tb.insertAdjacentHTML('afterbegin', html);
      }
      // own row from the member list (if the Secretariat also put the leader in the slot): make sure the swap button exists
      tb.querySelectorAll('tr.yl-row').forEach(tr => {
        const x = byId[String(tr.dataset.lid)];
        if (x && String(x.user_id) === String(me) && !tr.querySelector('.ls-btn')) {
          const act = tr.cells[tr.cells.length - 1];
          if (act) act.innerHTML = leaderActions(x, me, sec);
        }
      });
    }
    try { if (typeof applyYouthFilter === 'function') applyYouthFilter(); } catch (_) {}
  }

  /* ---------- Requests card ---------- */
  function desc(r) {
    let t = `<b>${E(r.member_name)}</b> · ${E(r.from_name)} → <b>${E(r.to_name)}</b>`;
    if (r.swap_name) t += `<br>Swap with <b>${E(r.swap_name)}</b> (${E(r.to_name)} → ${E(r.from_name)})`;
    return t;
  }
  function ldesc(r) {
    return `<b>${E(r.user_name)}</b><span class="sc-tag">Leader</span> · ${E(r.from_name)} → <b>${E(r.to_name)}</b><br>Swap with leader <b>${E(r.with_name)}</b> (${E(r.to_name)} → ${E(r.from_name)})`;
  }
  function html(d, l) {
    const lp = (l && l.pending) || [], lh = (l && l.history) || [];
    if (!d.pending.length && !d.history.length && !lp.length && !lh.length) return '';
    const total = d.pending.length + lp.length;
    const p = d.pending.map(r => `<div class="sc-row"><div class="sc-txt">${desc(r)}<small>Requested by ${E(r.requested_name || '—')} · ${when(r.created_at)}${r.can_decide ? '' : ' · waiting for the leader of ' + E(r.to_name)}</small></div>
      <div class="sc-act">${r.can_decide ? `<button class="sc-ok" data-sc="approve" data-id="${r.id}"><i class="fas fa-check"></i> Confirm</button><button class="sc-no" data-sc="reject" data-id="${r.id}"><i class="fas fa-times"></i> Decline</button>` : ''}${r.can_cancel ? `<button class="sc-cn" data-sc="cancel" data-id="${r.id}">Cancel</button>` : ''}</div></div>`).join('');
    const lpHtml = lp.map(r => `<div class="sc-row"><div class="sc-txt">${ldesc(r)}<small>${when(r.created_at)}${r.can_decide ? ' · they asked to swap slots with you. It applies right away when you confirm.' : ' · waiting for ' + E(r.with_name) + ' to confirm'}</small></div>
      <div class="sc-act">${r.can_decide ? `<button class="sc-ok" data-lsc="leader_approve" data-id="${r.id}"><i class="fas fa-check"></i> Confirm</button><button class="sc-no" data-lsc="leader_reject" data-id="${r.id}"><i class="fas fa-times"></i> Decline</button>` : ''}${r.can_cancel ? `<button class="sc-cn" data-lsc="leader_cancel" data-id="${r.id}">Cancel</button>` : ''}</div></div>`).join('');
    const h = d.history.map(r => `<div class="sc-h"><b class="${E(r.status)}">${E(r.status)}</b> · ${E(r.member_name)}: ${E(r.from_name)} → ${E(r.to_name)}${r.swap_name ? ' (swap ' + E(r.swap_name) + ')' : ''}<br><small>${when(r.decided_at || r.created_at)}${r.decided_by ? ' · ' + E(r.decided_by) : ''}</small></div>`).join('');
    const lh2 = lh.map(r => `<div class="sc-h"><b class="${E(r.status)}">${E(r.status)}</b> · Leaders ${E(r.user_name)} ↔ ${E(r.with_name)}: ${E(r.from_name)} ↔ ${E(r.to_name)}<br><small>${when(r.decided_at || r.created_at)}${r.decided_by ? ' · ' + E(r.decided_by) : ''}</small></div>`).join('');
    const hist = h + lh2;
    return `<div class="card-header"><div><h3><i class="fas fa-right-left" style="color:var(--amber);margin-right:8px"></i>Slot change requests${total ? ` <span class="cat-badge">${total} pending</span>` : ''}</h3>
      <p class="card-sub">The leader of the new slot confirms. Past attendance always stays in the old slot.</p></div></div>
      ${(p + lpHtml) || '<p class="empty-msg" style="padding:10px">No pending requests.</p>'}${hist ? '<div style="margin-top:10px">' + hist + '</div>' : ''}`;
  }
  function box(id, parentSel, before) {
    let b = $(id);
    if (b) return b;
    const par = document.querySelector(parentSel);
    if (!par) return null;
    b = document.createElement('div'); b.id = id; b.className = 'card sc-card hidden';
    const ref = before ? par.querySelector(before) : par.firstChild;
    par.insertBefore(b, ref || par.firstChild);
    return b;
  }
  async function refresh() {
    const [res, lres] = await Promise.all([sc('list'), sc('get_leader_requests')]);
    const boxes = [box('scDash', '#page-dashboard', '.stats-grid'), box('scYouth', '#page-youth')].filter(Boolean);
    if (!res.success) { boxes.forEach(b => b.classList.add('hidden')); return; }
    const h = html(res.data, lres.success ? lres.data : null);
    boxes.forEach(b => { b.innerHTML = h; b.classList.toggle('hidden', !h); });
  }

  document.addEventListener('click', async e => {
    const ic = e.target.closest('#youthTableBody .sc-btn');
    if (ic) { openModal(ic.dataset.id); return; }
    const lb = e.target.closest('#youthTableBody .ls-btn');
    if (lb) { openLeaderModal(); return; }

    const lc = e.target.closest('[data-lsc]');
    if (lc) {
      const act = lc.dataset.lsc;
      if (act === 'leader_reject' && !confirm('Decline this slot swap request?')) return;
      if (act === 'leader_approve' && !confirm('Confirm the swap? You will become a leader of the other slot right away.')) return;
      lc.disabled = true;
      const r = await sc(act, { id: lc.dataset.id });
      alert(r.message);
      try { await loadYouth(); } catch (_) {}
      try { await loadDashboardStats(); } catch (_) {}
      refresh();
      return;
    }

    const b = e.target.closest('[data-sc]');
    if (!b) return;
    if (b.dataset.sc === 'reject' && !confirm('Decline this slot change request?')) return;
    if (b.dataset.sc === 'approve' && !confirm('Confirm this slot change? The member will move to your slot from today.')) return;
    b.disabled = true;
    const r = await sc(b.dataset.sc, { id: b.dataset.id });
    alert(r.message);
    try { await loadYouth(); } catch (_) {}
    try { await loadDashboardStats(); } catch (_) {}
    refresh();
  });

  const _ly = loadYouth;
  loadYouth = async function () {
    await _ly();
    addIcons();
    try { await decorateLeaders(); } catch (e) { console.error(e); }
    refresh();
  };
  const _lds = loadDashboardStats;
  loadDashboardStats = async function () { await _lds(); refresh(); };

  document.addEventListener('DOMContentLoaded', () => {
    const tb = $('youthTableBody');
    if (tb) new MutationObserver(addIcons).observe(tb, { childList: true });
    refresh();
    setInterval(() => { if (!document.hidden) refresh(); }, 60000);
  });
})();

/* ---------- Time Slot box in the Youth Members edit/add form ---------- */
(function () {
  const $ = id => document.getElementById(id);
  let SLOTS = null;

  async function loadSlotsList() {
    if (SLOTS) return SLOTS;
    const r = await apiCall('get_slots');
    SLOTS = r.success ? r.data : [];
    return SLOTS;
  }
  async function fillSelect(sel) {
    const cur = sel.value;
    const slots = await loadSlotsList();
    sel.innerHTML = '<option value="">— None —</option>' + slots.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
    sel.value = cur;
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const form = $('youthForm');
    if (!form || typeof apiCall !== 'function') return;
    const s = await apiCall('check_session');
    if (!(s.success && s.data.role === 'secretariat')) return;

    const row = document.createElement('div');
    row.className = 'form-row';
    row.innerHTML = '<div class="form-field"><label>Time Slot</label><select name="slot_id" id="youthSlotSel"><option value="">— None —</option></select></div>';
    const hint = form.querySelector('p');
    if (hint) hint.remove();
    form.querySelector('.form-actions').before(row);
    const sel = $('youthSlotSel');
    await fillSelect(sel);

    $('showYouthFormBtn').addEventListener('click', () => { sel.value = ''; fillSelect(sel); });

    form.addEventListener('submit', async e => {
      e.preventDefault(); e.stopImmediatePropagation();
      let data = {
        id: form.id.value, full_name: form.full_name.value.trim(), status: form.status.value,
        scholar_type: form.elements['scholar_type'].value, joined_pym_since: form.elements['joined_pym_since'].value, slot_id: sel.value
      };
      if (form.id.value && form.dataset.member) data = Object.assign(JSON.parse(form.dataset.member), data);
      const res = await apiCall('save_youth', data);
      alert(res.message);
      if (res.success) { form.reset(); form.dataset.member = ''; form.classList.add('hidden'); SLOTS = null; loadYouth(); }
    }, true);

    const _ey = editYouth;
    editYouth = async function (id, list) {
      _ey(id, list);
      const m = list.find(x => String(x.id) === String(id));
      await fillSelect(sel);
      sel.value = m && m.slot_id ? String(m.slot_id) : '';
    };
  });
})();
