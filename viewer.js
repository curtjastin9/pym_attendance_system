/* VIEWER role: sees every page (including Admin) but cannot change anything; can still download Attendance Records. Load last. */
(function () {
  const READ = /^(get_[a-z_0-9]+|list|get|users|options|find_event|locked_ids|check_session|admin_accounts|list_skips|login|logout|change_password|my_account|forgot_[a-z_]+|email_change_[a-z_]+)$/;
  const MSG = 'View-only account: you cannot make changes.';
  let on = false;

  /* Safety net in the browser (the server enforces the same rule) */
  const _fetch = window.fetch;
  window.fetch = function (u, o) {
    try {
      if (on) {
        const m = String(u && u.url ? u.url : u).match(/api[a-z_]*\.php\?(?:[^#]*&)?action=([a-z_0-9]+)/);
        if (m && !READ.test(m[1])) {
          return Promise.resolve(new Response(JSON.stringify({ success: false, message: MSG, data: null }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
        }
      }
    } catch (e) {}
    return _fetch.apply(this, arguments);
  };

  const css = `
  .status-pill.role-viewer{background:#E0F2FE;color:#0369A1}
  body.viewer-mode .table-btn,
  body.viewer-mode .data-form,
  body.viewer-mode .att-quick-actions,
  body.viewer-mode .vis-box,
  body.viewer-mode .viewer-hide { display: none !important; }
  body.viewer-mode #attendanceTableBody tr,
  body.viewer-mode #evAttTableBody tr { pointer-events: none; }
  body.viewer-mode #attendanceTableBody input, body.viewer-mode #evAttTableBody input { opacity: .75; }
  .viewer-badge{display:inline-flex;align-items:center;gap:6px;background:#E0F2FE;color:#0369A1;border:1px solid #BAE6FD;font-size:11.5px;font-weight:700;padding:5px 12px;border-radius:99px;margin-left:10px;vertical-align:middle}
  `;

  /* Buttons that change data are hidden by their label */
  const WRITE = /^\s*(add|new|save|delete|bulk|edit|remove|assign|insert|import|mark all|clear all|cancel this|restore|purge|approve|reject|reset|clean|create|upload|apply)\b/i;
  function sweep() {
    document.querySelectorAll('button, .auth-btn, a.btn').forEach(b => {
      if (b.classList.contains('viewer-hide')) return;
      if (b.closest('#recResults') || b.closest('#page-records')) return;       // records page: view + download only
      if (WRITE.test((b.textContent || '').trim())) b.classList.add('viewer-hide');
    });
  }

  function enable() {
    if (on) return;
    on = true;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    document.body.classList.add('viewer-mode');
    sweep();
    let t = 0;
    new MutationObserver(() => { if (t) return; t = requestAnimationFrame(() => { t = 0; sweep(); }); })
      .observe(document.body, { childList: true, subtree: true });
    const h = document.querySelector('.page-title, #pageTitle, .topbar h1, .topbar-title');
    if (h && !h.querySelector('.viewer-badge')) h.insertAdjacentHTML('beforeend', '<span class="viewer-badge"><i class="fas fa-eye"></i> View only</span>');
  }

  let n = 0;
  const poll = setInterval(() => {
    try {
      if (typeof CURRENT_USER !== 'undefined' && CURRENT_USER) {
        clearInterval(poll);
        if (CURRENT_USER.viewer) enable();
      } else if (++n > 100) clearInterval(poll);
    } catch (e) { clearInterval(poll); }
  }, 150);
})();
