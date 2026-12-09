/* Reservation request form */
(async () => {
  const { $, escapeHTML, getMe, loginUrl, showMsg, showFieldErrors, setBusy, toast } = TW;
  const form = $('#reserveForm'), gate = $('#reserveGate');

  const me = await getMe();
  if (!me) {
    gate.innerHTML = `
      <h3 style="font-size:1.6rem;margin:.4rem 0 .5rem">${escapeHTML(t('reserve.gateTitle'))}</h3>
      <p class="muted">${escapeHTML(t('reserve.gateText'))}</p>
      <div style="display:flex;gap:.7rem;flex-wrap:wrap;margin-top:1.25rem">
        <a class="btn btn-primary" href="${loginUrl()}">${escapeHTML(t('auth.login'))}</a>
        <a class="btn btn-ghost" href="register.html?next=reserve.html">${escapeHTML(t('reserve.create'))}</a>
      </div>`;
    return;
  }
  form.hidden = false;

  /* ---------- Date / time / guests state ---------- */
  const FM = window.FloorMap, TZ = 'Asia/Baku', SHIFT = 5 * 60;
  const DUR = { min: 60, max: 210, step: 30 };   // overwritten by the server's values
  const pad = n => String(n).padStart(2, '0');
  /** Baku time; hours before 05:00 still belong to the previous service day (so min can be > 1440). */
  const bakuNow = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
    let date = `${p.year}-${p.month}-${p.day}`, min = Number(p.hour) * 60 + Number(p.minute);
    if (min < SHIFT) { date = plusDays(date, -1); min += 1440; }
    return { date, min };
  };
  const plusDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const hhmm = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
  const minutesOf = hm => { const v = Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)); return v < SHIFT ? v + 1440 : v; };
  const today = bakuNow().date, maxDate = plusDays(today, 60);
  const state = { date: plusDays(today, 1), time: '', duration: 120, data: null, selected: [], view: null };
  state.view = state.date.slice(0, 7);
  const guests = () => { const n = Math.round(Number(form.guests.value)); return Number.isFinite(n) && n > 0 ? Math.min(20, n) : 1; };
  const tables = () => state.data?.tables || [];
  const hours = () => state.data?.hours || { open: 600, close: 1380, lastReservation: 1320, openLabel: '10:00', closeLabel: '23:00', lastReservationLabel: '22:00' };
  const taken = () => (state.time ? FM.takenAt(state.data?.busy, minutesOf(state.time), state.duration) : new Set());

  /* ---------- Calendar (month view, like a phone) ---------- */
  const cal = $('#cal');
  function renderCalendar() {
    const [y, m] = state.view.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1, 12));
    const offset = (first.getUTCDay() + 6) % 7; // Monday first
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const monthLabel = I18N.fmtDate(new Date(y, m - 1, 1, 12), { month: 'long', year: 'numeric' });
    const wd = [...Array(7)].map((_, i) => I18N.fmtDate(new Date(2024, 0, 1 + i, 12), { weekday: 'short' }));
    const prevOk = `${y}-${pad(m)}` > today.slice(0, 7), nextOk = `${y}-${pad(m)}` < maxDate.slice(0, 7);
    let cells = '';
    for (let i = 0; i < offset; i++) cells += '<span class="cal-day empty"></span>';
    for (let d = 1; d <= days; d++) {
      const iso = `${y}-${pad(m)}-${pad(d)}`, off = iso < today || iso > maxDate;
      cells += `<button type="button" class="cal-day${iso === today ? ' today' : ''}" data-date="${iso}" ${off ? 'disabled' : ''} aria-pressed="${iso === state.date}">${d}</button>`;
    }
    cal.innerHTML = `
      <div class="cal-head">
        <button type="button" class="cal-nav" data-step="-1" ${prevOk ? '' : 'disabled'} aria-label="‹">‹</button>
        <strong>${escapeHTML(monthLabel)}</strong>
        <button type="button" class="cal-nav" data-step="1" ${nextOk ? '' : 'disabled'} aria-label="›">›</button>
      </div>
      <div class="cal-grid cal-wd">${wd.map(w => `<span>${escapeHTML(w)}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>`;
  }
  cal.addEventListener('click', e => {
    const nav = e.target.closest('[data-step]');
    if (nav) {
      const [y, m] = state.view.split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + Number(nav.dataset.step), 1));
      state.view = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
      return renderCalendar();
    }
    const day = e.target.closest('[data-date]');
    if (!day) return;
    state.date = day.dataset.date; state.selected = [];
    renderCalendar(); loadAvailability();
  });

  /* ---------- Stay length: 1 h … 3.5 h, the table is held for exactly that long ---------- */
  const durLabel = m => t('reserve.dur', { h: String(m / 60).replace('.', I18N.lang === 'en' ? '.' : ',') });
  const dursEl = $('#durs');
  function renderDurs() {
    let html = '';
    for (let m = DUR.min; m <= DUR.max; m += DUR.step) html += `<button type="button" class="chip dur" data-dur="${m}" aria-pressed="${m === state.duration}">${escapeHTML(durLabel(m))}</button>`;
    dursEl.innerHTML = html;
  }
  dursEl.addEventListener('click', e => {
    const b = e.target.closest('[data-dur]'); if (!b) return;
    state.duration = Number(b.dataset.dur); state.selected = [];
    renderDurs(); renderSlots(); refreshMap();
  });
  renderDurs();

  /* ---------- Time slots: every 30 min from opening until 30 min before closing ---------- */
  const slotsEl = $('#slots'), hoursInfo = $('#hoursInfo');
  function renderSlots() {
    const n = guests(), now = bakuNow(), all = tables(), h = hours();
    let html = '';
    for (let m = h.open; m <= h.close - 30; m += 30) {
      const past = state.date === now.date && m < now.min + 60;
      const late = m + state.duration > h.close;                // the whole stay must end by closing time
      const full = !past && !late && all.length && !FM.pick(all, FM.takenAt(state.data?.busy, m, state.duration), n);
      const off = past || late || full;
      const why = late ? t('map.slotClosing', { close: h.closeLabel, dur: durLabel(state.duration) }) : full ? t('map.slotFull') : '';
      html += `<button type="button" class="slot${off ? ' off' : ''}${late ? ' late' : ''}" data-time="${hhmm(m)}" ${off ? 'disabled' : ''} aria-pressed="${hhmm(m) === state.time}" ${why ? `title="${escapeHTML(why)}"` : ''}>${hhmm(m)}</button>`;
    }
    slotsEl.innerHTML = html;
    if (!slotsEl.querySelector(`[data-time="${state.time}"]:not([disabled])`)) {
      const pref = slotsEl.querySelector('[data-time="19:00"]:not([disabled])') || slotsEl.querySelector('.slot:not([disabled])');
      state.time = pref ? pref.dataset.time : '';
      if (pref) pref.setAttribute('aria-pressed', 'true');
    }
    const until = state.time ? minutesOf(state.time) + state.duration : 0;
    hoursInfo.innerHTML = `${escapeHTML(t('map.hours', { open: h.openLabel, close: h.closeLabel }))}`
      + (state.time ? `<br /><strong>${escapeHTML(t('map.heldUntil', { time: hhmm(until), dur: durLabel(state.duration) }))}</strong>` : '');
  }
  slotsEl.addEventListener('click', e => {
    const b = e.target.closest('[data-time]'); if (!b || b.disabled) return;
    state.time = b.dataset.time;
    renderSlots(); refreshMap();
  });

  /* ---------- Floor map: nothing is pre-selected; one table replaces the other ---------- */
  const floor = $('#floor'), summary = $('#floorSummary');
  function renderMap() {
    const all = tables();
    floor.closest('.form-field').hidden = !all.length;
    if (!all.length) { floor.innerHTML = ''; summary.textContent = ''; return; }
    const n = guests();
    floor.innerHTML = FM.render(all, { taken: taken(), selected: state.selected, guests: n });
    const seats = FM.seatsOf(state.selected);
    const hint = FM.mode(all, n) === 'multi' ? `<br /><span class="muted">${escapeHTML(t('map.multiHint'))}</span>` : '';
    summary.innerHTML = (!state.time ? `<span class="warn">${escapeHTML(t('map.noSlot'))}</span>`
      : !state.selected.length ? `<span class="warn">${escapeHTML(t('map.pick'))}</span>`
      : `${escapeHTML(t('map.yourTables', { tables: state.selected.map(x => `${x.code} (${x.seats})`).join(', ') }))} · <span class="${seats >= n ? 'ok' : 'warn'}">${escapeHTML(t('map.seatsOf', { seats, guests: n }))}</span>`)
      + ` <button type="button" class="link-btn" id="autoPick">${escapeHTML(t('map.auto'))}</button>${hint}`;
  }
  /** Keep the chosen tables only while they are still free and still fit the party. */
  function refreshMap() {
    if (state.selected.length && !FM.valid(state.selected, guests(), taken())) state.selected = [];
    renderMap();
  }
  summary.addEventListener('click', e => {
    if (!e.target.closest('#autoPick')) return;
    state.selected = state.time ? (FM.pick(tables(), taken(), guests()) || []) : [];
    renderMap();
  });
  const choose = g => {
    if (!g) return;
    const tb = tables().find(x => String(x.id) === g.dataset.id); if (!tb) return;
    if (g.classList.contains('small')) { toast(t('map.tooSmall', { seats: tb.seats, guests: guests() })); return; }
    const next = FM.toggle(state.selected, tb, tables(), guests(), taken());
    if (!next) return;
    state.selected = next; renderMap();
  };
  floor.addEventListener('click', e => choose(e.target.closest('.tbl')));
  floor.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const g = e.target.closest('.tbl'); if (g) { e.preventDefault(); choose(g); } } });

  /* ---------- Availability (reloaded when the date changes and every 30 s) ---------- */
  let loadSeq = 0;
  async function loadAvailability(silent) {
    const seq = ++loadSeq;
    if (!silent) floor.classList.add('loading');
    try {
      const data = await api.availability(state.date);
      if (seq !== loadSeq) return;
      state.data = data;
      if (data.durations && (data.durations.min !== DUR.min || data.durations.max !== DUR.max)) { Object.assign(DUR, data.durations); renderDurs(); }
    } catch { if (seq !== loadSeq) return; if (!state.data) state.data = { tables: [], busy: [] }; }
    floor.classList.remove('loading');
    renderSlots(); refreshMap();
  }
  // Live map: refresh every 6 s, and at once when the tab is shown again, so a table that was freed (cancelled or
  // deleted reservation) turns free without reloading the page
  const live = () => { if (!document.hidden && !state.submitting) loadAvailability(true); };
  setInterval(live, 6000);
  document.addEventListener('visibilitychange', live);
  window.addEventListener('focus', live);

  // Guests: type any number 1–20 or use − / +
  const clampGuests = () => { form.guests.value = guests(); };
  const guestsChanged = () => { state.selected = []; renderSlots(); renderMap(); };
  form.querySelectorAll('.g-btn').forEach(b => b.addEventListener('click', () => {
    form.guests.value = Math.max(1, Math.min(20, (Number(form.guests.value) || 0) + Number(b.dataset.g)));
    guestsChanged();
  }));
  form.guests.addEventListener('change', () => { clampGuests(); guestsChanged(); });

  renderCalendar();
  loadAvailability();

  form.addEventListener('submit', async e => {
    e.preventDefault();
    showMsg($('#formMsg'), '');
    showFieldErrors(form);
    const btn = form.querySelector('[type=submit]');
    clampGuests();
    if (!state.time) return showMsg($('#formMsg'), t('map.noSlot'));
    const seats = state.selected.reduce((n, x) => n + x.seats, 0);
    if (tables().length && !state.selected.length) return showMsg($('#formMsg'), t('map.pick'));
    if (tables().length && seats < guests()) return showMsg($('#formMsg'), t('map.needMore', { guests: guests() }));
    setBusy(btn, true, t('reserve.sending')); state.submitting = true;
    try {
      const { reservation: r } = await api.reserve({
        date: state.date,
        time: state.time,
        guests: guests(),
        durationMin: state.duration,
        phone: form.phone.value,
        note: form.note.value,
        ...(tables().length ? { tableIds: state.selected.map(x => Number(x.id)) } : {})
      });
      form.hidden = true;
      const when = I18N.fmtDate(new Date(`${r.date}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long' });
      gate.innerHTML = `
        <span class="status status-pending">${escapeHTML(t('status.pending'))}</span>
        <h2 style="font-size:2.2rem;margin:.75rem 0 .5rem">${escapeHTML(t('reserve.doneTitle'))}</h2>
        <p class="muted" id="doneText"></p>
        <p style="font-size:1.1rem;margin:1.25rem 0">${escapeHTML(t('reserve.doneWhen', { date: when, time: r.time, guests: t('account.guests', { n: r.guests }) }))}${r.tables?.length ? `<br />${escapeHTML(t('map.yourTables', { tables: r.tables.map(x => `${x.code} (${x.seats})`).join(', ') }))}` : ''}</p>
        <div style="display:flex;gap:.7rem;flex-wrap:wrap">
          <a class="btn btn-primary" href="account.html#reservations">${escapeHTML(t('reserve.mine'))}</a>
          <a class="btn btn-ghost" href="explore.html">${escapeHTML(t('reserve.browse'))}</a>
        </div>`;
      $('#doneText').replaceChildren(I18N.tNodes('reserve.doneText', { email: Object.assign(document.createElement('strong'), { textContent: me.email }) }));
      toast(t('reserve.toast'), 'success');
    } catch (err) {
      showFieldErrors(form, Array.isArray(err.details) ? err.details : []);
      showMsg($('#formMsg'), err.message);
      if (err.status === 409 || err.status === 400) { state.selected = []; loadAvailability(true); } // someone else may have taken it
    } finally {
      state.submitting = false;
      setBusy(btn, false);
    }
  });
})();
