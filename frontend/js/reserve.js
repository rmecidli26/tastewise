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
  const TZ = 'Asia/Baku', DURATION = 120, FIRST = 10 * 60, LAST = 22 * 60;
  const pad = n => String(n).padStart(2, '0');
  const bakuNow = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
  };
  const plusDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const hhmm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const today = bakuNow().date, maxDate = plusDays(today, 60);
  const state = { date: plusDays(today, 1), time: '19:00', data: null, selected: [], manual: false, view: null };
  state.view = state.date.slice(0, 7);
  const guests = () => { const n = Math.round(Number(form.guests.value)); return Number.isFinite(n) && n > 0 ? Math.min(20, n) : 1; };

  /* ---------- Table logic (same rules as backend/src/services/tables.js) ---------- */
  const takenAt = (min, busy = state.data?.busy || []) => {
    const out = new Set();
    for (const b of busy) if (b.from < min + DURATION && min < b.to) out.add(b.tableId);
    return out;
  };
  function pickTables(tables, taken, n) {
    const free = tables.filter(x => !taken.has(Number(x.id)));
    const single = free.filter(x => x.seats >= n).sort((a, b) => a.seats - b.seats || a.code.localeCompare(b.code))[0];
    if (single) return [single];
    const chosen = []; let seats = 0;
    for (const x of [...free].sort((a, b) => b.seats - a.seats || a.code.localeCompare(b.code))) { if (seats >= n) break; chosen.push(x); seats += x.seats; }
    if (seats < n) return null;
    for (const x of [...chosen].sort((a, b) => a.seats - b.seats)) if (seats - x.seats >= n) { chosen.splice(chosen.indexOf(x), 1); seats -= x.seats; }
    return chosen;
  }
  const minutesOf = hm => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
  const tables = () => state.data?.tables || [];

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
    state.date = day.dataset.date; state.manual = false;
    renderCalendar(); loadAvailability();
  });

  /* ---------- Time slots ---------- */
  const slotsEl = $('#slots');
  function renderSlots() {
    const n = guests(), now = bakuNow(), all = tables();
    let html = '';
    for (let m = FIRST; m <= LAST; m += 30) {
      const past = state.date === now.date && m < now.min + 60;
      const full = !past && all.length && !pickTables(all, takenAt(m), n);
      const off = past || full;
      html += `<button type="button" class="slot${off ? ' off' : ''}" data-time="${hhmm(m)}" ${off ? 'disabled' : ''} aria-pressed="${hhmm(m) === state.time}" ${full ? `title="${escapeHTML(t('map.slotFull'))}"` : ''}>${hhmm(m)}</button>`;
    }
    slotsEl.innerHTML = html;
    // keep the chosen time valid
    const cur = slotsEl.querySelector(`[data-time="${state.time}"]:not([disabled])`);
    if (!cur) {
      const next = slotsEl.querySelector('.slot:not([disabled])');
      state.time = next ? next.dataset.time : '';
      if (next) next.setAttribute('aria-pressed', 'true');
    }
  }
  slotsEl.addEventListener('click', e => {
    const b = e.target.closest('[data-time]'); if (!b || b.disabled) return;
    state.time = b.dataset.time; state.manual = false;
    slotsEl.querySelectorAll('.slot').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    refreshMap();
  });

  /* ---------- Floor map ---------- */
  const floor = $('#floor'), summary = $('#floorSummary');
  const SIZE = { 2: [0, 0], 4: [110, 70], 6: [150, 70], 8: [190, 78] };
  const chairSvg = (cx, cy, rot) => `<rect class="chair" x="${cx - 11}" y="${cy - 8}" width="22" height="16" rx="6" transform="rotate(${rot} ${cx} ${cy})"/>`;
  function tableSvg(tb, status) {
    const x = tb.x, y = tb.y; let chairs = '', body;
    if (tb.shape === 'round') {
      const r = tb.seats <= 2 ? 34 : 44;
      body = `<circle class="tbl-body" cx="${x}" cy="${y}" r="${r}"/>`;
      for (let i = 0; i < tb.seats; i++) {
        const a = (tb.seats === 2 ? [180, 0][i] : (360 / tb.seats) * i - 90) * Math.PI / 180;
        const cx = x + Math.cos(a) * (r + 15), cy = y + Math.sin(a) * (r + 15);
        chairs += chairSvg(cx, cy, a * 180 / Math.PI + 90);
      }
    } else {
      const [w, h] = SIZE[tb.seats] || [40 + tb.seats * 20, 70];
      body = `<rect class="tbl-body" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="14"/>`;
      const top = Math.ceil(tb.seats / 2), bot = tb.seats - top;
      const row = (k, cy) => { for (let i = 0; i < k; i++) chairs += chairSvg(x - w / 2 + (w / k) * (i + .5), cy, 0); };
      row(top, y - h / 2 - 14); row(bot, y + h / 2 + 14);
    }
    const label = status === 'busy' ? `${tb.code}` : tb.code;
    return `<g class="tbl ${status}" data-id="${tb.id}" role="button" tabindex="${status === 'busy' ? -1 : 0}" aria-pressed="${status === 'sel'}" aria-disabled="${status === 'busy'}" aria-label="${escapeHTML(t('map.tableAria', { code: tb.code, seats: tb.seats, status: t('map.' + (status === 'busy' ? 'busy' : status === 'sel' ? 'selected' : 'free')) }))}">
      ${chairs}${body}
      <text class="tbl-code" x="${x}" y="${y - 2}" text-anchor="middle">${escapeHTML(label)}</text>
      <text class="tbl-seats" x="${x}" y="${y + 17}" text-anchor="middle">${tb.seats} ${escapeHTML(t('map.seatsShort'))}</text>
    </g>`;
  }
  function renderMap() {
    const all = tables();
    if (!all.length) { floor.innerHTML = ''; summary.textContent = ''; floor.closest('.form-field').hidden = true; return; }
    const min = state.time ? minutesOf(state.time) : FIRST, taken = takenAt(min), sel = new Set(state.selected.map(x => Number(x.id)));
    floor.innerHTML = `
      <svg viewBox="0 0 1000 620" role="group" aria-label="${escapeHTML(t('map.title'))}">
        <rect class="room" x="6" y="6" width="988" height="608" rx="26"/>
        <path class="win" d="M60 6h420M560 6h300" />
        <text class="zone" x="270" y="34" text-anchor="middle">${escapeHTML(t('map.zone.window'))}</text>
        <text class="zone" x="870" y="40" text-anchor="middle">${escapeHTML(t('map.zone.terrace'))}</text>
        <text class="zone" x="830" y="282" text-anchor="middle">${escapeHTML(t('map.zone.family'))}</text>
        <path class="door" d="M610 614h120"/><text class="zone" x="670" y="600" text-anchor="middle">${escapeHTML(t('map.entrance'))}</text>
        ${all.map(tb => tableSvg(tb, taken.has(Number(tb.id)) ? 'busy' : sel.has(Number(tb.id)) ? 'sel' : 'free')).join('')}
      </svg>`;
    const seats = state.selected.reduce((n, x) => n + x.seats, 0), n = guests();
    if (!state.selected.length) summary.innerHTML = `<span class="warn">${escapeHTML(state.time ? t('map.none') : t('map.noSlot'))}</span>`;
    else summary.innerHTML = `${escapeHTML(t('map.yourTables', { tables: state.selected.map(x => `${x.code} (${x.seats})`).join(', ') }))} · <span class="${seats >= n ? 'ok' : 'warn'}">${escapeHTML(t('map.seatsOf', { seats, guests: n }))}</span>
      ${state.manual ? `<button type="button" class="link-btn" id="autoPick">${escapeHTML(t('map.auto'))}</button>` : ''}`;
  }
  function autoSelect() {
    const all = tables();
    state.selected = state.time && all.length ? (pickTables(all, takenAt(minutesOf(state.time)), guests()) || []) : [];
    state.manual = false;
  }
  function refreshMap() {
    // keep a manual choice only while every chosen table is still free
    const taken = state.time ? takenAt(minutesOf(state.time)) : new Set();
    if (state.manual && state.selected.some(x => taken.has(Number(x.id)))) state.manual = false;
    if (!state.manual) autoSelect();
    renderMap();
  }
  floor.addEventListener('click', e => {
    if (e.target.closest('#autoPick')) { autoSelect(); return renderMap(); }
  });
  summary.addEventListener('click', e => { if (e.target.closest('#autoPick')) { autoSelect(); renderMap(); } });
  const toggleTable = g => {
    if (!g || g.classList.contains('busy')) return;
    const tb = tables().find(x => String(x.id) === g.dataset.id); if (!tb) return;
    const has = state.selected.some(x => x.id === tb.id);
    state.selected = has ? state.selected.filter(x => x.id !== tb.id) : [...state.selected, tb];
    state.manual = true; renderMap();
  };
  floor.addEventListener('click', e => toggleTable(e.target.closest('.tbl')));
  floor.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const g = e.target.closest('.tbl'); if (g) { e.preventDefault(); toggleTable(g); } } });

  /* ---------- Availability (reloaded when the date changes and every 30 s) ---------- */
  let loadSeq = 0;
  async function loadAvailability(silent) {
    const seq = ++loadSeq;
    if (!silent) floor.classList.add('loading');
    try {
      const data = await api.availability(state.date);
      if (seq !== loadSeq) return;
      state.data = data;
    } catch { if (seq !== loadSeq) return; if (!state.data) state.data = { tables: [], busy: [] }; }
    floor.classList.remove('loading');
    renderSlots(); refreshMap();
  }
  setInterval(() => { if (!document.hidden && !state.submitting) loadAvailability(true); }, 30_000);

  // Guests: type any number 1–20 or use − / +
  const clampGuests = () => { form.guests.value = guests(); };
  form.querySelectorAll('.g-btn').forEach(b => b.addEventListener('click', () => {
    form.guests.value = Math.max(1, Math.min(20, (Number(form.guests.value) || 0) + Number(b.dataset.g)));
    state.manual = false; renderSlots(); refreshMap();
  }));
  form.guests.addEventListener('change', () => { clampGuests(); state.manual = false; renderSlots(); refreshMap(); });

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
    if (tables().length && (!state.selected.length || seats < guests())) return showMsg($('#formMsg'), t('map.needMore', { guests: guests() }));
    setBusy(btn, true, t('reserve.sending')); state.submitting = true;
    try {
      const { reservation: r } = await api.reserve({
        date: state.date,
        time: state.time,
        guests: guests(),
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
      if (err.status === 409 || err.status === 400) { state.manual = false; loadAvailability(true); } // someone else may have taken it
    } finally {
      state.submitting = false;
      setBusy(btn, false);
    }
  });
})();
