/* Admin: manage users — search, roles, block / unblock, delete, recent activity */
(async () => {
  const { $, $$, escapeHTML, loadingHTML, requireLogin, toast, price } = TW;
  const me = await requireLogin({ admin: true });

  const rows = $('#userRows');
  let q = '', role = 'all', state = 'all', page = 1;
  let openId = null;

  const date = d => I18N.fmtDate(new Date(d), { day: 'numeric', month: 'short', year: 'numeric' });
  const dateTime = d => `${date(d)}, ${new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baku' })}`;
  const initial = u => escapeHTML((u.name || u.email || '?').trim().charAt(0).toUpperCase());
  const isMe = u => me && String(u.id) === String(me.id);

  const avatar = u => u.avatarUrl
    ? `<span class="avatar"><img src="${escapeHTML(u.avatarUrl)}" alt="" referrerpolicy="no-referrer" /></span>`
    : `<span class="avatar">${initial(u)}</span>`;

  const badges = u => [
    u.blocked ? `<span class="status status-declined">${escapeHTML(t('ausers.blocked'))}</span>` : '',
    !u.emailVerified ? `<span class="status status-pending">${escapeHTML(t('ausers.unverified'))}</span>` : '',
  ].join(' ');

  function renderStats(s) {
    const item = (n, key, value) => `<button type="button" class="stat-box" data-state="${value}"><strong>${n}</strong><span>${escapeHTML(t(key))}</span></button>`;
    $('#userStats').innerHTML =
      item(s.total, 'ausers.statTotal', 'all') +
      `<div class="stat-box"><strong>${s.admins}</strong><span>${escapeHTML(t('ausers.statAdmins'))}</span></div>` +
      item(s.blocked, 'ausers.blocked', 'blocked') +
      item(s.unverified, 'ausers.unverified', 'unverified');
  }

  function actions(u) {
    if (isMe(u)) return `<span class="muted">${escapeHTML(t('ausers.you'))}</span>`;
    const b = (act, key, cls = 'btn-ghost', to = '') => `<button type="button" class="btn ${cls} btn-sm" data-act="${act}" data-id="${u.id}"${to ? ` data-to="${to}"` : ''}>${escapeHTML(t(key))}</button>`;
    return `<div class="actions">
      ${b('toggle', 'ausers.details')}
      ${u.role === 'admin' ? b('role', 'ausers.makeUser', 'btn-ghost', 'user') : b('role', 'ausers.makeAdmin', 'btn-ghost', 'admin')}
      ${u.blocked ? b('block', 'ausers.unblock', 'btn-primary', 'off') : b('block', 'ausers.block', 'btn-danger', 'on')}
    </div>`;
  }

  const row = u => `
    <tr data-row="${u.id}" class="${u.blocked ? 'is-blocked' : ''}">
      <td><div class="user-cell">${avatar(u)}<div>
        <strong>${escapeHTML(u.name)}</strong>${isMe(u) ? ` <span class="muted">(${escapeHTML(t('ausers.you'))})</span>` : ''}<br />
        <span class="muted">${escapeHTML(u.email)}</span>${u.phone ? `<br /><a class="link" href="tel:${escapeHTML(u.phone.replace(/[^\d+]/g, ''))}">${escapeHTML(u.phone)}</a>` : ''}
        <div class="user-badges">${badges(u)}</div>
      </div></div></td>
      <td><span class="status ${u.role === 'admin' ? 'ostatus-confirmed' : 'ostatus-completed'}">${escapeHTML(t(u.role === 'admin' ? 'ausers.roleAdmin' : 'ausers.roleUser'))}</span></td>
      <td class="muted">${escapeHTML(t('ausers.activity', { o: u.counts.orders, r: u.counts.reservations, v: u.counts.reviews }))}</td>
      <td class="muted">${escapeHTML(date(u.createdAt))}<br />${u.lastLoginAt ? escapeHTML(t('ausers.lastLogin', { d: date(u.lastLoginAt) })) : ''}</td>
      <td>${actions(u)}</td>
    </tr>`;

  async function load({ quiet = false } = {}) {
    if (!quiet) rows.innerHTML = `<tr><td colspan="5">${loadingHTML()}</td></tr>`;
    try {
      const d = await api.adminUsers({ q, role, state, page });
      renderStats(d.summary);
      rows.innerHTML = d.users.length ? d.users.map(row).join('')
        : `<tr><td colspan="5" class="muted" style="text-align:center;padding:2.5rem">${escapeHTML(t('ausers.empty'))}</td></tr>`;
      $('#userPager').innerHTML = d.pages > 1 ? `
        <button type="button" class="btn btn-ghost btn-sm" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>←</button>
        <span class="muted">${escapeHTML(t('ausers.page', { p: page, n: d.pages }))}</span>
        <button type="button" class="btn btn-ghost btn-sm" data-page="${page + 1}" ${page >= d.pages ? 'disabled' : ''}>→</button>` : '';
      if (openId) openDetails(openId, true);
    } catch (err) {
      rows.innerHTML = `<tr><td colspan="5">${escapeHTML(err.message)}</td></tr>`;
    }
  }

  async function openDetails(id, keep = false) {
    $$('tr.user-detail').forEach(r => r.remove());
    const tr = rows.querySelector(`tr[data-row="${id}"]`);
    if (!tr) { openId = null; return; }
    if (!keep && String(openId) === String(id)) { openId = null; return; } // second click closes
    openId = id;
    const det = document.createElement('tr');
    det.className = 'user-detail';
    det.innerHTML = `<td colspan="5">${loadingHTML()}</td>`;
    tr.after(det);
    try {
      const d = await api.adminUser(id);
      const c = d.user.counts;
      const orders = d.orders.length ? d.orders.map(o => `<li><span>#${o.id} · ${escapeHTML(dateTime(o.createdAt))}</span><span class="status ostatus-${o.status}">${escapeHTML(t(`ostatus.${o.status}`))}</span><strong>${escapeHTML(price(o.total))}</strong></li>`).join('')
        : `<li class="muted">${escapeHTML(t('ausers.none'))}</li>`;
      const res = d.reservations.length ? d.reservations.map(r => `<li><span>#${r.id} · ${escapeHTML(dateTime(r.reservedAt))}</span><span class="status status-${r.status}">${escapeHTML(t(`status.${r.status}`))}</span><strong>${r.guests} ${escapeHTML(t('ausers.guests'))}</strong></li>`).join('')
        : `<li class="muted">${escapeHTML(t('ausers.none'))}</li>`;
      det.innerHTML = `<td colspan="5"><div class="user-detail-box">
        <div class="ud-facts">
          <p><span class="muted">${escapeHTML(t('ausers.city'))}</span> ${escapeHTML(d.user.city || '—')}</p>
          <p><span class="muted">${escapeHTML(t('ausers.spent'))}</span> <strong>${escapeHTML(price(c.spent))}</strong></p>
          <p><span class="muted">${escapeHTML(t('ausers.favs'))}</span> ${c.favorites}</p>
          <p><span class="muted">${escapeHTML(t('ausers.reviews'))}</span> ${c.reviews}</p>
          <p><span class="muted">${escapeHTML(t('ausers.lastLoginLabel'))}</span> ${d.user.lastLoginAt ? escapeHTML(dateTime(d.user.lastLoginAt)) : '—'}</p>
        </div>
        <div><h4>${escapeHTML(t('ausers.recentOrders'))} (${c.orders})</h4><ul class="ud-list">${orders}</ul></div>
        <div><h4>${escapeHTML(t('ausers.recentRes'))} (${c.reservations})</h4><ul class="ud-list">${res}</ul></div>
        <div class="ud-actions">${d.user.role === 'admin' || isMe(d.user) ? '' : `<button type="button" class="btn btn-danger btn-sm" data-act="delete" data-id="${d.user.id}">${escapeHTML(t('ausers.delete'))}</button>`}</div>
      </div></td>`;
    } catch (err) {
      det.innerHTML = `<td colspan="5">${escapeHTML(err.message)}</td>`;
    }
  }

  const userOf = id => rows.querySelector(`tr[data-row="${id}"]`);

  document.addEventListener('click', async e => {
    const st = e.target.closest('.stat-box[data-state]');
    if (st) { setState(st.dataset.state); return; }
    const pg = e.target.closest('#userPager [data-page]');
    if (pg) { page = Number(pg.dataset.page); load(); return; }

    const b = e.target.closest('button[data-act]');
    if (!b || !rows.contains(b)) return;
    const id = b.dataset.id, act = b.dataset.act;
    const name = userOf(id)?.querySelector('strong')?.textContent || `#${id}`;

    if (act === 'toggle') return openDetails(id);

    b.disabled = true;
    try {
      if (act === 'role') {
        const makeAdmin = b.dataset.to === 'admin';
        if (!window.confirm(t(makeAdmin ? 'ausers.confirmAdmin' : 'ausers.confirmUser', { name }))) { b.disabled = false; return; }
        await api.adminUpdateUser(id, { role: makeAdmin ? 'admin' : 'user' });
        toast(t('ausers.toastRole'), 'success');
      } else if (act === 'block') {
        const blocking = b.dataset.to === 'on';
        if (!window.confirm(t(blocking ? 'ausers.confirmBlock' : 'ausers.confirmUnblock', { name }))) { b.disabled = false; return; }
        await api.adminUpdateUser(id, { blocked: blocking });
        toast(t(blocking ? 'ausers.toastBlocked' : 'ausers.toastUnblocked'), 'success');
      } else if (act === 'delete') {
        if (!window.confirm(t('ausers.confirmDelete', { name }))) { b.disabled = false; return; }
        await api.adminDeleteUser(id);
        openId = null;
        toast(t('ausers.toastDeleted'), 'success');
      }
      load({ quiet: true });
    } catch (err) { toast(err.message, 'error'); b.disabled = false; }
  });

  function setState(v) {
    state = v; page = 1;
    $$('#stateChips .chip').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.value === v)));
    load();
  }
  $('#stateChips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) setState(c.dataset.value); });
  $('#roleFilter').addEventListener('change', e => { role = e.target.value; page = 1; load(); });
  let timer;
  $('#userSearch').addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(() => { q = e.target.value.trim(); page = 1; load(); }, 300);
  });

  load();
})();
