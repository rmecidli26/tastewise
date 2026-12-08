import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { t } from '../i18n.js';
import { query, transaction } from '../db.js';
import { listTables, busyOnDate, takenIds, pickTables, toMinutes, DEFAULT_DURATION } from '../services/tables.js';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireVerified } from '../middleware/auth.js';

const router = Router();
const { timeZone, firstSlot, lastSlot, maxDaysAhead, maxActivePerUser } = config.reservations;

const reservationSchema = z.object({
  date: z.string({ required_error: 'v.date' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'v.date'),
  time: z.string({ required_error: 'v.time' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'v.time')
    .refine(t => t >= firstSlot && t <= lastSlot, 'v.time.range'),
  guests: z.number({ required_error: 'v.guests.required', invalid_type_error: 'v.guests.required' }).int('v.guests.required').min(1, 'v.guests.min').max(20, 'v.guests.max'),
  phone: z.string({ required_error: 'v.phone' }).trim().regex(/^\+?[0-9\s\-()]{7,20}$/, 'v.phone'),
  note: z.string().trim().max(500, 'v.note.long').default(''),
  tableIds: z.array(z.number().int().positive()).max(12, 'v.invalid').optional()
});
const availabilitySchema = z.object({
  date: z.string({ required_error: 'v.date' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'v.date')
});
const idParam = z.object({ id: z.coerce.number({ invalid_type_error: 'v.id' }).int('v.id').positive('v.id') });

/** Columns shared by user and admin views; dates shown in restaurant local time. */
export const RESERVATION_SELECT = `
  rs.id, rs.reserved_at, rs.guests, rs.phone, rs.note, rs.status, rs.admin_note, rs.created_at,
  to_char(rs.reserved_at AT TIME ZONE '${timeZone}', 'YYYY-MM-DD') AS local_date,
  to_char(rs.reserved_at AT TIME ZONE '${timeZone}', 'HH24:MI')    AS local_time,
  (rs.status IN ('pending', 'confirmed') AND rs.reserved_at > now()) AS can_cancel, rs.duration_min,
  (SELECT COALESCE(json_agg(json_build_object('id', tb.id, 'code', tb.code, 'seats', tb.seats) ORDER BY tb.code), '[]'::json)
     FROM reservation_tables rt JOIN restaurant_tables tb ON tb.id = rt.table_id WHERE rt.reservation_id = rs.id) AS tables`;

export const toReservation = r => ({
  id: r.id,
  reservedAt: r.reserved_at,
  date: r.local_date,
  time: r.local_time,
  guests: r.guests,
  phone: r.phone,
  note: r.note,
  status: r.status,
  adminNote: r.admin_note,
  canCancel: r.can_cancel,
  durationMin: r.duration_min,
  tables: r.tables || [],
  createdAt: r.created_at,
  ...(r.user_name && { user: { name: r.user_name, email: r.user_email } })
});

// GET /api/reservations/availability?date=YYYY-MM-DD — the floor plan and who holds which table when.
// Public and anonymous: only table ids and time ranges are returned, never who booked.
router.get('/reservations/availability', validate(availabilitySchema, 'query'), asyncHandler(async (req, res) => {
  const { date } = req.valid.query;
  const { rows: [restaurant] } = await query('SELECT id FROM restaurants ORDER BY id LIMIT 1');
  if (!restaurant) throw new HttpError(503, 'NO_RESTAURANT');
  const [tables, busy] = await Promise.all([
    listTables({ query }, restaurant.id),
    busyOnDate({ query }, restaurant.id, date).catch(err => {
      if (String(err.code).startsWith('22')) throw new HttpError(400, 'INVALID_DATE');
      throw err;
    })
  ]);
  res.set('Cache-Control', 'no-store');
  res.json({ date, durationMin: DEFAULT_DURATION, tables, busy });
}));

// POST /api/reservations
router.post('/reservations', requireVerified, validate(reservationSchema), asyncHandler(async (req, res) => {
  const { date, time, guests, phone, note, tableIds } = req.valid.body;

  const { rows: [check] } = await query(
    `SELECT ($1::date + $2::time) AT TIME ZONE $3            AS reserved_at,
            (($1::date + $2::time) AT TIME ZONE $3) > now() + interval '1 hour' AS is_future,
            $1::date <= (now() AT TIME ZONE $3)::date + $4::int AS in_range`,
    [date, time, timeZone, maxDaysAhead]
  ).catch(err => {
    // 22xxx = invalid date/time value, e.g. 2026-02-30
    if (String(err.code).startsWith('22')) throw new HttpError(400, 'INVALID_DATE');
    throw err;
  });

  if (!check.is_future) throw new HttpError(400, 'INVALID_TIME');
  if (!check.in_range) throw new HttpError(400, 'INVALID_DATE', { key: 'err.DATE_TOO_FAR', vars: { days: maxDaysAhead } });

  const { rows: [{ active }] } = await query(
    `SELECT COUNT(*) AS active FROM reservations
      WHERE user_id = $1 AND status IN ('pending', 'confirmed') AND reserved_at > now()`,
    [req.user.id]
  );
  if (active >= maxActivePerUser) {
    throw new HttpError(409, 'TOO_MANY_RESERVATIONS', { vars: { count: active } });
  }

  const { rows: [restaurant] } = await query('SELECT id FROM restaurants ORDER BY id LIMIT 1');
  if (!restaurant) throw new HttpError(503, 'NO_RESTAURANT');

  const created = await transaction(async db => {
    const tables = await listTables(db, restaurant.id);
    let chosen = [];
    if (tables.length) {
      // One booking at a time per day, so two guests can never take the same table
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`tables:${restaurant.id}:${date}`]);
      const taken = takenIds(await busyOnDate(db, restaurant.id, date), toMinutes(time), DEFAULT_DURATION);
      if (tableIds?.length) {
        const byId = new Map(tables.map(t => [Number(t.id), t]));
        const ids = [...new Set(tableIds)];
        if (ids.some(id => !byId.has(id))) throw new HttpError(400, 'TABLES_INVALID');
        if (ids.some(id => taken.has(id))) throw new HttpError(409, 'TABLE_TAKEN');
        chosen = ids.map(id => byId.get(id));
        const seats = chosen.reduce((n, t) => n + t.seats, 0);
        if (seats < guests) throw new HttpError(400, 'TABLE_CAPACITY', { vars: { seats, guests } });
        // No unneeded tables: every table must be necessary for this party
        if (chosen.some(t => seats - t.seats >= guests)) throw new HttpError(400, 'TABLES_INVALID');
      } else {
        chosen = pickTables(tables, taken, guests);
        if (!chosen) throw new HttpError(409, 'NO_TABLE');
      }
    }
    const { rows: [r] } = await db.query(
      `INSERT INTO reservations (user_id, restaurant_id, reserved_at, guests, phone, note, duration_min)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [req.user.id, restaurant.id, check.reserved_at, guests, phone, note, DEFAULT_DURATION]
    );
    for (const tb of chosen) {
      await db.query('INSERT INTO reservation_tables (reservation_id, table_id) VALUES ($1, $2)', [r.id, tb.id]);
    }
    return r;
  });
  const { rows: [row] } = await query(`SELECT ${RESERVATION_SELECT} FROM reservations rs WHERE rs.id = $1`, [created.id]);
  res.status(201).json({
    message: t(req.lang, 'msg.reservationSent'),
    reservation: toReservation(row)
  });
}));

// GET /api/me/reservations
router.get('/me/reservations', requireAuth, asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT ${RESERVATION_SELECT} FROM reservations rs
      WHERE rs.user_id = $1
      ORDER BY (rs.reserved_at > now()) DESC, rs.reserved_at ASC
      LIMIT 50`,
    [req.user.id]
  );
  res.json({ reservations: rows.map(toReservation) });
}));

// POST /api/me/reservations/:id/cancel
router.post('/me/reservations/:id/cancel', requireAuth, validate(idParam, 'params'), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE reservations rs SET status = 'cancelled', updated_at = now()
      WHERE rs.id = $1 AND rs.user_id = $2
        AND rs.status IN ('pending', 'confirmed') AND rs.reserved_at > now()
      RETURNING ${RESERVATION_SELECT}`,
    [req.valid.params.id, req.user.id]
  );
  if (!rows[0]) throw new HttpError(404, 'NOT_CANCELLABLE');
  res.json({ message: t(req.lang, 'msg.reservationCancelled'), reservation: toReservation(rows[0]) });
}));

export default router;
