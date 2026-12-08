// Table availability and assignment. A reservation holds its tables for `duration_min` minutes.
import { config } from '../config.js';

const { timeZone } = config.reservations;
export const DEFAULT_DURATION = 120;

/** Active tables of the restaurant, in a stable order. */
export const listTables = (db, restaurantId) => db.query(
  `SELECT id, code, seats, zone, shape, x, y FROM restaurant_tables
    WHERE restaurant_id = $1 AND is_active ORDER BY code`, [restaurantId]
).then(r => r.rows);

/** Bookings (pending + confirmed) of one local date: which table, from/to in minutes after midnight. */
export const busyOnDate = (db, restaurantId, date) => db.query(
  `SELECT rt.table_id,
          (extract(hour FROM rs.reserved_at AT TIME ZONE $3) * 60 + extract(minute FROM rs.reserved_at AT TIME ZONE $3))::int AS start_min,
          rs.duration_min
     FROM reservations rs JOIN reservation_tables rt ON rt.reservation_id = rs.id
    WHERE rs.restaurant_id = $1 AND rs.status IN ('pending', 'confirmed')
      AND (rs.reserved_at AT TIME ZONE $3)::date = $2::date`,
  [restaurantId, date, timeZone]
).then(r => r.rows.map(b => ({ tableId: Number(b.table_id), from: b.start_min, to: b.start_min + b.duration_min })));

export const toMinutes = hhmm => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Ids of the tables that are taken at some moment of [start, start + duration). */
export function takenIds(busy, startMin, duration = DEFAULT_DURATION) {
  const out = new Set();
  for (const b of busy) if (b.from < startMin + duration && startMin < b.to) out.add(b.tableId);
  return out;
}

/**
 * Best tables for a party: the smallest single table that fits, otherwise the fewest tables
 * (largest first), then drop any table that is not needed. Returns null when nothing fits.
 * Must stay in sync with pickTables() in frontend/js/reserve.js.
 */
export function pickTables(tables, taken, guests) {
  const free = tables.filter(t => !taken.has(Number(t.id)));
  const single = free.filter(t => t.seats >= guests).sort((a, b) => a.seats - b.seats || a.code.localeCompare(b.code))[0];
  if (single) return [single];
  const chosen = [];
  let seats = 0;
  for (const t of [...free].sort((a, b) => b.seats - a.seats || a.code.localeCompare(b.code))) {
    if (seats >= guests) break;
    chosen.push(t); seats += t.seats;
  }
  if (seats < guests) return null;
  for (const t of [...chosen].sort((a, b) => a.seats - b.seats)) {
    if (seats - t.seats >= guests) { chosen.splice(chosen.indexOf(t), 1); seats -= t.seats; }
  }
  return chosen;
}
