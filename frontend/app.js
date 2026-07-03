const API_BASE = '/api';

async function fetchEmployees() {
  const res = await fetch(`${API_BASE}/employees`);
  return res.json();
}

async function fetchLeaveRequests(status = 'approved') {
  const res = await fetch(`${API_BASE}/leave-requests?days=30&status=${status}`);
  return res.json();
}

async function submitLeaveRequest(payload) {
  const res = await fetch(`${API_BASE}/leave-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json();
  return { ok: res.ok, body };
}

async function approveRequest(id) {
  const res = await fetch(`${API_BASE}/leave-requests/${id}/approve`, { method: 'POST' });
  const body = await res.json();
  return { ok: res.ok, body };
}

async function rejectRequest(id) {
  const res = await fetch(`${API_BASE}/leave-requests/${id}/reject`, { method: 'POST' });
  const body = await res.json();
  return { ok: res.ok, body };
}

async function populateEmployeeSelect() {
  const employees = await fetchEmployees();
  const select = document.getElementById('employee-select');
  select.innerHTML = employees
    .map((e) => `<option value="${e.id}">${e.name} (${e.team})</option>`)
    .join('');
}

function formatToday() {
  return new Date().toISOString().slice(0, 10);
}

function setTodayUI() {
  const today = formatToday();
  const subtitle = document.querySelector('.subtitle');
  const todayDate = document.getElementById('today-date');
  const startInput = document.getElementById('start-date');
  const endInput = document.getElementById('end-date');

  if (subtitle) {
    subtitle.textContent = `Next 30 days, all teams — today: ${today}`;
  }
  if (todayDate) {
    todayDate.textContent = `Today: ${today}`;
  }
  if (startInput && endInput) {
    startInput.min = today;
    endInput.min = today;
    startInput.addEventListener('change', () => {
      endInput.min = startInput.value || today;
      if (endInput.value && endInput.value < startInput.value) {
        endInput.value = startInput.value;
      }
    });
  }
}

async function renderApprovedTable() {
  const requests = await fetchLeaveRequests('approved');
  const tbody = document.getElementById('approved-table-body');

  if (requests.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6">No approved leave in the next 30 days.</td></tr>';
    return;
  }

  tbody.innerHTML = requests
    .map((r) => `
      <tr>
        <td>${r.employee_name}</td>
        <td>${r.team}</td>
        <td>${r.start_date}</td>
        <td>${r.end_date}</td>
        <td class="status-${r.status}">${r.status}</td>
        <td>${r.reason ?? ''}</td>
      </tr>`)
    .join('');
}

async function renderPendingTable() {
  const requests = await fetchLeaveRequests('pending');
  const tbody = document.getElementById('pending-table-body');

  if (requests.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7">No pending or upcoming leave requests.</td></tr>';
    return;
  }

  tbody.innerHTML = requests
    .map((r) => {
      const actions = `
        <button class="action-btn" data-action="approve" data-id="${r.id}">Approve</button>
        <button class="action-btn" data-action="reject" data-id="${r.id}">Reject</button>`;
      return `
        <tr>
          <td>${r.employee_name}</td>
          <td>${r.team}</td>
          <td>${r.start_date}</td>
          <td>${r.end_date}</td>
          <td class="status-${r.status}">${r.status}</td>
          <td>${r.reason ?? ''}</td>
          <td>${actions}</td>
        </tr>`;
    })
    .join('');

  tbody.querySelectorAll('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      const { ok, body } = action === 'approve' ? await approveRequest(id) : await rejectRequest(id);
      if (!ok) {
        alert(body.error || 'Action failed.');
      }
      await renderPendingTable();
      await renderApprovedTable();
    });
  });
}

document.getElementById('leave-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const employee_id = document.getElementById('employee-select').value;
  const start_date = document.getElementById('start-date').value;
  const end_date = document.getElementById('end-date').value;
  const reason = document.getElementById('reason').value;
  const feedback = document.getElementById('submit-feedback');

  const { ok, body } = await submitLeaveRequest({ employee_id, start_date, end_date, reason });

  if (ok) {
    feedback.textContent = 'Request submitted (pending approval).';
    feedback.style.color = '#1a7f37';
    document.getElementById('leave-form').reset();
    await renderPendingTable();
  } else {
    feedback.textContent = body.error || 'Submission failed.';
    feedback.style.color = '#cf222e';
  }
});

(async function init() {
  setTodayUI();
  await populateEmployeeSelect();
  await renderApprovedTable();
  await renderPendingTable();
})();
