// Table availability and assignment. A reservation holds its tables for `duration_min` minutes.
import { config } from '../config.js';
import { DAY_SHIFT } from './hours.js';

const { timeZone } = config.reservations;
export const DEFAULT_DURATION = 120;

/** Active tables of the restaurant, in a stable order. */
export const listTables = (db, restaurantId) => db.query(
  `SELECT id, code, seats, zone, shape, x, y FROM restaurant_tables
    WHERE restaurant_id = $1 AND is_active ORDER BY code`, [restaurantId]
).then(r => r.rows);

/**
 * Bookings (pending + confirmed) of one service day (opening → past-midnight closing): which table, from/to in
 * minutes after that day's midnight (so 00:30 after midnight is 1470). `excludeId` leaves one reservation out
 * (used when its owner is changing tables).
 */
export const busyOnDate = (db, restaurantId, date, excludeId = null) => db.query(
  `SELECT rt.table_id,
          (EXTRACT(EPOCH FROM ((rs.reserved_at AT TIME ZONE $3) - $2::date::timestamp)) / 60)::int AS start_min,
          rs.duration_min
     FROM reservations rs JOIN reservation_tables rt ON rt.reservation_id = rs.id
    WHERE rs.restaurant_id = $1 AND rs.status IN ('pending', 'confirmed')
      AND (($4::bigint IS NULL) OR rs.id <> $4)
      AND ((rs.reserved_at AT TIME ZONE $3) - make_interval(hours => $5))::date = $2::date
   UNION ALL
   -- a guest who orders at table B2 sits there: the table is taken for 2 hours from the order
   SELECT tb.id AS table_id,
          (EXTRACT(EPOCH FROM ((o.created_at AT TIME ZONE $3) - $2::date::timestamp)) / 60)::int AS start_min,
          ${DEFAULT_DURATION}::smallint AS duration_min
     FROM orders o JOIN restaurant_tables tb ON tb.restaurant_id = $1 AND tb.is_active AND upper(tb.code) = upper(o.table_no)
    WHERE o.fulfillment = 'dinein' AND o.status IN ('pending', 'confirmed', 'ready', 'completed')
      AND ((o.created_at AT TIME ZONE $3) - make_interval(hours => $5))::date = $2::date`,
  [restaurantId, date, timeZone, excludeId, DAY_SHIFT]
).then(r => r.rows.map(b => ({ tableId: Number(b.table_id), from: b.start_min, to: b.start_min + b.duration_min })));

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
