/* Restaurant floor plan (SVG) + table selection rules, shared by the reservation page and "My reservations" */
(() => {
  const SIZE = { 2: [0, 0], 4: [110, 70], 6: [150, 70], 8: [190, 78] };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const chair = (cx, cy, rot) => `<rect class="chair" x="${cx - 11}" y="${cy - 8}" width="22" height="16" rx="6" transform="rotate(${rot} ${cx} ${cy})"/>`;

  function tableSvg(tb, status) {
    const x = tb.x, y = tb.y; let chairs = '', body;
    if (tb.shape === 'round') {
      const r = tb.seats <= 2 ? 34 : 44;
      body = `<circle class="tbl-body" cx="${x}" cy="${y}" r="${r}"/>`;
      for (let i = 0; i < tb.seats; i++) {
        const a = (tb.seats === 2 ? [180, 0][i] : (360 / tb.seats) * i - 90) * Math.PI / 180;
        chairs += chair(x + Math.cos(a) * (r + 15), y + Math.sin(a) * (r + 15), a * 180 / Math.PI + 90);
      }
    } else {
      const [w, h] = SIZE[tb.seats] || [40 + tb.seats * 20, 70];
      body = `<rect class="tbl-body" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="14"/>`;
      const top = Math.ceil(tb.seats / 2), bot = tb.seats - top;
      const row = (k, cy) => { for (let i = 0; i < k; i++) chairs += chair(x - w / 2 + (w / k) * (i + .5), cy, 0); };
      row(top, y - h / 2 - 14); row(bot, y + h / 2 + 14);
    }
    const label = t('map.tableAria', { code: tb.code, seats: tb.seats, status: t('map.' + ({ busy: 'busy', sel: 'selected', small: 'small', free: 'free' }[status])) });
    return `<g class="tbl ${status}" data-id="${tb.id}" role="button" tabindex="${status === 'busy' || status === 'small' ? -1 : 0}" aria-pressed="${status === 'sel'}" aria-disabled="${status === 'busy' || status === 'small'}" aria-label="${esc(label)}"><title>${esc(label)}</title>
      ${chairs}${body}
      <text class="tbl-code" x="${x}" y="${y - 2}" text-anchor="middle">${esc(tb.code)}</text>
      <text class="tbl-seats" x="${x}" y="${y + 17}" text-anchor="middle">${tb.seats} ${esc(t('map.seatsShort'))}</text>
    </g>`;
  }

  /** One table is enough for the party (<= biggest table) → "single" mode; bigger parties combine tables. */
  const mode = (tables, guests) => (guests <= Math.max(0, ...tables.map(x => x.seats)) ? 'single' : 'multi');

  /** SVG string. taken: Set of busy table ids; selected: array of tables; guests: party size. */
  function render(tables, { taken = new Set(), selected = [], guests = 1 } = {}) {
    const sel = new Set(selected.map(x => Number(x.id))), single = mode(tables, guests) === 'single';
    const status = tb => taken.has(Number(tb.id)) ? 'busy' : sel.has(Number(tb.id)) ? 'sel' : (single && tb.seats < guests ? 'small' : 'free');
    return `<svg viewBox="0 0 1000 620" role="group" aria-label="${esc(t('map.title'))}">
      <rect class="room" x="6" y="6" width="988" height="608" rx="26"/>
      <path class="win" d="M60 6h420M560 6h300" />
      <text class="zone" x="270" y="34" text-anchor="middle">${esc(t('map.zone.window'))}</text>
      <text class="zone" x="870" y="40" text-anchor="middle">${esc(t('map.zone.terrace'))}</text>
      <text class="zone" x="830" y="282" text-anchor="middle">${esc(t('map.zone.family'))}</text>
      <path class="door" d="M610 614h120"/><text class="zone" x="670" y="600" text-anchor="middle">${esc(t('map.entrance'))}</text>
      ${tables.map(tb => tableSvg(tb, status(tb))).join('')}
    </svg>`;
  }

  /** Click on a table → new selection, or null when that table cannot be chosen. One table replaces the other. */
  function toggle(selected, tb, tables, guests, taken = new Set()) {
    if (taken.has(Number(tb.id))) return null;
    const has = selected.some(x => x.id === tb.id);
    if (mode(tables, guests) === 'single') {
      if (has) return [];
      return tb.seats >= guests ? [tb] : null;
    }
    return has ? selected.filter(x => x.id !== tb.id) : [...selected, tb];
  }

  const seatsOf = sel => sel.reduce((n, x) => n + x.seats, 0);
  /** Enough seats, no table that is not needed, none taken. */
  const valid = (sel, guests, taken = new Set()) => sel.length > 0 && !sel.some(x => taken.has(Number(x.id))) && seatsOf(sel) >= guests && !sel.some(x => seatsOf(sel) - x.seats >= guests);

  /** Best tables automatically (same rule as backend/src/services/tables.js). */
  function pick(tables, taken, n) {
    const free = tables.filter(x => !taken.has(Number(x.id)));
    const single = free.filter(x => x.seats >= n).sort((a, b) => a.seats - b.seats || a.code.localeCompare(b.code))[0];
    if (single) return [single];
    const chosen = []; let seats = 0;
    for (const x of [...free].sort((a, b) => b.seats - a.seats || a.code.localeCompare(b.code))) { if (seats >= n) break; chosen.push(x); seats += x.seats; }
    if (seats < n) return null;
    for (const x of [...chosen].sort((a, b) => a.seats - b.seats)) if (seats - x.seats >= n) { chosen.splice(chosen.indexOf(x), 1); seats -= x.seats; }
    return chosen;
  }

  /** Busy table ids at `min` (minutes of the service day) for a booking of `duration` minutes. */
  function takenAt(busy, min, duration = 120) {
    const out = new Set();
    for (const b of busy || []) if (b.from < min + duration && min < b.to) out.add(b.tableId);
    return out;
  }

  window.FloorMap = { render, toggle, valid, pick, takenAt, mode, seatsOf };
})();
