/* Admin: confirm / decline reservation requests */
(async () => {
  const { $, $$, escapeHTML, loadingHTML, requireLogin, toast } = TW;
  await requireLogin({ admin: true });

  const rows = $('#adminRows');
  let status = 'pending';
  const endTime = r => { const m = (Number(r.time.slice(0, 2)) * 60 + Number(r.time.slice(3)) + (r.durationMin || 120)) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

  async function load() {
    rows.innerHTML = `<tr><td colspan="6">${loadingHTML()}</td></tr>`;
    try {
      const { reservations } = await api.adminReservations({ status, upcoming: $('#upcomingOnly').checked });
      rows.innerHTML = reservations.length ? reservations.map(r => `
        <tr>
          <td><strong>${escapeHTML(I18N.fmtDate(new Date(`${r.date}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }))}</strong><br />${escapeHTML(r.time)}–${escapeHTML(endTime(r))}</td>
          <td>${escapeHTML(r.user.name)}<br /><span class="muted">${escapeHTML(r.user.email)}</span><br /><a class="link" href="tel:${escapeHTML(r.phone.replace(/[^\d+]/g, ''))}">${escapeHTML(r.phone)}</a></td>
          <td>${r.guests}${r.tables?.length ? `<br /><span class="res-tables">${escapeHTML(r.tables.map(x => x.code).join(', '))}</span>` : ''}</td>
          <td style="max-width:240px">${escapeHTML(r.note) || '<span class="muted">—</span>'}${r.adminNote ? `<br /><em class="muted">${escapeHTML(t('admin.you', { note: r.adminNote }))}</em>` : ''}</td>
          <td><span class="status status-${r.status}">${escapeHTML(t(`status.${r.status}`))}</span></td>
          <td><div class="actions">
            ${r.status !== 'confirmed' && r.status !== 'cancelled' ? `<button class="btn btn-primary" data-id="${r.id}" data-status="confirmed">${escapeHTML(t('admin.confirm'))}</button>` : ''}
            ${r.status !== 'declined' && r.status !== 'cancelled' ? `<button class="btn btn-danger" data-id="${r.id}" data-status="declined">${escapeHTML(t('admin.decline'))}</button>` : ''}
            ${r.canRelease ? `<button class="btn btn-primary" data-release="${r.id}">${escapeHTML(t('admin.release'))}</button>` : ''}
            <button class="btn btn-ghost" data-del="${r.id}">${escapeHTML(t('map.adminDelete'))}</button>
          </div></td>
        </tr>`).join('') : `<tr><td colspan="6" class="muted" style="text-align:center;padding:2.5rem">${escapeHTML(t('admin.empty'))}</td></tr>`;
    } catch (err) {
      rows.innerHTML = `<tr><td colspan="6">${escapeHTML(err.message)}</td></tr>`;
    }
  }

  $('#statusChips').addEventListener('click', e => {
    const c = e.target.closest('.chip'); if (!c) return;
    $$('#statusChips .chip').forEach(x => x.setAttribute('aria-pressed', String(x === c)));
    status = c.dataset.value;
    load();
  });
  $('#upcomingOnly').addEventListener('change', load);

  rows.addEventListener('click', async e => {
    const rel = e.target.closest('button[data-release]');
    if (rel) {
      if (!window.confirm(t('admin.releaseConfirm'))) return;
      rel.disabled = true;
      try { await api.adminReleaseReservation(rel.dataset.release); toast(t('admin.released'), 'success'); load(); }
      catch (err) { toast(err.message, 'error'); rel.disabled = false; }
      return;
    }
    const del = e.target.closest('button[data-del]');
    if (del) {
      del.disabled = true;
      try {
        const r = await api.adminDeleteCode(del.dataset.del);   // emails a code to the reservation owner
        let code = '';
        if (r.needsCode === false) { if (!window.confirm(t('map.adminConfirmSelf'))) return; }
        else {
          code = (window.prompt(t('map.adminEnterCode', { email: r.email }) + (r.devCode ? `\n(dev: ${r.devCode})` : '')) || '').trim();
          if (!code) return;
        }
        await api.adminDeleteReservation(del.dataset.del, code);
        toast(t('map.adminDeleted'), 'success'); load();
      } catch (err) { toast(err.message, 'error'); }
      finally { del.disabled = false; }
      return;
    }
    const b = e.target.closest('button[data-status]');
    if (!b) return;
    const note = window.prompt(t(b.dataset.status === 'confirmed' ? 'admin.promptConfirm' : 'admin.promptDecline'), '');
    if (note === null) return;
    b.disabled = true;
    try {
      await api.adminUpdateReservation(b.dataset.id, { status: b.dataset.status, adminNote: note });
      toast(t(b.dataset.status === 'confirmed' ? 'admin.toastConfirmed' : 'admin.toastDeclined'), 'success');
      load();
    } catch (err) { toast(err.message, 'error'); b.disabled = false; }
  });

  load();
})();
