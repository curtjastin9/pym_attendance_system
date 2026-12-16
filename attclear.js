/* "Clear All" button for slot attendance and event attendance. Marks every row as NOT marked (not present, absent or excused). Load last. */
(function () {
  const css = '.att-quick-btn.clear-all{background:var(--surface-2,#F1F5F9);color:var(--text-mid,#475569);border:1.5px solid var(--border,#E2E8F0)}.att-quick-btn.clear-all:hover{background:var(--bg,#E2E8F0)}';
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function clearAll(tbody) {
    if (!tbody) return;
    tbody.querySelectorAll('tr[data-member-id]').forEach(row => {
      row.dataset.status = '';
      row.querySelectorAll('.att-seg button').forEach(b => b.classList.remove('active'));
      const ti = row.querySelector('input[type="time"]');
      if (ti) { ti.value = ''; ti.disabled = true; }
      const rs = row.querySelector('.att-reason');
      if (rs) { rs.value = ''; rs.classList.add('hidden'); }
    });
  }

  function add(afterId, tbodyId, id) {
    const ref = document.getElementById(afterId);
    if (!ref || document.getElementById(id)) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = id; b.className = 'att-quick-btn clear-all';
    b.innerHTML = '<i class="fas fa-eraser"></i> Clear All';
    b.addEventListener('click', () => clearAll(document.getElementById(tbodyId)));
    ref.parentElement.appendChild(b);
  }

  document.addEventListener('DOMContentLoaded', () => {
    add('markAllAbsentBtn', 'attendanceTableBody', 'clearAllBtn');
    add('evMarkAllAbsentBtn', 'evAttTableBody', 'evClearAllBtn');
  });
})();
