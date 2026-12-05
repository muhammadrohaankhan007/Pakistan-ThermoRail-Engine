/**
 * Governance, Admin-Provisioned Accounts, Audit/Activity Logs & Uptime/Backups Console
 * Connects to `backend/server.py` (SQLite persistence at http://127.0.0.1:8787 by default).
 * Degrades cleanly on static GitHub Pages without throwing runtime console errors.
 */

const OPS_API_BASE = (import.meta.env.VITE_OPS_API_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'thermorail_ops_token';

export function isLocalBackendPossible() {
  if (import.meta.env.VITE_OPS_API_URL) return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '';
}

const LOCAL_ONLY_MSG = 'Operations console is only available when the local backend is running.';

let currentToken = null;
let currentUser = null;
let backendOnline = false;
let isInitialized = true;
let activeTab = 'accounts';

function esc(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getToken() {
  if (currentToken) return currentToken;
  try {
    currentToken = localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    currentToken = null;
  }
  return currentToken;
}

function setToken(token) {
  currentToken = token;
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

async function apiRequest(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const tok = getToken();
  if (tok) headers.Authorization = `Bearer ${tok}`;
  const resp = await fetch(`${OPS_API_BASE}${path}`, { ...options, headers });
  const text = await resp.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!resp.ok) {
    const err = new Error(data.error || `HTTP ${resp.status}`);
    err.status = resp.status;
    throw err;
  }
  return data;
}

/**
 * Logs an operational activity event to SQLite if an authorized user is signed in.
 */
export async function recordAuthorizedActivity(action, corridorOrTarget = '', details = '') {
  if (!backendOnline || !currentUser || !getToken()) return;
  try {
    await apiRequest('/api/activity-logs', {
      method: 'POST',
      body: JSON.stringify({
        action,
        corridor_or_target: corridorOrTarget,
        details,
      }),
    });
  } catch {
    // Non-blocking operational telemetry
  }
}

function setFeedback(elId, msg, isError = false) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
  el.classList.toggle('error', isError);
  el.classList.toggle('success', !isError);
}

function updateTopButtonBadge() {
  const btn = document.getElementById('ops-console-toggle-btn');
  const label = document.getElementById('ops-btn-user-label');
  if (!btn || !label) return;
  if (currentUser) {
    label.textContent = `${currentUser.username} (${currentUser.role})`;
    btn.classList.add('authenticated');
  } else {
    label.textContent = label.dataset.defaultLabel || 'Admin / Ops';
    btn.classList.remove('authenticated');
  }
}

async function refreshAuthStatus() {
  const statusPill = document.getElementById('ops-backend-status');
  if (!isLocalBackendPossible()) {
    backendOnline = false;
    currentUser = null;
    if (statusPill) {
      statusPill.textContent = 'Local backend not running';
      statusPill.className = 'ops-status-pill offline';
    }
    updateTopButtonBadge();
    renderAccountsTab();
    return;
  }
  try {
    const st = await apiRequest('/api/auth/status');
    backendOnline = true;
    isInitialized = Boolean(st.initialized);
    if (statusPill) {
      statusPill.textContent = `Local SQLite (${st.total_users} users)`;
      statusPill.className = 'ops-status-pill online';
    }
    if (getToken()) {
      try {
        const me = await apiRequest('/api/auth/me');
        currentUser = me.user;
      } catch {
        setToken(null);
        currentUser = null;
      }
    }
  } catch {
    backendOnline = false;
    currentUser = null;
    if (statusPill) {
      statusPill.textContent = 'Local backend not running';
      statusPill.className = 'ops-status-pill offline';
    }
  }
  updateTopButtonBadge();
  renderAccountsTab();
}

async function renderAccountsTab() {
  const bootstrapBox = document.getElementById('ops-bootstrap-box');
  const loginBox = document.getElementById('ops-login-box');
  const sessionBox = document.getElementById('ops-session-box');
  const provisionBox = document.getElementById('ops-provision-box');
  const usersTableBody = document.getElementById('ops-users-tbody');
  const offlineBox = document.getElementById('ops-offline-notice');

  if (offlineBox) offlineBox.style.display = backendOnline ? 'none' : 'block';
  if (!backendOnline) {
    if (bootstrapBox) bootstrapBox.style.display = 'none';
    if (loginBox) loginBox.style.display = 'none';
    if (sessionBox) sessionBox.style.display = 'none';
    if (provisionBox) provisionBox.style.display = 'none';
    return;
  }

  if (bootstrapBox) bootstrapBox.style.display = !isInitialized && !currentUser ? 'block' : 'none';
  if (loginBox) loginBox.style.display = isInitialized && !currentUser ? 'block' : 'none';
  if (sessionBox) sessionBox.style.display = currentUser ? 'flex' : 'none';

  if (currentUser) {
    const whoEl = document.getElementById('ops-signed-in-who');
    if (whoEl) whoEl.textContent = `${currentUser.display_name} (@${currentUser.username}) — ${currentUser.role.toUpperCase()}`;
  }

  const isAdmin = currentUser && currentUser.role === 'admin';
  if (provisionBox) provisionBox.style.display = isAdmin ? 'block' : 'none';

  if (isAdmin && usersTableBody) {
    try {
      const data = await apiRequest('/api/users');
      usersTableBody.innerHTML = '';
      for (const u of data.users || []) {
        const tr = document.createElement('tr');
        const nextStatus = u.status === 'active' ? 'suspended' : 'active';
        const btnLabel = u.status === 'active' ? 'Suspend' : 'Activate';
        const isSelf = u.id === currentUser.id;
        tr.innerHTML = `
          <td><strong>${esc(u.username)}</strong><br><span class="ops-sub">${esc(u.display_name)}</span></td>
          <td><span class="ops-role-badge role-${esc(u.role)}">${esc(u.role)}</span></td>
          <td><span class="ops-state-badge state-${esc(u.status)}">${esc(u.status)}</span></td>
          <td class="ops-sub">${esc(u.created_by)}</td>
          <td>
            ${isSelf ? '<span class="ops-sub">Current</span>' : `<button type="button" class="ops-mini-btn" data-uid="${u.id}" data-next="${nextStatus}">${btnLabel}</button>`}
          </td>
        `;
        const btn = tr.querySelector('.ops-mini-btn');
        if (btn) {
          btn.addEventListener('click', async () => {
            try {
              await apiRequest(`/api/users/${u.id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status: nextStatus }),
              });
              await renderAccountsTab();
            } catch (err) {
              setFeedback('ops-provision-feedback', err.message, true);
            }
          });
        }
        usersTableBody.appendChild(tr);
      }
    } catch (err) {
      usersTableBody.innerHTML = `<tr><td colspan="5" class="ops-sub">${esc(err.message)}</td></tr>`;
    }
  }
}

async function renderAuditLogsTab() {
  const tbody = document.getElementById('ops-audit-tbody');
  const gateMsg = document.getElementById('ops-audit-gate');
  if (!tbody) return;
  if (!backendOnline || !currentUser || currentUser.role !== 'admin') {
    if (gateMsg) gateMsg.style.display = 'block';
    tbody.innerHTML = '';
    return;
  }
  if (gateMsg) gateMsg.style.display = 'none';
  const actionFilter = document.getElementById('ops-audit-action-filter')?.value || '';
  const actorFilter = document.getElementById('ops-audit-actor-filter')?.value || '';
  const qs = new URLSearchParams();
  if (actionFilter) qs.set('action', actionFilter);
  if (actorFilter) qs.set('actor', actorFilter);
  try {
    const data = await apiRequest(`/api/audit-logs?${qs.toString()}`);
    tbody.innerHTML = (data.audit_logs || [])
      .map(
        (r) => `
        <tr>
          <td class="ops-mono">${esc(r.timestamp.replace('T', ' ').replace('Z', ''))}</td>
          <td>${esc(r.actor)} <span class="ops-sub">(${esc(r.actor_role)})</span></td>
          <td><span class="ops-action-pill">${esc(r.action)}</span></td>
          <td>${esc(r.target || '—')}</td>
          <td class="ops-sub">${esc(r.details || '')}</td>
        </tr>`
      )
      .join('') || '<tr><td colspan="5" class="ops-sub">No audit records match filter.</td></tr>';
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="ops-sub">${esc(err.message)}</td></tr>`;
  }
}

async function renderActivityLogsTab() {
  const tbody = document.getElementById('ops-activity-tbody');
  const gateMsg = document.getElementById('ops-activity-gate');
  if (!tbody) return;
  if (!backendOnline || !currentUser) {
    if (gateMsg) gateMsg.style.display = 'block';
    tbody.innerHTML = '';
    return;
  }
  if (gateMsg) gateMsg.style.display = 'none';
  const actionFilter = document.getElementById('ops-activity-action-filter')?.value || '';
  const actorFilter = document.getElementById('ops-activity-actor-filter')?.value || '';
  const qs = new URLSearchParams();
  if (actionFilter) qs.set('action', actionFilter);
  if (actorFilter) qs.set('actor', actorFilter);
  try {
    const data = await apiRequest(`/api/activity-logs?${qs.toString()}`);
    tbody.innerHTML = (data.activity_logs || [])
      .map(
        (r) => `
        <tr>
          <td class="ops-mono">${esc(r.timestamp.replace('T', ' ').replace('Z', ''))}</td>
          <td>${esc(r.actor)} <span class="ops-sub">(${esc(r.actor_role)})</span></td>
          <td><span class="ops-action-pill act">${esc(r.action)}</span></td>
          <td>${esc(r.corridor_or_target || '—')}</td>
          <td class="ops-sub">${esc(r.details || '')}</td>
        </tr>`
      )
      .join('') || '<tr><td colspan="5" class="ops-sub">No activity records yet. Interact with the map while signed in.</td></tr>';
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="ops-sub">${esc(err.message)}</td></tr>`;
  }
}

async function renderUptimeAndBackupsTab() {
  const uptimeKpi = document.getElementById('ops-uptime-pct');
  const latKpi = document.getElementById('ops-avg-latency');
  const checksKpi = document.getElementById('ops-total-checks');
  const targetsTbody = document.getElementById('ops-uptime-targets-tbody');
  const backupsTbody = document.getElementById('ops-backups-tbody');
  const createBackupBtn = document.getElementById('ops-create-backup-btn');

  if (!backendOnline) {
    if (targetsTbody) targetsTbody.innerHTML = `<tr><td colspan="4" class="ops-sub">${LOCAL_ONLY_MSG}</td></tr>`;
    if (backupsTbody) backupsTbody.innerHTML = `<tr><td colspan="5" class="ops-sub">${LOCAL_ONLY_MSG}</td></tr>`;
    return;
  }

  try {
    const up = await apiRequest('/api/uptime');
    const totalChecks = Number(up.total_checks || 0);
    if (uptimeKpi) uptimeKpi.textContent = totalChecks > 0 ? `${Number(up.uptime_pct || 0).toFixed(1)}%` : '—';
    if (latKpi) latKpi.textContent = totalChecks > 0 ? `${Number(up.avg_latency_ms || 0).toFixed(1)} ms` : '—';
    if (checksKpi) checksKpi.textContent = String(totalChecks);
    if (targetsTbody) {
      targetsTbody.innerHTML = (up.targets || [])
        .map((t) => {
          const pct = t.total_checks > 0 ? `${((t.up_checks / t.total_checks) * 100).toFixed(1)}%` : '—';
          return `
            <tr>
              <td><strong>${esc(t.target_name)}</strong></td>
              <td>${pct} (${t.up_checks}/${t.total_checks})</td>
              <td class="ops-mono">${t.avg_latency_ms} ms</td>
              <td class="ops-mono ops-sub">${esc((t.last_checked || '').replace('T', ' ').replace('Z', ''))}</td>
            </tr>`;
        })
        .join('') || '<tr><td colspan="4" class="ops-sub">No probes recorded yet.</td></tr>';
    }
  } catch (err) {
    if (targetsTbody) targetsTbody.innerHTML = `<tr><td colspan="4" class="ops-sub">${esc(err.message)}</td></tr>`;
  }

  const isAdmin = currentUser && currentUser.role === 'admin';
  if (createBackupBtn) createBackupBtn.disabled = !isAdmin;

  if (!currentUser) {
    if (backupsTbody) backupsTbody.innerHTML = '<tr><td colspan="5" class="ops-sub">Sign in as an authorized user to view/download backup snapshots.</td></tr>';
    return;
  }

  try {
    const bk = await apiRequest('/api/backups');
    if (!backupsTbody) return;
    backupsTbody.innerHTML = '';
    for (const b of bk.backups || []) {
      const tr = document.createElement('tr');
      const kb = (b.size_bytes / 1024).toFixed(1);
      tr.innerHTML = `
        <td class="ops-mono">${esc(b.filename)}</td>
        <td class="ops-mono">${kb} KB</td>
        <td class="ops-mono ops-sub" title="${esc(b.sha256)}">${esc(b.sha256.slice(0, 12))}…</td>
        <td class="ops-sub">${esc((b.verified_at || '—').replace('T', ' ').replace('Z', ''))}</td>
        <td class="ops-btn-cell">
          <button type="button" class="ops-mini-btn act-dl">Download</button>
          <button type="button" class="ops-mini-btn act-ver">Verify</button>
          ${isAdmin ? '<button type="button" class="ops-mini-btn act-res">Restore</button>' : ''}
        </td>
      `;
      tr.querySelector('.act-dl')?.addEventListener('click', async () => {
        try {
          const resp = await fetch(`${OPS_API_BASE}/api/backups/${b.id}/download`, {
            headers: { Authorization: `Bearer ${getToken()}` },
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const blob = await resp.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = b.filename;
          a.click();
          URL.revokeObjectURL(url);
          setFeedback('ops-backup-feedback', `Downloaded ${b.filename}`, false);
        } catch (err) {
          setFeedback('ops-backup-feedback', err.message, true);
        }
      });
      tr.querySelector('.act-ver')?.addEventListener('click', async () => {
        try {
          const res = await apiRequest(`/api/backups/${b.id}/verify`, { method: 'POST', body: '{}' });
          setFeedback('ops-backup-feedback', `SHA-256 Verification (${res.filename}): ${res.valid ? 'VALID ✓' : 'FAILED'}`, !res.valid);
          await renderUptimeAndBackupsTab();
        } catch (err) {
          setFeedback('ops-backup-feedback', err.message, true);
        }
      });
      tr.querySelector('.act-res')?.addEventListener('click', async () => {
        try {
          const res = await apiRequest(`/api/backups/${b.id}/restore`, { method: 'POST', body: '{}' });
          setFeedback('ops-backup-feedback', `Verified & reconciled ${res.reconciled_users} user records from ${res.filename}`, false);
          await renderAccountsTab();
        } catch (err) {
          setFeedback('ops-backup-feedback', err.message, true);
        }
      });
      backupsTbody.appendChild(tr);
    }
    if (!(bk.backups || []).length) {
      backupsTbody.innerHTML = '<tr><td colspan="5" class="ops-sub">No backup snapshots created yet.</td></tr>';
    }
  } catch (err) {
    if (backupsTbody) backupsTbody.innerHTML = `<tr><td colspan="5" class="ops-sub">${esc(err.message)}</td></tr>`;
  }
}

async function switchTab(tabName) {
  activeTab = tabName;
  document.querySelectorAll('.ops-tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.ops-tab-pane').forEach((pane) => {
    pane.style.display = pane.dataset.pane === tabName ? 'flex' : 'none';
  });
  if (tabName === 'accounts') await renderAccountsTab();
  else if (tabName === 'audit') await renderAuditLogsTab();
  else if (tabName === 'activity') await renderActivityLogsTab();
  else if (tabName === 'uptime') await renderUptimeAndBackupsTab();
}

export function initOpsConsole() {
  const modal = document.getElementById('ops-console-modal');
  const openBtn = document.getElementById('ops-console-toggle-btn');
  const closeBtn = document.getElementById('ops-console-close-btn');

  let lastTriggerEl = null;
  const closeModal = () => {
    if (!modal || modal.style.display === 'none') return;
    modal.style.display = 'none';
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
      lastTriggerEl.focus();
      lastTriggerEl = null;
    }
  };

  if (openBtn && modal) {
    openBtn.addEventListener('click', async () => {
      lastTriggerEl = document.activeElement || openBtn;
      modal.style.display = 'flex';
      closeBtn?.focus();
      await refreshAuthStatus();
      await switchTab(activeTab);
    });
  }
  if (closeBtn && modal) {
    closeBtn.addEventListener('click', closeModal);
  }
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.style.display !== 'none') {
        closeModal();
      }
    });
  }

  document.querySelectorAll('.ops-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // First-Time Admin Bootstrap Form
  document.getElementById('ops-bootstrap-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('ops-boot-user')?.value.trim();
    const display_name = document.getElementById('ops-boot-name')?.value.trim();
    const password = document.getElementById('ops-boot-pass')?.value || '';
    try {
      const res = await apiRequest('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ username, display_name, password }),
      });
      setToken(res.token);
      currentUser = res.user;
      isInitialized = true;
      setFeedback('ops-auth-feedback', `Admin account '@${res.user.username}' initialized.`, false);
      await refreshAuthStatus();
    } catch (err) {
      setFeedback('ops-auth-feedback', err.message, true);
    }
  });

  // Authorized Login Form (Admin or Admin-provisioned users only)
  document.getElementById('ops-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('ops-login-user')?.value.trim();
    const password = document.getElementById('ops-login-pass')?.value || '';
    try {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setToken(res.token);
      currentUser = res.user;
      document.getElementById('ops-login-pass').value = '';
      setFeedback('ops-auth-feedback', `Signed in as @${res.user.username} (${res.user.role}).`, false);
      await refreshAuthStatus();
    } catch (err) {
      setFeedback('ops-auth-feedback', err.message, true);
    }
  });

  // Logout
  document.getElementById('ops-logout-btn')?.addEventListener('click', async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', body: '{}' });
    } catch {
      // ignore
    }
    setToken(null);
    currentUser = null;
    setFeedback('ops-auth-feedback', 'Signed out cleanly.', false);
    await refreshAuthStatus();
  });

  // Admin-Only User Provisioning Form
  document.getElementById('ops-provision-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('ops-new-user')?.value.trim();
    const display_name = document.getElementById('ops-new-name')?.value.trim();
    const role = document.getElementById('ops-new-role')?.value || 'operator';
    const password = document.getElementById('ops-new-pass')?.value || '';
    try {
      const res = await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({ username, display_name, role, password }),
      });
      document.getElementById('ops-new-user').value = '';
      document.getElementById('ops-new-name').value = '';
      document.getElementById('ops-new-pass').value = '';
      setFeedback('ops-provision-feedback', `Provisioned @${res.user.username} (${res.user.role}).`, false);
      await renderAccountsTab();
    } catch (err) {
      setFeedback('ops-provision-feedback', err.message, true);
    }
  });

  // Log Filters
  document.getElementById('ops-audit-refresh-btn')?.addEventListener('click', renderAuditLogsTab);
  document.getElementById('ops-activity-refresh-btn')?.addEventListener('click', renderActivityLogsTab);

  // Uptime Check & Backup Create
  document.getElementById('ops-run-uptime-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('ops-run-uptime-btn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Probing...';
    }
    try {
      await apiRequest('/api/uptime/check', { method: 'POST', body: JSON.stringify({ check_remote_api: true }) });
      await renderUptimeAndBackupsTab();
    } catch (err) {
      setFeedback('ops-backup-feedback', err.message, true);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Run Health Check';
      }
    }
  });

  document.getElementById('ops-create-backup-btn')?.addEventListener('click', async () => {
    try {
      const res = await apiRequest('/api/backups', { method: 'POST', body: '{}' });
      setFeedback('ops-backup-feedback', `Created snapshot ${res.backup.filename} (${res.backup.sha256.slice(0, 10)}…)`, false);
      await renderUptimeAndBackupsTab();
    } catch (err) {
      setFeedback('ops-backup-feedback', err.message, true);
    }
  });

  // Silent initial check so activity logging works immediately if session token exists
  refreshAuthStatus();
}
