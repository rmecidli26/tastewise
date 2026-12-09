/* Account: profile, activity, reservations, favorites, settings */
(async () => {
  const { $, $$, escapeHTML, loadingHTML, requireLogin, toast, dishCard, favorites, syncFavButtons, showMsg, showFieldErrors, setBusy, ratingNum, price, cart, I } = TW;
  let me = await requireLogin();

  /* ---------- Sections (#profile, #reservations, #favorites, #settings) ---------- */
  const VIEWS = ['profile', 'orders', 'cards', 'reservations', 'favorites', 'settings'];
  const loaded = new Set();
  function show(view) {
    if (!VIEWS.includes(view)) view = 'profile';
    $$('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== view; });
    $$('.acc-link[data-view]').forEach(a => {
      const on = a.dataset.view === view;
      a.classList.toggle('active', on);
      on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    });
    if (!loaded.has(view)) {
      loaded.add(view);
      ({ profile: loadProfile, orders: loadOrders, cards: loadCards, reservations: loadReservations, favorites: loadFavs, settings: renderSettings })[view]();
    }
  }
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  $('#logoutLink').addEventListener('click', async () => { await api.logout().catch(() => {}); location.assign('index.html'); });

  /* ---------- Profile ---------- */
  const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');

  function renderUser() {
    $('#accAvatar').innerHTML = `<span>${escapeHTML(initials(me.fullName))}</span>`;
    $('#accName').textContent = me.fullName;
    $('#accEmail').textContent = me.email;
    const val = (el, v) => { el.textContent = v || t('account.notSet'); el.classList.toggle('muted', !v); };
    val($('#pvName'), me.fullName);
    val($('#pvEmail'), me.email);
    val($('#pvPhone'), me.phone);
    val($('#pvCity'), me.city);
    if (me.createdAt) $('#memberSince').textContent = t('account.memberSince', { date: I18N.fmtDate(new Date(me.createdAt), { month: 'long', year: 'numeric' }) });
  }
  renderUser();

  async function loadProfile() {
    try {
      const { user, stats } = await api.profile();
      me = user;
      renderUser();
      $('#statRes').textContent = stats.reservations;
      $('#statResLabel').textContent = t('account.statRes', { n: stats.reservations });
      $('#statFav').textContent = stats.favorites;
      $('#statFavLabel').textContent = t('account.statFav', { n: stats.favorites });
      $('#statRating').textContent = stats.averageRating ? ratingNum(stats.averageRating) : '–';
      $('#statRatingHint').textContent = stats.reviews ? t('account.statRatingHint', { n: stats.reviews }) : '';
    } catch (err) { toast(err.message, 'error'); }
  }

  const form = $('#profileForm'), view = $('#profileView'), editBtn = $('#editProfile');
  const setEditing = on => {
    form.hidden = !on; view.hidden = on; editBtn.hidden = on;
    if (on) {
      form.fullName.value = me.fullName;
      $('#pfEmail').value = me.email;
      form.phone.value = me.phone || '';
      form.city.value = me.city || '';
      showMsg($('#profileMsg'), ''); showFieldErrors(form);
      form.fullName.focus();
    }
  };
  editBtn.addEventListener('click', () => setEditing(true));
  $('#cancelEdit').addEventListener('click', () => setEditing(false));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    showMsg($('#profileMsg'), ''); showFieldErrors(form);
    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true);
    try {
      const res = await api.updateProfile({ fullName: form.fullName.value, phone: form.phone.value, city: form.city.value });
      me = res.user;
      renderUser();
      setEditing(false);
      toast(res.message, 'success');
    } catch (err) {
      showFieldErrors(form, Array.isArray(err.details) ? err.details : []);
      showMsg($('#profileMsg'), err.message);
    } finally { setBusy(btn, false); }
  });

  /* ---------- Reservations ---------- */
  const resList = $('#resList');
  const day = d => new Date(`${d}T12:00:00`);
  async function loadReservations() {
    resList.innerHTML = loadingHTML();
    try {
      const { reservations } = await api.myReservations();
      if (!reservations.length) {
        resList.innerHTML = `<div class="empty-box"><strong>${escapeHTML(t('account.resEmptyTitle'))}</strong>${escapeHTML(t('account.resEmptyText'))}<br /><a class="btn btn-primary" href="reserve.html">${escapeHTML(t('account.reserve'))}</a></div>`;
        return;
      }
      resData = new Map(reservations.map(r => [String(r.id), r]));
      resList.innerHTML = `<p class="muted cancel-rule">${escapeHTML(t('account.cancelRule'))}</p>` + reservations.map(r => {
        const d = day(r.date);
        return `
          <article class="res-item">
            <div class="res-date"><span>${escapeHTML(I18N.fmtDate(d, { month: 'short' }))}</span><strong>${d.getDate()}</strong><span>${escapeHTML(I18N.fmtDate(d, { weekday: 'short' }))}</span></div>
            <div class="res-body">
              <h3>${r.time}–${endTime(r)} · ${escapeHTML(t('account.guests', { n: r.guests }))} <span class="status status-${r.status}">${escapeHTML(t(`status.${r.status}`))}</span></h3>
              <p>${r.tables?.length ? `<span class="res-tables">${escapeHTML(t('map.yourTables', { tables: r.tables.map(x => `${x.code} (${x.seats})`).join(', ') }))}</span> · ` : ''}${escapeHTML(r.phone)}${r.note ? ` · ${escapeHTML(r.note)}` : ''}</p>
              ${r.adminNote ? `<p><strong>${escapeHTML(t('account.afaNote'))}</strong> ${escapeHTML(r.adminNote)}</p>` : ''}
            </div>
            <div class="res-actions">${r.tables?.length ? `<button type="button" class="btn btn-ghost btn-sm" data-map="${r.id}">${escapeHTML(t(r.canEdit ? 'map.viewChange' : 'map.view'))}</button>` : ''}${r.canCancel ? `<button type="button" class="btn btn-danger btn-sm" data-cancel="${r.id}">${escapeHTML(t('account.cancel'))}</button>` : r.canEdit ? `<span class="muted cancel-late">${escapeHTML(t('account.cancelLate'))}</span>` : ''}</div>
            <div class="res-map" id="resMap${r.id}" hidden></div>
          </article>`;
      }).join('');
    } catch (err) {
      resList.innerHTML = `<div class="empty-box">${escapeHTML(err.message)}</div>`;
    }
  }
  /* ---------- My reservations: see the table on the restaurant map and change it ---------- */
  const endTime = r => { const m = (Number(r.time.slice(0, 2)) * 60 + Number(r.time.slice(3)) + (r.durationMin || 120)) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  let resData = new Map();
  const panels = new Map(); // reservation id → { r, data, selected }
  const minutesOf = hm => { const v = Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)); return v < 300 ? v + 1440 : v; };
  function paintPanel(id) {
    const p = panels.get(id), host = $(`#resMap${id}`), FM = window.FloorMap, r = p.r;
    const taken = FM.takenAt(p.data.busy, minutesOf(r.time), r.durationMin || 120);
    const editable = r.canEdit, same = FM.seatsOf(p.selected) === FM.seatsOf(r.tables) && p.selected.length === r.tables.length && p.selected.every(x => r.tables.some(y => y.id === x.id));
    const ok = FM.valid(p.selected, r.guests, taken);
    host.innerHTML = `
      <div class="floor">${FM.render(p.data.tables, { taken, selected: p.selected, guests: r.guests })}</div>
      <div class="floor-legend">
        <span><i class="lg lg-free"></i><b>${escapeHTML(t('map.free'))}</b></span>
        <span><i class="lg lg-sel"></i><b>${escapeHTML(t('map.selected'))}</b></span>
        <span><i class="lg lg-busy"></i><b>${escapeHTML(t('map.busy'))}</b></span>
      </div>
      <p class="floor-summary">${escapeHTML(t('map.yourTables', { tables: p.selected.map(x => `${x.code} (${x.seats})`).join(', ') || '—' }))} · <span class="${ok ? 'ok' : 'warn'}">${escapeHTML(t('map.seatsOf', { seats: FM.seatsOf(p.selected), guests: r.guests }))}</span></p>
      ${editable ? `<p class="muted">${escapeHTML(t('map.changeHint'))}</p><div class="res-map-actions"><button type="button" class="btn btn-primary btn-sm" data-savemap="${id}" ${ok && !same ? '' : 'disabled'}>${escapeHTML(t('map.save'))}</button><button type="button" class="btn btn-ghost btn-sm" data-closemap="${id}">${escapeHTML(t('map.close'))}</button></div>` : `<div class="res-map-actions"><button type="button" class="btn btn-ghost btn-sm" data-closemap="${id}">${escapeHTML(t('map.close'))}</button></div>`}`;
  }
  async function openPanel(id) {
    const host = $(`#resMap${id}`), r = resData.get(id);
    if (!host.hidden) { host.hidden = true; return; }
    host.hidden = false; host.innerHTML = loadingHTML();
    try {
      const data = await api.availability(r.serviceDate, r.id);
      const selected = r.tables.map(x => data.tables.find(y => String(y.id) === String(x.id))).filter(Boolean);
      panels.set(id, { r, data, selected });
      paintPanel(id);
    } catch (err) { host.innerHTML = `<div class="empty-box">${escapeHTML(err.message)}</div>`; }
  }
  // Open maps follow changes live too (every 6 s)
  setInterval(async () => {
    if (document.hidden) return;
    for (const [id, p] of panels) {
      const host = $(`#resMap${id}`);
      if (!host || host.hidden) continue;
      try { p.data = await api.availability(p.r.serviceDate, p.r.id); paintPanel(id); } catch { /* try again next time */ }
    }
  }, 6000);
  resList.addEventListener('click', async e => {
    const mapBtn = e.target.closest('[data-map]');
    if (mapBtn) return openPanel(mapBtn.dataset.map);
    const closeBtn = e.target.closest('[data-closemap]');
    if (closeBtn) { $(`#resMap${closeBtn.dataset.closemap}`).hidden = true; return; }
    const saveBtn = e.target.closest('[data-savemap]');
    if (saveBtn) {
      const id = saveBtn.dataset.savemap, p = panels.get(id);
      saveBtn.disabled = true;
      try { const res = await api.changeTables(id, p.selected.map(x => Number(x.id))); toast(res.message || t('map.saved'), 'success'); loadReservations(); }
      catch (err) { toast(err.message, 'error'); openPanel(id).then(() => openPanel(id)); }
      return;
    }
    const tbl = e.target.closest('.tbl');
    if (tbl) {
      const host = tbl.closest('.res-map'), id = host.id.replace('resMap', ''), p = panels.get(id), FM = window.FloorMap;
      if (!p || !p.r.canEdit) return;
      const taken = FM.takenAt(p.data.busy, minutesOf(p.r.time), p.r.durationMin || 120);
      const t0 = p.data.tables.find(x => String(x.id) === tbl.dataset.id);
      if (tbl.classList.contains('small')) { toast(t('map.tooSmall', { seats: t0.seats, guests: p.r.guests })); return; }
      const next = FM.toggle(p.selected, t0, p.data.tables, p.r.guests, taken);
      if (next) { p.selected = next; paintPanel(id); }
      return;
    }
    return cancelHandler(e);
  });
  async function cancelHandler(e) {
    const b = e.target.closest('[data-cancel]');
    if (!b || !window.confirm(t('account.confirmCancel'))) return;
    b.disabled = true;
    try {
      await api.cancelReservation(b.dataset.cancel);
      toast(t('account.cancelled'));
      loadReservations();
      loaded.delete('profile'); // refresh the counters next time
    } catch (err) { toast(err.message, 'error'); b.disabled = false; }
  }

  /* ---------- Orders ---------- */
  const ordersList = $('#ordersList');
  const statusLabel = o => t(`ostatus.${o.status === 'ready' && o.fulfillment !== 'pickup' ? ({ delivery: 'onTheWay', dinein: 'served' })[o.fulfillment] : o.status}`);
  const timeOf = d => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baku' });
  const dayKey = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Baku' });
  const dayLabel = d => {
    const k = dayKey(d), today = dayKey(new Date()), yesterday = dayKey(Date.now() - 864e5);
    if (k === today) return t('account.today');
    if (k === yesterday) return t('account.yesterday');
    return I18N.fmtDate(new Date(d), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };
  const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const payText = o => (o.paid
    ? `${t(o.paymentTest ? 'order.paidTest' : 'order.paid')} · ${TWCard.label(o.card)}`
    : `${t('order.payOnReceipt')} · ${t(o.payment === 'card' ? 'order.payTerminal' : 'order.payCash')}`);
  let cancelTimer = null;

  async function loadOrders() {
    ordersList.innerHTML = loadingHTML();
    try {
      const { orders } = await api.myOrders();
      if (!orders.length) {
        ordersList.innerHTML = `<div class="empty-box"><strong>${escapeHTML(t('account.ordersEmptyTitle'))}</strong>${escapeHTML(t('account.ordersEmptyText'))}<br /><a class="btn btn-primary" href="explore.html">${escapeHTML(t('order.browse'))}</a></div>`;
        return;
      }
      let lastDay = '';
      ordersList.innerHTML = `<p class="hint">${escapeHTML(t('account.cancelInfo'))}</p>` + orders.map(o => {
        const day = dayKey(o.createdAt);
        const head = day !== lastDay ? `<h3 class="order-day">${escapeHTML(dayLabel(o.createdAt))}</h3>` : '';
        lastDay = day;
        const deadline = Date.now() + (o.cancelSeconds || 0) * 1000;
        return `${head}
        <article class="order-card">
          <header>
            <div>
              <h3>${escapeHTML(t('account.orderNo', { id: o.id }))} <span class="status ostatus-${o.status}">${escapeHTML(statusLabel(o))}</span></h3>
              <p class="muted">${timeOf(o.createdAt)} · ${escapeHTML(t(`order.type.${o.fulfillment}`))} · ${escapeHTML(o.fulfillment === 'dinein' ? t('order.tableNo', { table: o.tableNo }) : o.time ? t(o.timeTomorrow ? 'account.orderTimeTomorrow' : 'account.orderTime', { time: o.time }) : t('order.asap'))}</p>
              <p class="muted">${escapeHTML(payText(o))}</p>
            </div>
            <strong class="order-card-total">${escapeHTML(price(o.total))}</strong>
          </header>
          <ul class="order-card-items">
            ${o.items.map(i => `<li>
              <span class="oc-photo">${i.imageUrl ? `<img src="${escapeHTML(i.imageUrl)}" alt="" loading="lazy" />` : I.bag}</span>
              <span class="oc-name">${escapeHTML(i.name)}${i.variantLabel ? ` <small>${escapeHTML(i.variantLabel)}</small>` : ''}</span>
              <span class="oc-qty">${escapeHTML(price(i.unitPrice))} × ${i.quantity}</span>
              <strong>${escapeHTML(price(i.lineTotal))}</strong></li>`).join('')}
          </ul>
          ${o.address ? `<p class="oc-note">${escapeHTML(o.address)}</p>` : ''}
          ${o.adminNote ? `<p class="oc-note"><strong>${escapeHTML(t('account.afaNote'))}</strong> ${escapeHTML(o.adminNote)}</p>` : ''}
          <footer>
            ${o.canCancel ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-order="${o.id}">${escapeHTML(t('account.cancel'))}</button>` : ''}
            <button type="button" class="btn btn-ghost btn-sm" data-repeat="${o.id}">${escapeHTML(t('account.repeat'))}</button>
          </footer>
        </article>`;
      }).join('');
      ordersList._orders = orders;
      // Count down the 5 minutes; the button disappears when time is up
      clearInterval(cancelTimer);
      cancelTimer = setInterval(() => {
        const btns = $$('[data-deadline]', ordersList);
        if (!btns.length) { clearInterval(cancelTimer); return; }
        btns.forEach(b => {
          const left = Math.round((Number(b.dataset.deadline) - Date.now()) / 1000);
          if (left <= 0) b.remove(); else b.textContent = t('account.cancelIn', { time: mmss(left) });
        });
      }, 1000);
    } catch (err) {
      ordersList.innerHTML = `<div class="empty-box">${escapeHTML(err.message)}</div>`;
    }
  }
  ordersList.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
  ordersList.addEventListener('click', async e => {
    const c = e.target.closest('[data-cancel-order]');
    const r = e.target.closest('[data-repeat]');
    if (c) {
      if (!window.confirm(t('account.confirmCancelOrder'))) return;
      c.disabled = true;
      try { const res = await api.cancelOrder(c.dataset.cancelOrder); toast(res.message); loadOrders(); }
      catch (err) { toast(err.message, 'error'); c.disabled = false; }
    }
    if (r) {
      // Put the same dishes back in the cart; the server re-checks today's prices
      const o = ordersList._orders.find(x => x.id === Number(r.dataset.repeat));
      const items = cart.items();
      o.items.filter(i => i.dishId).forEach(i => {
        const same = items.find(x => x.dishId === i.dishId && (x.variant || null) === (i.variant || null));
        if (same) same.quantity = Math.min(20, same.quantity + i.quantity);
        else items.push({ dishId: i.dishId, variant: i.variant, quantity: i.quantity, name: i.name, variantLabel: i.variantLabel, price: i.unitPrice, imageUrl: i.imageUrl });
      });
      cart.replace(items);
      location.assign('order.html');
    }
  });

  /* ---------- Payment cards ---------- */
  const cardList = $('#cardList'), addCardForm = $('#addCardForm');
  let addCard = null;
  async function loadCards() {
    cardList.innerHTML = loadingHTML();
    try {
      const { cards } = await api.cards();
      cardList.innerHTML = cards.length ? cards.map(c => `
        <div class="pay-card" data-brand="${c.brand}">
          <span class="sc-logo" data-brand="${c.brand}">${TWCard.LOGO[c.brand] || TWCard.LOGO.card}</span>
          <span class="sc-text"><strong>${escapeHTML(TWCard.label(c))}</strong><small>${escapeHTML(t('card.expShort', { exp: TWCard.expLabel(c) }))}</small></span>
          <button type="button" class="btn-text" data-remove-card="${c.id}">${escapeHTML(t('pcard.remove'))}</button>
        </div>`).join('') : `<div class="empty-box">${escapeHTML(t('card.none'))}</div>`;
    } catch (err) { cardList.innerHTML = `<div class="empty-box">${escapeHTML(err.message)}</div>`; }
  }
  $('#addCardBtn').addEventListener('click', () => {
    addCardForm.hidden = false;
    addCard = addCard || TWCard.mount($('#addCardFields'));
    addCard.focus();
  });
  $('#cancelCard').addEventListener('click', () => { addCardForm.hidden = true; addCard?.reset(); });
  addCardForm.addEventListener('submit', async e => {
    e.preventDefault();
    const r = addCard.read(); // number and CVC never leave the browser
    if (!r.ok) return;
    const btn = addCardForm.querySelector('[type=submit]');
    setBusy(btn, true);
    try {
      const res = await api.addCard(r.card);
      toast(res.message, 'success');
      addCard.reset(); addCardForm.hidden = true;
      loadCards();
    } catch (err) { showMsg($('#cardMsg'), err.message); }
    finally { setBusy(btn, false); }
  });
  cardList.addEventListener('click', async e => {
    const b = e.target.closest('[data-remove-card]');
    if (!b || !window.confirm(t('card.confirmRemove'))) return;
    try { const res = await api.removeCard(b.dataset.removeCard); toast(res.message); loadCards(); }
    catch (err) { toast(err.message, 'error'); }
  });

  /* ---------- Favorites ---------- */
  const favGrid = $('#accFavGrid');
  async function loadFavs() {
    favGrid.innerHTML = loadingHTML();
    try {
      const { ids, dishes } = await api.favorites();
      favorites.clear();
      ids.forEach(i => favorites.add(i));
      favGrid.innerHTML = dishes.length
        ? dishes.map(dishCard).join('')
        : `<div class="empty-box" style="grid-column:1/-1">${escapeHTML(t('account.favEmpty'))}<br /><a class="btn btn-primary" href="explore.html">${escapeHTML(t('fav.explore'))}</a></div>`;
      syncFavButtons();
    } catch (err) {
      favGrid.innerHTML = `<div class="empty-box">${escapeHTML(err.message)}</div>`;
    }
  }
  document.addEventListener('favorites:change', e => {
    loaded.delete('profile');
    if (!e.detail.isFavorite) favGrid.querySelector(`[data-fav="${e.detail.id}"]`)?.closest('.dish-card')?.remove();
    if (loaded.has('favorites') && !favGrid.querySelector('.dish-card')) loadFavs();
  });

  /* ---------- Settings ---------- */
  function renderSettings() {
    $('#langChoice').innerHTML = I18N.LANGS.map(l =>
      `<button type="button" class="chip" data-lang="${l}" lang="${l}" aria-pressed="${l === I18N.lang}">${escapeHTML(I18N.NAMES[l])}</button>`).join('');
    $$('#langChoice [data-lang]').forEach(b => b.addEventListener('click', () => I18N.setLang(b.dataset.lang)));
  }
  const pwForm = $('#passwordForm');
  pwForm.addEventListener('submit', async e => {
    e.preventDefault();
    showMsg($('#pwMsg'), ''); showFieldErrors(pwForm);
    const btn = pwForm.querySelector('[type=submit]');
    setBusy(btn, true);
    try {
      const res = await api.changePassword({ currentPassword: pwForm.currentPassword.value, newPassword: pwForm.newPassword.value });
      pwForm.reset();
      showMsg($('#pwMsg'), res.message, 'success');
    } catch (err) {
      showFieldErrors(pwForm, Array.isArray(err.details) ? err.details : []);
      showMsg($('#pwMsg'), err.message);
    } finally { setBusy(btn, false); }
  });

  show(location.hash.slice(1));
})();
