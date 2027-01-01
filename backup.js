/* PYM — Backup pages (Secretariat only): Manual Backup, Auto Backup (ZIP), Load Backup. Needs app.js. */
(function () {
  const $ = id => document.getElementById(id);
  const API = 'api_backup.php';
  const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
  const fmtSize = n => n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const fmtWhen = s => {
    if (!s) return '—';
    const d = new Date(String(s).replace(' ', 'T'));
    return isNaN(d) ? s : d.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  };
  const TITLES = {
    'backup-manual': ['Manual Backup', 'Download a full backup of the system now'],
    'backup-auto':   ['Auto Backup', 'Downloads a backup ZIP by itself when one is due'],
    'backup-load':   ['Load Backup', 'Restore the system from a backup ZIP']
  };

  const st = document.createElement('style');
  st.textContent = `
  .bk-hero{display:flex;align-items:center;gap:14px;border-radius:var(--radius);padding:16px 20px;margin-bottom:14px;color:#fff;background:linear-gradient(135deg,#1E40AF,#2563EB 60%,#3B82F6)}
  .bk-hero.green{background:linear-gradient(135deg,#047857,#059669 60%,#10B981)}
  .bk-hero.red{background:linear-gradient(135deg,#991B1B,#DC2626 60%,#EF4444)}
  .bk-hero i{font-size:28px;opacity:.9}.bk-hero b{display:block;font-size:18px;font-family:'Plus Jakarta Sans',sans-serif}.bk-hero span{font-size:12.5px;opacity:.92}
  .bk-note{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;font-size:13px;color:#475569;margin:12px 0;line-height:1.55}
  .bk-note.warn{background:#FEF2F2;border-color:#FECACA;color:#991B1B}
  .bk-note.ok{background:#ECFDF5;border-color:#A7F3D0;color:#047857}
  .bk-note.info{background:#EFF6FF;border-color:#BFDBFE;color:#1E40AF}
  .bk-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:12px 0}
  .bk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:12px 0}
  .bk-pill{display:inline-block;font-size:11px;font-weight:800;border-radius:99px;padding:3px 10px}
  .bk-pill.on{background:#D1FAE5;color:#047857}.bk-pill.off{background:#FEE2E2;color:#B91C1C}.bk-pill.mid{background:#E2E8F0;color:#475569}
  .bk-msg{font-size:13px;font-weight:600;margin-top:8px}
  .bk-msg.ok{color:#047857}.bk-msg.err{color:#B91C1C}
  .bk-check{display:flex;gap:9px;align-items:flex-start;font-size:13px;font-weight:600;color:#334155;margin:12px 0;cursor:pointer}
  .bk-check input{margin-top:3px}
  .bk-steps{font-size:13px;color:#475569;line-height:1.7;margin:8px 0 0 18px;padding:0}
  .bk-btn-danger{background:linear-gradient(135deg,#B91C1C,#DC2626)!important}
  .bk-btn-danger:disabled{opacity:.45;cursor:not-allowed}`;
  document.head.appendChild(st);

  async function post(action, body) {
    try {
      const res = await fetch(`${API}?action=${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      return await res.json();
    } catch (e) { return { success: false, message: 'Network error. Please check your connection.' }; }
  }
  function say(id, text, ok) { const el = $(id); if (!el) return; el.className = 'bk-msg ' + (ok ? 'ok' : 'err'); el.textContent = text; }
  function busy(btn, on, html) {
    if (!btn) return;
    if (on) { btn._h = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> ' + html; }
    else { btn.disabled = false; if (btn._h) btn.innerHTML = btn._h; }
  }

  /** Downloads a fresh backup from the server. Returns {blob, name}. Throws Error with a readable message. */
  async function fetchBackup() {
    let res;
    try { res = await fetch(`${API}?action=download`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); }
    catch (e) { throw new Error('Network error. Please check your connection.'); }
    const ct = res.headers.get('Content-Type') || '';
    if (!res.ok || ct.indexOf('application/zip') === -1) {
      let msg = 'The backup could not be created (server error ' + res.status + ').';
      try { const j = await res.json(); if (j && j.message) msg = j.message; } catch (_) {}
      throw new Error(msg);
    }
    const cd = res.headers.get('Content-Disposition') || '';
    const m = /filename="([^"]+)"/.exec(cd);
    return { blob: await res.blob(), name: m ? m[1] : 'pym-backup-' + new Date().toISOString().slice(0, 10) + '.zip' };
  }
  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
  }

  /** If auto backup is on and one is due, download it. Runs when the app is opened. */
  let autoRunning = false, testTimer = null;
  async function runAutoIfDue() {
    if (autoRunning) return;
    autoRunning = true;
    clearTimeout(testTimer);
    let failed = false;
    const r = await post('status');   // fails quietly for users who are not Secretariat
    if (r.success && r.data.due) {
      try {
        const z = await downloadBackup();
        say('bkAutoMsg', 'Backup downloaded: ' + z.name + ' (' + fmtSize(z.blob.size) + ')', true);
        if ($('page-backup-auto').offsetParent) loadAuto();
      } catch (e) { failed = true; say('bkAutoMsg', e.message, false); alert('Auto backup failed: ' + e.message); }
    }
    // Testing mode: keep checking while the app stays open
    const s = r.success && r.data.settings;
    if (!failed && s && s.auto_enabled === '1' && s.frequency === 'test') testTimer = setTimeout(runAutoIfDue, 15000);
    autoRunning = false;
  }

  /** Downloads a backup, saves it, then records it in the daily history. */
  async function downloadBackup() {
    const z = await fetchBackup();
    saveBlob(z.blob, z.name);
    await post('confirm', { name: z.name, size: z.blob.size });
    return z;
  }

  /* ============================ Manual ============================ */
  function buildManual() {
    $('page-backup-manual').innerHTML = `
    <div class="card">
      <div class="bk-hero"><i class="fas fa-download"></i><div><b>Manual Backup</b><span>One ZIP file with all members, events, attendance, records, users and settings</span></div></div>
      <div class="bk-row"><button type="button" class="auth-btn small" id="bkDownload"><i class="fas fa-download"></i> Download Backup (.zip)</button></div>
      <div id="bkManualMsg" class="bk-msg"></div>
      <div class="bk-note info"><i class="fas fa-circle-info"></i> Keep the file somewhere safe (not only on this device). It contains personal details of the youth members and the login accounts, so do not share it publicly.
      Login sessions and temporary codes are not included. To restore, use <b>Load Backup</b>.</div>
    </div>`;
    $('bkDownload').addEventListener('click', async () => {
      const b = $('bkDownload'); busy(b, true, 'Creating backup...'); $('bkManualMsg').textContent = '';
      try {
        const r = await downloadBackup();
        say('bkManualMsg', 'Backup downloaded: ' + r.name + ' (' + fmtSize(r.blob.size) + ')', true);
      } catch (e) { say('bkManualMsg', e.message, false); }
      busy(b, false);
    });
  }

  /* ============================ Auto ============================ */
  function buildAuto() {
    $('page-backup-auto').innerHTML = `
    <div class="card">
      <div class="bk-hero green"><i class="fas fa-file-zipper"></i><div><b>Auto Backup (.zip)</b><span>When a backup is due, the ZIP downloads by itself to this device as you open the system</span></div></div>
      <div class="bk-grid" id="bkStat"><p class="empty-msg">Loading...</p></div>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="card-header"><div><h3><i class="fas fa-sliders" style="color:var(--gold-mid);margin-right:8px"></i>Schedule</h3>
        <p class="card-sub">A Secretariat account must open the system for the download to happen. Files go to your Downloads folder.</p></div></div>
      <label class="bk-check"><input type="checkbox" id="bkEnabled"/> <span>Turn on automatic backups</span></label>
      <div class="rec-filters">
        <div class="form-field"><label>How often</label><select id="bkFreq"><option value="daily">Once a day</option><option value="weekly">Once a week</option><option value="test">Every 2 minutes (testing)</option></select></div>
      </div>
      <div class="bk-row">
        <button type="button" class="auth-btn small" id="bkSave"><i class="fas fa-floppy-disk"></i> Save settings</button>
        <button type="button" class="auth-btn small" id="bkNow" style="background:#059669"><i class="fas fa-download"></i> Download ZIP now</button>
      </div>
      <div id="bkAutoMsg" class="bk-msg"></div>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="card-header"><div><h3><i class="fas fa-calendar-check" style="color:var(--gold-mid);margin-right:8px"></i>Check Backups</h3>
        <p class="card-sub">The last 14 days. Files are saved in your browser's Downloads folder. Press Ctrl+J to find them.</p></div>
        <button type="button" class="auth-btn small" id="bkCheck" style="background:#475569"><i class="fas fa-rotate"></i> Check now</button></div>
      <div id="bkDays"><p class="empty-msg">Loading...</p></div>
    </div>`;
    $('bkCheck').addEventListener('click', async () => {
      const b = $('bkCheck'); busy(b, true, 'Checking...'); await loadAuto(); busy(b, false);
    });
    $('bkSave').addEventListener('click', saveSettings);
    $('bkNow').addEventListener('click', async () => {
      const b = $('bkNow'); busy(b, true, 'Creating backup...');
      try {
        const z = await downloadBackup();
        say('bkAutoMsg', 'Backup downloaded: ' + z.name + ' (' + fmtSize(z.blob.size) + ')', true);
      } catch (e) { say('bkAutoMsg', e.message, false); }
      busy(b, false); loadAuto();
    });
  }

  async function loadAuto() {
    const r = await post('status');
    const stat = $('bkStat');
    if (!r.success) { stat.innerHTML = '<p class="empty-msg">' + esc(r.message) + '</p>'; return; }
    const s = r.data.settings, on = s.auto_enabled === '1';
    $('bkEnabled').checked = on;
    $('bkFreq').value = ['weekly', 'test'].includes(s.frequency) ? s.frequency : 'daily';
    stat.innerHTML = `
      <div class="bk-note"><b>Auto backup</b><br><span class="bk-pill ${on ? 'on' : 'off'}">${on ? 'ON (' + (s.frequency === 'test' ? 'every 2 minutes' : s.frequency === 'weekly' ? 'weekly' : 'daily') + ')' : 'OFF'}</span></div>
      <div class="bk-note"><b>Last backup</b><br>${esc(fmtWhen(s.last_ok_at))}<br><small>${s.last_file ? 'Downloads\\' + esc(s.last_file) : ''}</small></div>`;
    showDays(r.data.history || [], r.data.today);
  }

  /** One row per day, newest first. */
  function showDays(history, today) {
    const [y, mo, da] = today.split('-').map(Number);
    let rows = '';
    for (let i = 0; i < 14; i++) {
      const d = new Date(Date.UTC(y, mo - 1, da - i));
      const key = d.toISOString().slice(0, 10);
      const list = history.filter(h => h.at.slice(0, 10) === key);   // newest first
      const day = d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
      const h = list[0];
      rows += `<tr><td><strong>${esc(day)}</strong></td>
        <td><span class="bk-pill ${h ? 'on' : 'off'}">${h ? 'Backed up' : 'No backup'}</span>${list.length > 1 ? ' <small>x' + list.length + '</small>' : ''}</td>
        <td>${h ? esc(fmtWhen(h.at)) + '<br><small>by ' + esc(h.by) + '</small>' : '—'}</td>
        <td>${h ? '<code>Downloads\\' + esc(h.file) + '</code><br><small>' + fmtSize(Number(h.size)) + '</small>' : '—'}</td></tr>`;
    }
    $('bkDays').innerHTML = '<div class="table-wrap"><table class="data-table"><thead><tr><th>Day</th><th>Status</th><th>Time</th><th>Saved to</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  async function saveSettings() {
    const b = $('bkSave'); busy(b, true, 'Saving...');
    const r = await post('save_settings', { auto_enabled: $('bkEnabled').checked, frequency: $('bkFreq').value });
    busy(b, false); say('bkAutoMsg', r.message, r.success);
    if (r.success) { await runAutoIfDue(); loadAuto(); }
  }

  /* ============================ Load ============================ */
  let pickedFile = null;
  function buildLoad() {
    $('page-backup-load').innerHTML = `
    <div class="card">
      <div class="bk-hero red"><i class="fas fa-upload"></i><div><b>Load Backup</b><span>Replace the current data with the contents of a backup ZIP</span></div></div>
      <div class="bk-note warn"><i class="fas fa-triangle-exclamation"></i> <b>This replaces the current data</b> (members, events, attendance, records, user accounts) with what is in the backup.
      Anything added after the backup was made will be gone. A safety copy of the current data is downloaded automatically first.</div>
      <div class="form-field"><label>Backup file (.zip)</label><input type="file" id="bkFile" accept=".zip,application/zip"/></div>
      <div id="bkLoadMsg" class="bk-msg"></div>
      <div id="bkPreview"></div>
    </div>`;
    $('bkFile').addEventListener('change', onPick);
  }

  async function onPick() {
    const f = $('bkFile').files[0];
    pickedFile = null; $('bkPreview').innerHTML = ''; $('bkLoadMsg').textContent = '';
    if (!f) return;
    if (f.size > 4400000) { say('bkLoadMsg', 'This file is ' + fmtSize(f.size) + '. The server can only receive files up to about 4.4 MB.', false); return; }
    say('bkLoadMsg', 'Checking the file...', true);
    let r;
    try {
      const res = await fetch(`${API}?action=inspect`, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: f });
      r = await res.json();
    } catch (e) { r = { success: false, message: 'Could not check the file. Please try again.' }; }
    if (!r.success) { say('bkLoadMsg', r.message, false); return; }
    pickedFile = f;
    $('bkLoadMsg').textContent = '';
    const m = r.data, names = Object.keys(m.tables);
    $('bkPreview').innerHTML = `
      <div class="bk-note ok"><b>Valid PYM backup</b><br>Created: <b>${esc(fmtWhen(m.created_at))}</b> by ${esc(m.created_by || 'unknown')}<br>
        ${names.length} tables, ${Number(m.total_rows || 0).toLocaleString()} rows, file size ${fmtSize(f.size)}</div>
      <details><summary style="cursor:pointer;font-weight:700;font-size:13px">Show what is inside</summary>
        <div class="table-wrap" style="margin-top:8px"><table class="data-table"><thead><tr><th>Table</th><th>Rows</th></tr></thead><tbody>
        ${names.map(n => `<tr><td>${esc(n)}</td><td>${Number(m.tables[n]).toLocaleString()}</td></tr>`).join('')}</tbody></table></div></details>
      <label class="bk-check"><input type="checkbox" id="bkSure"/> <span>I understand this will replace the current data with this backup.</span></label>
      <div class="bk-row"><button type="button" class="auth-btn small bk-btn-danger" id="bkRestore" disabled><i class="fas fa-rotate-left"></i> Restore this backup</button></div>`;
    $('bkSure').addEventListener('change', () => { $('bkRestore').disabled = !$('bkSure').checked; });
    $('bkRestore').addEventListener('click', doRestore);
  }

  async function doRestore() {
    if (!pickedFile) return;
    const btn = $('bkRestore');
    if (!confirm('Restore this backup now?\n\nThe current data will be replaced.')) return;
    busy(btn, true, 'Saving safety copy...');
    try {
      const safe = await fetchBackup();
      saveBlob(safe.blob, safe.name.replace('pym-backup-', 'pym-BEFORE-RESTORE-'));
    } catch (e) {
      busy(btn, false);
      if (!confirm('The safety copy of the current data could not be made:\n\n' + e.message + '\n\nRestore anyway WITHOUT a safety copy?')) return;
      busy(btn, true, 'Restoring...');
    }
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Restoring...'; btn.disabled = true;
    let r;
    try {
      const res = await fetch(`${API}?action=restore&confirm=RESTORE`, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: pickedFile });
      r = await res.json();
    } catch (e) { r = { success: false, message: 'Network error during restore. Check the data before trying again.' }; }
    if (r.success) {
      $('bkPreview').innerHTML = `<div class="bk-note ok"><b><i class="fas fa-circle-check"></i> ${esc(r.message)}</b><br>Reload the app so every page shows the restored data.</div>
        <div class="bk-row"><button type="button" class="auth-btn small" onclick="location.reload()"><i class="fas fa-rotate"></i> Reload now</button></div>`;
      $('bkLoadMsg').textContent = ''; $('bkFile').value = ''; pickedFile = null;
    } else {
      busy(btn, false); btn.disabled = !$('bkSure').checked;
      say('bkLoadMsg', r.message, false);
    }
  }

  /* ============================ wire-up ============================ */
  document.addEventListener('DOMContentLoaded', () => {
    if (!$('page-backup-manual')) return;
    buildManual(); buildAuto(); buildLoad();
    document.querySelectorAll('.nav-item[data-page^="backup-"]').forEach(nav => nav.addEventListener('click', () => {
      const t = TITLES[nav.dataset.page];
      if (t) { document.querySelector('.page-title').textContent = t[0]; document.querySelector('.page-subtitle').textContent = t[1]; }
      if (nav.dataset.page === 'backup-auto') loadAuto();
    }));
    runAutoIfDue();
  });
})();
