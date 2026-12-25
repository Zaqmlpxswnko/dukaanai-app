(() => {
  const TOKEN_KEY = 'dukaanai_admin_token';
  const THEME_KEY = 'dukaanai_admin_theme';
  const state = {
    token: sessionStorage.getItem(TOKEN_KEY) || '',
    tab: 'overview',
    user: null,
  };

  const $ = (id) => document.getElementById(id);
  const esc = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
    $('theme-toggle').textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
  }

  let toastTimer;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  async function api(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    const res = await fetch(path, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      logout();
      throw new Error(data.error?.message || 'Session expired');
    }
    if (!res.ok) {
      throw new Error(data.error?.message || `HTTP ${res.status}`);
    }
    return data;
  }

  function logout() {
    state.token = '';
    state.user = null;
    sessionStorage.removeItem(TOKEN_KEY);
    $('app-view').hidden = true;
    $('login-view').hidden = false;
  }

  function showApp() {
    $('login-view').hidden = true;
    $('app-view').hidden = false;
    $('admin-identity').textContent = state.user ? `${state.user.fullName} (${state.user.email})` : '';
    switchTab(state.tab);
  }

  async function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.tab-panel').forEach((s) => { s.hidden = s.id !== `tab-${tab}`; });
    const titles = {
      overview: ['Overview', 'Live operational metrics from PostgreSQL'],
      users: ['Users & Shops', 'Inspect accounts and suspend or reactivate access'],
      plans: ['Plans & Pricing', 'Server-authoritative pricing and entitlements'],
      flags: ['Feature Flags', 'Operational kill-switches across the platform'],
      tickets: ['Support Tickets', 'Respond to user support inquiries'],
      logs: ['Audit Logs', 'Security and administrative action trail'],
    };
    $('page-title').textContent = titles[tab][0];
    $('page-subtitle').textContent = titles[tab][1];

    try {
      if (tab === 'overview') await loadOverview();
      if (tab === 'users') await loadUsers();
      if (tab === 'plans') await loadPlans();
      if (tab === 'flags') await loadFlags();
      if (tab === 'tickets') await loadTickets();
      if (tab === 'logs') await loadLogs();
    } catch (err) {
      toast(`Error: ${err.message}`);
    }
  }

  async function loadOverview() {
    const d = await api('/api/v1/admin/overview');
    const kpis = [
      ['Total Users', d.users.total, `${d.users.newLast7Days} new (7d)`],
      ['Businesses', d.users.businesses, `${d.users.active} active users`],
      ['AI Requests (30d)', d.aiStats.requests30d, `${d.aiStats.cacheHits30d} cache hits`],
      ['AI Spend Today', `$${d.aiStats.costTodayUsd.toFixed(4)}`, `Cap: $${d.aiStats.providers.dailyBudgetUsd.toFixed(2)}`],
      ['AI Fallbacks (30d)', d.aiStats.fallbacks30d, `${d.aiStats.errors30d} provider errors`],
      ['Open Tickets', d.openSupportTickets, 'Awaiting response'],
    ];
    $('kpi-grid').innerHTML = kpis
      .map(([l, v, n]) => `<div class="kpi"><div class="kpi-label">${esc(l)}</div><div class="kpi-value">${esc(v)}</div><div class="kpi-note">${esc(n)}</div></div>`)
      .join('');

    const maxCount = Math.max(1, ...d.subscriptionsByPlan.map((p) => p.count));
    $('plan-chart').innerHTML = d.subscriptionsByPlan.length
      ? d.subscriptionsByPlan
          .map((p) => {
            const pct = Math.round((p.count / maxCount) * 100);
            return `<div class="bar-row"><div class="bar-meta"><strong>${esc(p.planCode)}</strong><span>${p.count} shop(s)</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>`;
          })
          .join('')
      : '<p class="muted small">No subscriptions recorded yet.</p>';

    const prov = d.aiStats.providers;
    $('ai-status').innerHTML = `
      <div><strong>Routing mode:</strong> <span class="badge">${esc(prov.configuredMode)}</span></div>
      <div><strong>Active external provider:</strong> ${prov.activeExternalProvider ? `<span class="badge badge-ok">${esc(prov.activeExternalProvider)}</span>` : '<span class="badge">local-template fallback</span>'}</div>
      <div class="small muted">30-day estimated cost: $${d.aiStats.cost30dUsd.toFixed(4)}</div>
      <div class="row-gap">${prov.availableProviders.map((p) => `<span class="badge ${p.configured ? 'badge-ok' : ''}">${esc(p.name)}: ${p.configured ? 'ready' : 'not set'}</span>`).join('')}</div>
    `;

    $('abuse-list').innerHTML = d.abuseSignals.length
      ? `<table><thead><tr><th>Shop</th><th>Hits (24h)</th><th>Blocked</th></tr></thead><tbody>${d.abuseSignals
          .map((a) => `<tr><td>${esc(a.name)}</td><td>${a.hits_24h}</td><td><span class="badge badge-warn">${a.blocked_24h}</span></td></tr>`)
          .join('')}</tbody></table>`
      : '<p class="muted small">No abnormal quota bursts detected in the last 24 hours.</p>';

    $('error-list').innerHTML = d.recentErrors.length
      ? `<table><thead><tr><th>Module</th><th>Status</th><th>Code</th></tr></thead><tbody>${d.recentErrors
          .map((e) => `<tr><td>${esc(e.module)}</td><td><span class="badge badge-warn">${esc(e.status)}</span></td><td class="small muted">${esc(e.error_code || '-')}</td></tr>`)
          .join('')}</tbody></table>`
      : '<p class="muted small">No recent AI errors or blocks.</p>';
  }

  async function loadUsers() {
    const q = $('user-search').value.trim();
    const d = await api(`/api/v1/admin/users${q ? `?search=${encodeURIComponent(q)}` : ''}`);
    $('users-table').innerHTML = d.users.length
      ? `<table><thead><tr><th>Name / Email</th><th>Shop</th><th>Plan</th><th>Role</th><th>Status</th><th>Action</th></tr></thead><tbody>${d.users
          .map((u) => `<tr>
            <td><strong>${esc(u.full_name)}</strong><div class="small muted">${esc(u.email)}</div></td>
            <td>${esc(u.business_name || '—')}<div class="small muted">${esc(u.business_category || '')}</div></td>
            <td><span class="badge">${esc(u.plan_code || 'NONE')}</span></td>
            <td>${esc(u.role)}</td>
            <td><span class="badge ${u.is_active ? 'badge-ok' : 'badge-warn'}">${u.is_active ? 'active' : 'suspended'}</span></td>
            <td>${u.role === 'admin' ? '<span class="small muted">protected</span>' : `<button class="btn ${u.is_active ? 'btn-danger' : 'btn-secondary'} small-btn" data-toggle-user="${esc(u.id)}" data-next-active="${!u.is_active}">${u.is_active ? 'Suspend' : 'Activate'}</button>`}</td>
          </tr>`)
          .join('')}</tbody></table>`
      : '<p class="muted small">No matching users found.</p>';

    $('users-table').querySelectorAll('[data-toggle-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.toggleUser;
        const isActive = btn.dataset.nextActive === 'true';
        await api(`/api/v1/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) });
        toast(isActive ? 'User reactivated' : 'User suspended');
        await loadUsers();
      });
    });
  }

  async function loadPlans() {
    const d = await api('/api/v1/admin/plans');
    $('plans-grid').innerHTML = d.plans
      .map((p) => {
        const rupees = p.price_inr_paise != null ? Math.round(p.price_inr_paise / 100) : 0;
        return `<form class="plan-card" data-plan-code="${esc(p.code)}">
          <div class="row-gap" style="justify-content:space-between;">
            <strong>${esc(p.display_name)} (${esc(p.code)})</strong>
            <span class="badge ${p.is_active ? 'badge-ok' : ''}">${p.is_active ? 'active' : 'hidden'}</span>
          </div>
          <label class="field"><span>Monthly Price (INR ₹)</span><input name="priceInr" type="number" min="0" value="${rupees}"></label>
          <label class="field"><span>Poster Limit / mo</span><input name="posters" type="number" min="0" value="${p.limits_json.monthly_poster_limit}"></label>
          <label class="field"><span>AI Text Limit / mo</span><input name="texts" type="number" min="0" value="${p.limits_json.monthly_ai_text_limit}"></label>
          <label class="field"><span>Max Staff</span><input name="staff" type="number" min="1" value="${p.limits_json.max_staff}"></label>
          <button type="submit" class="btn btn-primary small-btn">Save ${esc(p.code)}</button>
        </form>`;
      })
      .join('');

    $('plans-grid').querySelectorAll('form[data-plan-code]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = form.dataset.planCode;
        const plan = d.plans.find((x) => x.code === code);
        const fd = new FormData(form);
        await api(`/api/v1/admin/plans/${code}`, {
          method: 'PATCH',
          body: JSON.stringify({
            priceInrPaise: Number(fd.get('priceInr')) * 100,
            limits: {
              ...plan.limits_json,
              monthly_poster_limit: Number(fd.get('posters')),
              monthly_ai_text_limit: Number(fd.get('texts')),
              max_staff: Number(fd.get('staff')),
            },
          }),
        });
        toast(`Updated ${code} plan`);
        await loadPlans();
      });
    });
  }

  async function loadFlags() {
    const d = await api('/api/v1/admin/feature-flags');
    $('flags-list').innerHTML = d.flags
      .map((f) => `<div class="flag-row">
        <div><strong>${esc(f.key)}</strong><div class="small muted">${esc(f.description)}</div></div>
        <button class="btn ${f.enabled ? 'btn-primary' : 'btn-secondary'} small-btn" data-flag-key="${esc(f.key)}" data-next-enabled="${!f.enabled}">${f.enabled ? 'Enabled' : 'Disabled'}</button>
      </div>`)
      .join('');
    $('flags-list').querySelectorAll('[data-flag-key]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/v1/admin/feature-flags/${btn.dataset.flagKey}`, {
          method: 'PATCH',
          body: JSON.stringify({ enabled: btn.dataset.nextEnabled === 'true' }),
        });
        toast(`Flag ${btn.dataset.flagKey} updated`);
        await loadFlags();
      });
    });
  }

  async function loadTickets() {
    const d = await api('/api/v1/admin/tickets');
    $('tickets-table').innerHTML = d.tickets.length
      ? `<table><thead><tr><th>Subject</th><th>From</th><th>Message</th><th>Status</th><th>Update</th></tr></thead><tbody>${d.tickets
          .map((t) => `<tr>
            <td><strong>${esc(t.subject)}</strong></td>
            <td class="small">${esc(t.user_email || '—')}<div class="muted">${esc(t.business_name || '')}</div></td>
            <td class="small">${esc(t.message)}</td>
            <td><span class="badge">${esc(t.status)}</span></td>
            <td><select data-ticket-id="${esc(t.id)}">${['open', 'in_progress', 'resolved', 'closed']
              .map((s) => `<option value="${s}" ${t.status === s ? 'selected' : ''}>${s}</option>`)
              .join('')}</select></td>
          </tr>`)
          .join('')}</tbody></table>`
      : '<p class="muted small">No support tickets submitted.</p>';
    $('tickets-table').querySelectorAll('[data-ticket-id]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        await api(`/api/v1/admin/tickets/${sel.dataset.ticketId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: sel.value }),
        });
        toast('Ticket status updated');
      });
    });
  }

  async function loadLogs() {
    const d = await api('/api/v1/admin/audit-logs');
    $('logs-table').innerHTML = d.logs.length
      ? `<table><thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Target</th></tr></thead><tbody>${d.logs
          .map((l) => `<tr><td class="small muted">${esc(new Date(l.created_at).toLocaleString())}</td><td><strong>${esc(l.action)}</strong></td><td class="small">${esc(l.actor_email || 'system')}</td><td class="small muted">${esc(l.target_type || '')} ${esc((l.target_id || '').slice(0, 8))}</td></tr>`)
          .join('')}</tbody></table>`
      : '<p class="muted small">No audit entries yet.</p>';
  }

  // Event bindings
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('login-error').hidden = true;
    try {
      const data = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: $('login-email').value.trim(),
          password: $('login-password').value,
          deviceLabel: 'Admin Console',
        }),
      }).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error?.message || 'Sign-in failed');
        return j;
      });
      if (data.user.role !== 'admin') {
        throw new Error('This account does not have administrator privileges.');
      }
      state.token = data.tokens.accessToken;
      state.user = data.user;
      sessionStorage.setItem(TOKEN_KEY, state.token);
      showApp();
    } catch (err) {
      $('login-error').textContent = err.message;
      $('login-error').hidden = false;
    }
  });

  document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $('refresh-btn').addEventListener('click', () => switchTab(state.tab));
  $('user-search-btn').addEventListener('click', () => loadUsers());
  $('logout-btn').addEventListener('click', logout);
  $('theme-toggle').addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

  applyTheme(localStorage.getItem(THEME_KEY) || 'light');

  if (state.token) {
    api('/api/v1/auth/me')
      .then((me) => {
        if (me.user.role !== 'admin') throw new Error('Forbidden');
        state.user = me.user;
        showApp();
      })
      .catch(() => logout());
  }
})();
