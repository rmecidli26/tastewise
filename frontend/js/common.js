/* =========================================================
   Shared UI: header/footer, session, favorites, dish cards,
   ingredient picker, toasts, form helpers
   Load order on every page: i18n.js → api.js → common.js → <page>.js
   ========================================================= */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const escapeHTML = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const param = name => new URLSearchParams(location.search).get(name);

  /* ---------- Formatting ---------- */
  const numFmt = new Intl.NumberFormat(I18N.locale(), { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const price = n => t('common.price', { n: numFmt.format(Number(n)) });
  /** "8,8 ₼" or "8,8 ₼-dan" / "from 8.8 ₼" / "от 8,8 ₼" when the dish has several prices */
  const priceFrom = d => (d.variants?.length > 1 ? t('common.from', { price: price(d.price) }) : price(d.variants?.[0]?.price ?? d.price));
  const cuisineLabel = c => { const k = `cuisine.${c}`; const v = t(k); return v === k ? String(c) : v; };
  const dietLabel = d => { const k = `diet.${d}`; const v = t(k); return v === k ? String(d) : v; };
  const SPICE = [0, 1, 2, 3].map(n => t(`spice.${n}`));
  const ratingNum = n => numFmt.format(Number(n));
  const stars = avg => {
    const full = Math.round(avg || 0);
    return `<span class="stars" aria-label="${escapeHTML(avg ? t('stars.label', { n: ratingNum(avg) }) : t('stars.none'))}">${'★'.repeat(full)}${'☆'.repeat(5 - full)}</span>`;
  };

  /* ---------- Icons ---------- */
  const I = {
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.5 3.7 4 7.3 4c2 0 3.6 1.1 4.7 2.7C13.1 5.1 14.7 4 16.7 4c3.6 0 5.9 3.5 4.6 7.1-1.8 4.8-9.3 9.4-9.3 9.4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    arrow: '<svg class="arrow" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    wallet: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V7zM4 7l11-3v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="16" cy="13.5" r="1.3" fill="currentColor"/></svg>',
    user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    cutlery: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 1.5-3 4-3 7h3v11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    cup: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M16 14h28l-3.5 40a4 4 0 0 1-4 3.6H23.5a4 4 0 0 1-4-3.6z"/><path d="M18 26h24M44 22h4a6 6 0 0 1 0 12h-5"/><path d="M26 6c-2 3 2 4 0 7M33 6c-2 3 2 4 0 7"/></svg>',
    cake: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10 54h44M14 54V34h36v20"/><path d="M14 42c4 3 8 3 12 0s8-3 12 0 8 3 12 0"/><path d="M20 34v-8h24v8"/><path d="M32 26v-8M32 12c-2 2-2 4 0 6 2-2 2-4 0-6z"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
    salad: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 32h48a24 20 0 0 1-48 0z"/><path d="M20 32c-2-6 1-12 7-13 2 5 0 10-3 13M30 32c0-8 5-13 11-12 0 6-3 10-7 12M42 32c2-5 6-7 10-6-1 4-3 5-6 6"/><path d="M24 56h16"/></svg>',
    soup: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 30h48a24 20 0 0 1-48 0z"/><path d="M22 56h20M24 22c-3-4 3-6 0-10M32 22c-3-4 3-6 0-10M40 22c-3-4 3-6 0-10"/></svg>',
    pide: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 32C16 18 48 18 60 32 48 46 16 46 4 32z"/><path d="M12 32c10-7 30-7 40 0-10 7-30 7-40 0z"/><circle cx="26" cy="31" r="2"/><circle cx="36" cy="33" r="2"/><circle cx="44" cy="31" r="1.6"/></svg>',
    kebab: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 58L58 6"/><rect x="14" y="34" width="12" height="12" rx="3" transform="rotate(-45 20 40)"/><rect x="26" y="22" width="12" height="12" rx="3" transform="rotate(-45 32 28)"/><rect x="38" y="10" width="12" height="12" rx="3" transform="rotate(-45 44 16)"/></svg>',
    mains: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="32" cy="34" r="18"/><circle cx="32" cy="34" r="11"/><path d="M6 14v14M3 14v6a3 3 0 0 0 6 0v-6M6 28v26M58 14c-3 2-4 6-4 12h4v28"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="9.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 6.5l8.5 6 8.5-6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    hat: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 30c-5 0-8-3.6-8-8s3.6-8 8-8c1 0 1.8.1 2.6.4C18 10.6 20.8 8 24 8s6 2.6 7.4 6.4c.8-.3 1.6-.4 2.6-.4 4.4 0 8 3.6 8 8s-3 8-8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M14 26v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V26" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M14 34h20" stroke="currentColor" stroke-width="3"/></svg>',
    pizza: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M32 6L6 56c17 6 35 6 52 0z"/><path d="M11 46c14 4 28 4 42 0"/><circle cx="28" cy="34" r="3"/><circle cx="38" cy="42" r="3"/><circle cx="32" cy="22" r="2.5"/></svg>',
    wrap: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 50L44 10l10 8-30 40z"/><path d="M44 10c4 6 8 10 10 8M22 40l8 6M28 32l8 6"/></svg>'
  };
  const SOCIAL = {
    instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8.5c0-.3.2-.5.5-.5z" fill="currentColor"/></svg>',
    youtube: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/></svg>'
  };
  const WAVE = '<svg viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60V30C240 0 480 0 720 22s480 38 720 8v30z" fill="currentColor"/></svg>';

  /* ---------- Session ---------- */
  let mePromise = null;
  const getMe = (fresh = false) => {
    if (!mePromise || fresh) mePromise = api.me().then(r => r.user).catch(() => null);
    return mePromise;
  };
  const currentPath = () => location.pathname.replace(/^\//, '') + location.search + location.hash;
  const loginUrl = (next = currentPath()) => `login.html?next=${encodeURIComponent(next || 'index.html')}`;
  /** Only allow same-site relative redirects (prevents open redirects). */
  const safeNext = (fallback = 'account.html') => {
    const n = param('next');
    return n && /^[a-z0-9-]+\.html([?#].*)?$/i.test(n) ? n : fallback;
  };
  async function requireLogin({ admin = false } = {}) {
    const me = await getMe();
    if (!me) { location.replace(loginUrl()); return new Promise(() => {}); }
    if (admin && me.role !== 'admin') { location.replace('account.html'); return new Promise(() => {}); }
    return me;
  }

  /* ---------- Toasts ---------- */
  function toast(message, type = '') {
    let box = $('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.append(box); }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    box.append(el);
    setTimeout(() => el.remove(), 3800);
  }

  /* ---------- Dish visuals & cards ---------- */
  const COLORS = {
    pizza: ['#a2414f', '#5b1220'], doner: ['#b5695a', '#7b1c2c'], drinks: ['#d98c73', '#8e3b46'], desserts: ['#c98a5c', '#6e2a35'],
    salads: ['#8fa86a', '#4f6b3a'], soups: ['#d09a5a', '#8a4b2a'], pide: ['#c98a4a', '#7b3d1c'], kebabs: ['#b4553f', '#5b1a12'], mains: ['#9a5a48', '#4b1c1a'], burgers: ['#d4a04a', '#7a4a1a'], pasta: ['#e0b24f', '#8a5a1e'], snacks: ['#d07a3a', '#7a3416']
  };
  const ICONS = { pizza: 'pizza', doner: 'wrap', drinks: 'cup', desserts: 'cake', salads: 'salad', soups: 'soup', pide: 'pide', kebabs: 'kebab', mains: 'mains', burgers: 'mains', pasta: 'pide', snacks: 'kebab' };
  /** Icon for a menu category (used on tabs, cards and the order page) */
  const catIcon = slug => I[ICONS[slug]] || I.grid;
  function dishPhoto(d, extra = '') {
    const key = COLORS[d.category?.slug] ? d.category.slug : 'pizza';
    const [c1, c2] = COLORS[key];
    // The icon stays underneath; if the photo fails to load it is removed and the icon shows.
    // Drinks: an internet photo, with our own drawing as a backup if the photo can't load
    const fb = key === 'drinks' && d.slug && /^https?:/.test(d.imageUrl || '') ? ` data-fallback="images/dishes/${escapeHTML(d.slug)}.svg"` : '';
    const img = d.imageUrl ? `<img src="${escapeHTML(d.imageUrl)}" alt="${escapeHTML(d.name)}" loading="lazy"${fb} />` : '';
    return `<div class="dish-photo" style="--c1:${c1};--c2:${c2}">${I[ICONS[key]]}${img}${extra}</div>`;
  }
  document.addEventListener('error', e => {
    const img = e.target;
    if (img.tagName !== 'IMG' || !img.closest('.dish-photo')) return;
    if (img.dataset.fallback) { img.src = img.dataset.fallback; delete img.dataset.fallback; } else img.remove();
  }, true);

  function ratingHTML(d) {
    if (!d.rating?.count) return `<span class="new-badge">${escapeHTML(t('card.new'))}</span>`;
    return `<span class="rating"><span class="star" aria-hidden="true">★</span><strong>${ratingNum(d.rating.average)}</strong> ${escapeHTML(t('card.reviews', { n: d.rating.count }))}</span>`;
  }

  function dishCard(d, i = 0) {
    cardDishes.set(d.id, d);
    const isFav = favorites.has(d.id);
    const ribbon = d.isBestSeller ? `<span class="best-ribbon">${escapeHTML(t('card.best'))}</span>` : '';
    const match = d.match ? `<span class="match-badge">${escapeHTML(t('card.match', { count: d.match.count, total: d.match.total }))}</span>` : '';
    return `
      <article class="dish-card" style="animation-delay:${Math.min(i, 8) * 60}ms">
        ${dishPhoto(d, ribbon + match)}
        <button type="button" class="fav-btn" data-fav="${d.id}" aria-pressed="${isFav}" aria-label="${escapeHTML(t(isFav ? 'card.remove' : 'card.save', { name: d.name }))}">${I.heart}</button>
        <div class="dish-body">
          <h3><a href="dish.html?id=${d.id}">${escapeHTML(d.name)}</a></h3>
          <div class="dish-meta">${ratingHTML(d)}<span class="price">${escapeHTML(priceFrom(d))}</span></div>
          <div class="card-actions">
            <a class="btn btn-soft btn-sm" href="dish.html?id=${d.id}" tabindex="-1">${escapeHTML(t('card.details'))} ${I.arrow}</a>
            <button type="button" class="add-btn" data-add="${d.id}" aria-label="${escapeHTML(t('card.addAria', { name: d.name }))}" title="${escapeHTML(t('card.add'))}">${I.plus}</button>
          </div>
        </div>
      </article>`;
  }
  const loadingHTML = (text = t('common.loading')) => `<div class="loading"><span class="spinner" aria-hidden="true"></span>${escapeHTML(text)}</div>`;

  /* ---------- Favorites (stored in the account) ---------- */
  const favorites = new Set();
  let favoritesReady = null;
  function loadFavorites() {
    favoritesReady = favoritesReady || getMe().then(me => (me
      ? api.favorites().then(r => { r.ids.forEach(id => favorites.add(id)); syncFavButtons(); })
      : null)).catch(() => null);
    return favoritesReady;
  }
  function syncFavButtons() {
    $$('[data-fav]').forEach(b => b.setAttribute('aria-pressed', String(favorites.has(Number(b.dataset.fav)))));
    $$('.fav-count').forEach(badge => { badge.hidden = favorites.size === 0; badge.textContent = favorites.size; });
  }
  async function toggleFavorite(id) {
    const me = await getMe();
    if (!me) { toast(t('common.loginToSave')); setTimeout(() => location.assign(loginUrl()), 800); return; }
    const on = favorites.has(id);
    on ? favorites.delete(id) : favorites.add(id); // optimistic
    syncFavButtons();
    try {
      await (on ? api.removeFavorite(id) : api.addFavorite(id));
      document.dispatchEvent(new CustomEvent('favorites:change', { detail: { id, isFavorite: !on } }));
    } catch (err) {
      on ? favorites.add(id) : favorites.delete(id);
      syncFavButtons();
      toast(err.message, 'error');
    }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-fav]');
    if (!b) return;
    e.preventDefault();
    toggleFavorite(Number(b.dataset.fav));
  });

  /* ---------- Ingredient picker (chips + suggestions) ---------- */
  let ingredientList = null;
  const getIngredients = () => (ingredientList ||= api.ingredients().then(r => r.ingredients).catch(() => []));

  /**
   * Turns <div class="ing-picker" data-name="prefer"> into chips + input with suggestions.
   * Returns { values(), set(list) }.
   */
  function ingredientPicker(root, { initial = [], onChange = () => {} } = {}) {
    let values = [...new Set(initial.map(v => v.trim()).filter(Boolean))];
    root.innerHTML = `<input class="ing-input" type="text" autocomplete="off" aria-label="${escapeHTML(t('search.label'))}" placeholder="${escapeHTML(t('search.addPh'))}" />
      <div class="ing-suggest" role="listbox" hidden></div>`;
    const input = $('.ing-input', root), box = $('.ing-suggest', root);
    let active = -1, options = [];

    const render = () => {
      $$('.ing-chip', root).forEach(c => c.remove());
      values.forEach(v => {
        const chip = document.createElement('span');
        chip.className = 'ing-chip';
        chip.innerHTML = `<span></span><button type="button" aria-label="${escapeHTML(t('search.remove', { name: v }))}">×</button>`;
        chip.firstChild.textContent = v;
        chip.querySelector('button').addEventListener('click', () => { values = values.filter(x => x !== v); render(); onChange(values); input.focus(); });
        root.insertBefore(chip, input);
      });
      input.placeholder = values.length ? '' : t('search.addPh');
    };
    const add = v => {
      const clean = String(v).trim().replace(/,$/, '');
      if (clean && !values.some(x => x.toLowerCase() === clean.toLowerCase()) && values.length < 10) {
        values.push(clean); render(); onChange(values);
      }
      input.value = ''; hide();
    };
    const hide = () => { box.hidden = true; active = -1; };
    const norm = v => v.toLocaleLowerCase(I18N.locale()).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/ə/g, 'e');
    const mark = (label, q) => {
      const i = norm(label).indexOf(norm(q));
      return i < 0 || !q ? escapeHTML(label)
        : `${escapeHTML(label.slice(0, i))}<mark>${escapeHTML(label.slice(i, i + q.length))}</mark>${escapeHTML(label.slice(i + q.length))}`;
    };
    /** Empty box → every ingredient (scroll to browse); typing → matches, best first */
    const show = async () => {
      const q = input.value.trim();
      const all = (await getIngredients()).filter(i => !values.includes(i.label));
      const nq = norm(q);
      if (!q) options = [...all].sort((a, b) => a.label.localeCompare(b.label, I18N.locale()));
      else {
        const starts = [], words = [], inside = [];
        all.forEach(i => {
          const l = norm(i.label);
          if (l.startsWith(nq)) starts.push(i);
          else if (l.split(/[\s-]+/).some(w => w.startsWith(nq))) words.push(i);
          else if (l.includes(nq)) inside.push(i);
        });
        const byLabel = (a, b) => a.label.localeCompare(b.label, I18N.locale());
        options = [...starts.sort(byLabel), ...words.sort(byLabel), ...inside.sort(byLabel)];
      }
      if (!options.length) {
        box.innerHTML = q ? `<p class="ing-none">${escapeHTML(t('search.noMatch', { q }))}</p>` : '';
        box.hidden = !q; active = -1; return;
      }
      const head = `<p class="ing-head">${escapeHTML(q ? t('search.matches', { n: options.length }) : t('search.allIngredients', { n: options.length }))}</p>`;
      box.innerHTML = head + options.map((o, i) => `<button type="button" role="option" data-i="${i}"><span>${mark(o.label, q)}</span><small>${escapeHTML(t('search.inDishes', { n: o.dishCount }))}</small></button>`).join('');
      box.hidden = false; box.scrollTop = 0; active = -1;
    };
    input.addEventListener('focus', show);
    input.addEventListener('click', () => { if (box.hidden) show(); });
    input.addEventListener('input', () => {
      if (input.value.includes(',')) { input.value.split(',').forEach(add); return; }
      show();
    });
    input.addEventListener('keydown', e => {
      const btns = $$('button', box);
      if (e.key === 'ArrowDown' && !box.hidden) { e.preventDefault(); active = Math.min(active + 1, btns.length - 1); }
      else if (e.key === 'ArrowUp' && !box.hidden) { e.preventDefault(); active = Math.max(active - 1, 0); }
      else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0 && options[active]) add(options[active].label); else if (input.value.trim()) add(input.value); else root.dispatchEvent(new CustomEvent('ing:submit', { bubbles: true })); return; }
      else if (e.key === 'Escape') { hide(); return; }
      else if (e.key === 'Backspace' && !input.value && values.length) { values.pop(); render(); onChange(values); return; }
      else return;
      btns.forEach((b, i) => b.setAttribute('aria-selected', String(i === active)));
      btns[active]?.scrollIntoView({ block: 'nearest' });
    });
    // Keep focus in the input while using the list (also when dragging its scrollbar)
    box.addEventListener('mousedown', e => { e.preventDefault(); const b = e.target.closest('button'); if (b) { add(options[b.dataset.i].label); input.focus(); show(); } });
    input.addEventListener('blur', () => setTimeout(() => { if (input.value.trim()) add(input.value); hide(); }, 150));
    root.addEventListener('click', e => { if (e.target === root) input.focus(); });
    render();
    return {
      values: () => [...values],
      set: list => { values = [...list]; render(); },
      flush: () => { if (input.value.trim()) add(input.value); } // add text typed but not yet confirmed
    };
  }

  /** <select> with "Max. 5 ₼ … Any budget" */
  /** <select> with "Max. 5 ₼ … Any budget" + "Enter amount…", which opens a number box for any budget */
  function budgetSelect(select, current) {
    const opts = [5, 8, 10, 12, 15, 20, 25, 30];
    const cur = Number(current) || 0;
    select.innerHTML = `<option value="">${escapeHTML(t('search.any'))}</option>` +
      opts.map(n => `<option value="${n}" ${cur === n ? 'selected' : ''}>${escapeHTML(t('search.max', { n }))}</option>`).join('') +
      (cur && !opts.includes(cur) ? `<option value="${cur}" selected>${escapeHTML(t('search.max', { n: cur }))}</option>` : '') +
      `<option value="custom">${escapeHTML(t('search.custom'))}</option>`;
    select.dataset.last = cur ? String(cur) : '';
    if (select.dataset.bound) return;
    select.dataset.bound = '1';

    const box = document.createElement('span');
    box.className = 'budget-custom';
    box.hidden = true;
    box.innerHTML = `<input type="number" inputmode="decimal" min="1" max="500" step="0.5" aria-label="${escapeHTML(t('search.customLabel'))}" placeholder="${escapeHTML(t('search.customPh'))}" /><span aria-hidden="true">₼</span>
      <button type="button" aria-label="${escapeHTML(t('search.customOk'))}">✓</button>`;
    select.after(box);
    const input = box.querySelector('input');
    const done = apply => {
      const n = Math.round(Number(String(input.value).replace(',', '.')) * 2) / 2;
      box.hidden = true; select.hidden = false;
      if (apply && n >= 1 && n <= 500) {
        budgetSelect(select, n);
        select.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        select.value = select.dataset.last || '';
      }
      select.focus();
    };
    // Stop the "custom" pick from reaching page listeners until a number is entered
    select.addEventListener('change', e => {
      if (select.value === 'custom') {
        e.stopImmediatePropagation();
        select.hidden = true; box.hidden = false;
        input.value = select.dataset.last || '';
        input.focus(); input.select();
      } else {
        select.dataset.last = select.value;
      }
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); done(true); }
      if (e.key === 'Escape') { e.preventDefault(); done(false); }
    });
    box.querySelector('button').addEventListener('mousedown', e => e.preventDefault());
    box.querySelector('button').addEventListener('click', () => done(true));
    input.addEventListener('blur', () => setTimeout(() => { if (!box.hidden) done(true); }, 120));
  }

  /* ---------- Order cart (kept in this browser; prices are re-checked by the server) ---------- */
  const CART_KEY = 'tw:cart';
  const cardDishes = new Map(); // dishes shown on cards, for the quick "+" button
  const readCart = () => {
    try { const v = JSON.parse(localStorage.getItem(CART_KEY)); return Array.isArray(v) ? v : []; } catch { return []; }
  };
  let storageOk = true;
  const writeCart = items => {
    try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch { storageOk = false; } // private mode: keep in memory
    memoryCart = items;
    syncCart();
    document.dispatchEvent(new CustomEvent('cart:change'));
  };
  let memoryCart = readCart();
  const cart = {
    items: () => (storageOk ? readCart() : memoryCart.map(i => ({ ...i }))),
    count: () => cart.items().reduce((n, i) => n + i.quantity, 0),
    /** dish: object from the API; variant: code or null */
    add(dish, variantCode = null, quantity = 1) {
      const v = dish.variants?.find(x => x.code === variantCode) || (dish.variants?.length ? dish.variants[0] : null);
      const items = cart.items();
      const key = `${dish.id}:${v?.code || ''}`;
      const found = items.find(i => `${i.dishId}:${i.variant || ''}` === key);
      if (found) found.quantity = Math.min(20, found.quantity + quantity);
      else items.push({ dishId: dish.id, variant: v?.code || null, quantity: Math.min(20, quantity), name: dish.name, variantLabel: v?.label || null, price: v ? v.price : dish.price, imageUrl: dish.imageUrl || null, category: dish.category?.slug || '', slug: dish.slug || '' });
      writeCart(items);
      return found ? found.quantity : quantity;
    },
    setQuantity(index, quantity) {
      const items = cart.items();
      if (!items[index]) return;
      if (quantity <= 0) items.splice(index, 1); else items[index].quantity = Math.min(20, quantity);
      writeCart(items);
    },
    remove(index) { cart.setQuantity(index, 0); },
    replace(items) { writeCart(items); },
    clear() { writeCart([]); }
  };
  function syncCart() {
    const n = cart.count();
    $$('.cart-count').forEach(b => { b.hidden = n === 0; b.textContent = n; });
    const btn = $('#orderBtn');
    if (btn) btn.setAttribute('aria-label', `${t('header.order')} — ${t('header.orderAria', { n })}`);
  }
  window.addEventListener('storage', e => { if (e.key === CART_KEY) { memoryCart = readCart(); syncCart(); } });
  function cartToast(name) {
    toast(t('cart.added', { name }), 'success');
    const btn = $('#orderBtn');
    if (btn) { btn.classList.remove('bump'); void btn.offsetWidth; btn.classList.add('bump'); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    e.preventDefault();
    const d = cardDishes.get(Number(b.dataset.add));
    if (!d) return;
    cart.add(d);
    cartToast(d.name);
  });

  /* ---------- Header ---------- */
  const NAV = [
    ['home', 'index.html', 'nav.home'],
    ['explore', 'explore.html', 'nav.explore'],
    ['favorites', 'favorites.html', 'nav.favorites'],
    ['about', 'about.html', 'nav.about'],
    ['visit', 'visit.html', 'nav.visit'],
    ['account', 'account.html', 'nav.account']
  ];
  const langSwitch = cls => `
    <div class="lang-switch ${cls}" role="group" aria-label="${escapeHTML(t('lang.label'))}">
      ${I18N.LANGS.map(l => `<button type="button" data-lang="${l}" lang="${l}" title="${I18N.NAMES[l]}" aria-pressed="${l === I18N.lang}">${l.toUpperCase()}</button>`).join('')}
    </div>`;

  function renderHeader() {
    const header = $('header.site-header');
    if (!header) return;
    const active = document.body.dataset.nav || document.body.dataset.page;
    header.innerHTML = `
      <div class="container header-inner">
        <a href="index.html" class="logo" aria-label="${escapeHTML(t('header.home'))}">
          <span class="logo-mark">${I.hat}</span>
          <span class="logo-text"><span class="logo-name">Tastewise.</span><span class="logo-sub">by AFA</span></span>
        </a>
        <nav class="main-nav" id="mainNav" aria-label="${escapeHTML(t('nav.main'))}">
          ${NAV.map(([key, href, label]) => `<a href="${href}" class="${key === active ? 'active' : ''}"${key === active ? ' aria-current="page"' : ''}>${escapeHTML(t(label))}</a>`).join('')}
        </nav>
        <div class="header-actions">
          <a href="order.html" class="order-btn${active === 'order' ? ' active' : ''}" id="orderBtn">${I.bag}<span class="order-label">${escapeHTML(t('header.order'))}</span><span class="cart-count" hidden>0</span></a>
          <a href="favorites.html" class="icon-btn" aria-label="${escapeHTML(t('header.favorites'))}">${I.heart}<span class="fav-count" hidden>0</span></a>
          <div class="auth-actions" id="authSlot"></div>
          <a href="explore.html" class="btn btn-primary btn-sm header-cta">${escapeHTML(t('cta.find'))} ${I.arrow}</a>
          <button class="menu-toggle" id="menuToggle" aria-label="${escapeHTML(t('nav.open'))}" aria-expanded="false" aria-controls="mainNav"><span></span><span></span><span></span></button>
        </div>
      </div>`;

    const toggle = $('#menuToggle'), nav = $('#mainNav');
    toggle.addEventListener('click', () => toggle.setAttribute('aria-expanded', String(nav.classList.toggle('open'))));
    $$('a', nav).forEach(a => a.addEventListener('click', () => { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }));
    syncCart();
    getMe().then(renderAuthSlot);
  }

  function renderAuthSlot(me) {
    const slot = $('#authSlot');
    if (!slot) return;
    if (!me) {
      slot.innerHTML = `<a href="${loginUrl()}" class="login-link">${I.user}<span>${escapeHTML(t('auth.login'))}</span></a>`;
      return;
    }
    const first = me.fullName.split(' ')[0];
    slot.innerHTML = `
      <div class="user-menu">
        <button class="user-btn" id="userBtn" aria-haspopup="true" aria-expanded="false">
          <span class="avatar" aria-hidden="true">${escapeHTML(first[0].toUpperCase())}</span><span class="user-name">${escapeHTML(first)}</span>
        </button>
        <div class="user-dropdown" id="userDropdown" hidden>
          <div class="dd-head"><strong>${escapeHTML(me.fullName)}</strong>${escapeHTML(me.email)}</div>
          <a href="account.html">${escapeHTML(t('user.account'))}</a>
          <a href="favorites.html">${escapeHTML(t('user.favorites'))}</a>
          <a href="account.html#orders">${escapeHTML(t('user.orders'))}</a>
          <a href="account.html#reservations">${escapeHTML(t('user.reservations'))}</a>
          ${me.role === 'admin' ? `<a href="admin-orders.html">${escapeHTML(t('user.adminOrders'))}</a><a href="admin.html">${escapeHTML(t('user.admin'))}</a><a href="admin-users.html">${escapeHTML(t('user.adminUsers'))}</a>` : ''}
          <button type="button" id="logoutBtn">${escapeHTML(t('user.logout'))}</button>
        </div>
      </div>`;
    const btn = $('#userBtn'), dd = $('#userDropdown');
    btn.addEventListener('click', e => { e.stopPropagation(); dd.hidden = !dd.hidden; btn.setAttribute('aria-expanded', String(!dd.hidden)); });
    document.addEventListener('click', e => { if (!e.target.closest('.user-menu')) { dd.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') dd.hidden = true; });
    $('#logoutBtn').addEventListener('click', async () => { await api.logout().catch(() => {}); location.assign('index.html'); });
  }

  /* ---------- Footer ---------- */
  function renderFooter() {
    const footer = $('footer.site-footer');
    if (!footer) return;
    footer.innerHTML = `
      <div class="wave-top">${WAVE}</div>
      <div class="container">
        <div class="footer-grid">
          <div>
            <a href="index.html" class="logo"><span class="logo-mark">${I.hat}</span><span class="logo-text"><span class="logo-name">Tastewise.</span><span class="logo-sub">by AFA</span></span></a>
            <p class="tagline">${escapeHTML(t('footer.tagline'))}</p>
          </div>
          <div class="divider"></div>
          <div>
            <h3>${escapeHTML(t('footer.newsTitle'))}</h3>
            <p>${escapeHTML(t('footer.newsText'))}</p>
            <form class="news-form" id="newsForm" novalidate>
              <input type="email" name="email" required autocomplete="email" placeholder="${escapeHTML(t('footer.emailPh'))}" aria-label="${escapeHTML(t('footer.emailPh'))}" />
              <button type="submit" class="btn btn-primary">${escapeHTML(t('footer.subscribe'))}</button>
            </form>
            <div class="news-msg" id="newsMsg" role="status"></div>
          </div>
          <div class="divider"></div>
          <div>
            <h3>${escapeHTML(t('footer.follow'))}</h3>
            <div class="socials">
              <a href="https://www.instagram.com/" target="_blank" rel="noopener" aria-label="Instagram">${SOCIAL.instagram}</a>
              <a href="https://www.facebook.com/" target="_blank" rel="noopener" aria-label="Facebook">${SOCIAL.facebook}</a>
              <a href="https://www.youtube.com/" target="_blank" rel="noopener" aria-label="YouTube">${SOCIAL.youtube}</a>
            </div>
          </div>
        </div>
        <div class="footer-bottom">
          <span>${escapeHTML(t('footer.rights', { year: new Date().getFullYear() }))}</span>
          <div class="footer-lang"><span>${escapeHTML(t('footer.lang'))}:</span>${langSwitch('')}</div>
          <nav class="footer-links" aria-label="Footer">
            ${NAV.slice(0, 4).map(([, href, label]) => `<a href="${href}">${escapeHTML(t(label))}</a>`).join('')}
            <a href="visit.html">${escapeHTML(t('footer.contact'))}</a>
          </nav>
        </div>
      </div>`;
    $$('[data-lang]', footer).forEach(b => b.addEventListener('click', () => I18N.setLang(b.dataset.lang)));
    $('#newsForm').addEventListener('submit', async e => {
      e.preventDefault();
      const form = e.currentTarget, msg = $('#newsMsg');
      const btn = form.querySelector('button');
      btn.disabled = true;
      try {
        const res = await api.subscribe(form.email.value);
        msg.textContent = res.message;
        form.reset();
      } catch (err) {
        msg.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ---------- Form helpers ---------- */
  function showMsg(el, text, type = 'error') {
    if (!el) return;
    el.hidden = !text;
    el.className = `form-msg ${type}`;
    el.textContent = text || '';
  }
  /** Marks fields from an API VALIDATION_ERROR (details: [{field, message}]) */
  function showFieldErrors(form, details = []) {
    $$('[aria-invalid]', form).forEach(i => i.removeAttribute('aria-invalid'));
    $$('.field-error', form).forEach(e => { e.textContent = ''; });
    details.forEach(({ field, message }) => {
      const input = form.elements[field];
      if (!input || !input.setAttribute) return;
      input.setAttribute('aria-invalid', 'true');
      const err = input.closest('.form-field')?.querySelector('.field-error');
      if (err && !err.textContent) err.textContent = message;
    });
  }
  function setBusy(btn, busy, text) {
    if (!btn) return;
    if (busy) { btn.dataset.label = btn.innerHTML; btn.disabled = true; if (text) btn.textContent = text; }
    else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
  }
  document.addEventListener('click', e => {
    const tog = e.target.closest('.pw-toggle');
    if (!tog) return;
    const input = tog.parentElement.querySelector('input');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    if (tog.classList.contains('pw-eye')) tog.setAttribute('aria-label', t(show ? 'pw.hide' : 'pw.show')); // icon button
    else tog.textContent = t(show ? 'pw.hide' : 'pw.show');
    tog.setAttribute('aria-pressed', String(show));
  });

  /** AFA on the Baku seaside — opened in Google Maps when an address is clicked. */
  const MAP = { lat: 40.3722, lng: 49.8443 };
  const mapsUrl = () => `https://www.google.com/maps/search/?api=1&query=${MAP.lat}%2C${MAP.lng}`;
  const setAddress = text => $$('[data-restaurant="address"]').forEach(el => {
    el.innerHTML = `<a class="addr-link" href="${mapsUrl()}" target="_blank" rel="noopener" title="${escapeHTML(t('visit.mapOpen'))}">${escapeHTML(text)}</a>`;
  });

  /** Fills [data-restaurant="address|phone|hours|description|email"] elements from the API. */
  function fillRestaurant() {
    const setHours = h => $$('[data-restaurant="hours"]').forEach(el => { el.textContent = t('info.hoursValue', { from: h[0], to: h[1] }); });
    setHours(['10:00', '23:00']);
    setAddress(t('info.addressValue'));
    return api.restaurant().then(({ restaurant: r }) => {
      setAddress(r.address);
      $$('[data-restaurant="description"]').forEach(el => { el.textContent = r.description; });
      $$('[data-restaurant="email"]').forEach(el => { el.textContent = r.email; if (el.tagName === 'A') el.href = `mailto:${r.email}`; });
      $$('[data-restaurant="phone"]').forEach(el => { el.textContent = r.phone; if (el.tagName === 'A') el.href = `tel:${r.phone.replace(/[^\d+]/g, '')}`; });
      if (r.openingHours?.mon) setHours(r.openingHours.mon);
      return r;
    }).catch(() => null);
  }

  /* ---------- Boot ---------- */
  // Scripts sit at the end of <body>: translate static text BEFORE page scripts run.
  const boot = () => {
    I18N.apply(); renderHeader(); renderFooter(); loadFavorites();
    if ($('[data-restaurant]')) fillRestaurant(); // address / phone / hours blocks on any page
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.TW = {
    $, $$, escapeHTML, param, price, priceFrom, stars, ratingNum, cuisineLabel, dietLabel, SPICE, I, t,
    getMe, requireLogin, loginUrl, safeNext,
    toast, dishCard, dishPhoto, ratingHTML, loadingHTML,
    favorites, loadFavorites, syncFavButtons, cart, cartToast, catIcon,
    ingredientPicker, budgetSelect, fillRestaurant, MAP, mapsUrl,
    showMsg, showFieldErrors, setBusy
  };
})();
