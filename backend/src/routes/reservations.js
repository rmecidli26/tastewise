import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { t } from '../i18n.js';
import { query, transaction } from '../db.js';
import { listTables, busyOnDate, takenIds, pickTables } from '../services/tables.js';
import { hoursFor, dayMinutes, DAY_SHIFT } from '../services/hours.js';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import { availabilityLimiter } from '../middleware/rateLimit.js';
import { scheduleAutoConfirm } from '../services/autoConfirmTimer.js';
import { sendReservationReceivedEmail, sendReservationCancelledEmail } from '../services/email.js';

const router = Router();
const { timeZone, maxDaysAhead, maxActivePerUser, cancelCutoffMinutes, durationMin, durationMax, durationStep, durationDefault } = config.reservations;

const reservationSchema = z.object({
  date: z.string({ required_error: 'v.date' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'v.date'),
  time: z.string({ required_error: 'v.time' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'v.time'),
  guests: z.number({ required_error: 'v.guests.required', invalid_type_error: 'v.guests.required' }).int('v.guests.required').min(1, 'v.guests.min').max(20, 'v.guests.max'),
  phone: z.string({ required_error: 'v.phone' }).trim().regex(/^\+?[0-9\s\-()]{7,20}$/, 'v.phone'),
  note: z.string().trim().max(500, 'v.note.long').default(''),
  tableIds: z.array(z.number().int().positive()).max(12, 'v.invalid').optional(),
  // how long the guest keeps the table (minutes): 60 … 210, in 30-minute steps
  durationMin: z.number().int('v.duration').min(durationMin, 'v.duration').max(durationMax, 'v.duration')
    .refine(n => (n - durationMin) % durationStep === 0, 'v.duration').default(durationDefault)
});
const availabilitySchema = z.object({
  date: z.string({ required_error: 'v.date' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'v.date'),
  exclude: z.coerce.number().int().positive().optional()   // my own reservation, while changing its tables
});
const tablesSchema = z.object({ tableIds: z.array(z.number().int().positive()).min(1, 'v.invalid').max(12, 'v.invalid') });
const idParam = z.object({ id: z.coerce.number({ invalid_type_error: 'v.id' }).int('v.id').positive('v.id') });

/** Columns shared by user and admin views; dates shown in restaurant local time. */
export const RESERVATION_SELECT = `
  rs.id, rs.reserved_at, rs.guests, rs.phone, rs.note, rs.status, rs.admin_note, rs.created_at,
  to_char(rs.reserved_at AT TIME ZONE '${timeZone}', 'YYYY-MM-DD') AS local_date,
  to_char(rs.reserved_at AT TIME ZONE '${timeZone}', 'HH24:MI')    AS local_time,
  -- cancel: any time before it is confirmed; once confirmed, until 2.5 hours before the reservation
  (rs.reserved_at > now() AND (rs.status = 'pending' OR (rs.status = 'confirmed' AND rs.reserved_at > now() + interval '${cancelCutoffMinutes} minutes'))) AS can_cancel,
  (rs.status IN ('pending', 'confirmed') AND rs.reserved_at > now()) AS can_edit, rs.duration_min,
  -- the admin can free the table early while the guests are (or were) at it
  (rs.status IN ('pending', 'confirmed') AND rs.reserved_at <= now() AND rs.reserved_at + make_interval(mins => rs.duration_min::int) > now()) AS can_release,
  to_char((rs.reserved_at AT TIME ZONE '${timeZone}') - interval '${DAY_SHIFT} hours', 'YYYY-MM-DD') AS service_date,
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
  canEdit: r.can_edit,
  canRelease: r.can_release,
  durationMin: r.duration_min,
  serviceDate: r.service_date,
  tables: r.tables || [],
  createdAt: r.created_at,
  ...(r.user_name && { user: { name: r.user_name, email: r.user_email } })
});

/** Only the owner may exclude his own reservation from the busy list. */
const ownedId = async (id, userId) => {
  if (!userId) return null;
  const { rows } = await query('SELECT id FROM reservations WHERE id = $1 AND user_id = $2', [id, userId]);
  return rows[0] ? id : null;
};

// GET /api/reservations/availability?date=YYYY-MM-DD — the floor plan and who holds which table when.
// Public and anonymous: only table ids and time ranges are returned, never who booked.
router.get('/reservations/availability', availabilityLimiter, validate(availabilitySchema, 'query'), asyncHandler(async (req, res) => {
  const { date, exclude } = req.valid.query;
  const hrs = hoursFor(date);
  const { rows: [restaurant] } = await query('SELECT id FROM restaurants ORDER BY id LIMIT 1');
  if (!restaurant) throw new HttpError(503, 'NO_RESTAURANT');
  const [tables, busy] = await Promise.all([
    listTables({ query }, restaurant.id),
    busyOnDate({ query }, restaurant.id, date, exclude ? await ownedId(exclude, req.user?.id) : null).catch(err => {
      if (String(err.code).startsWith('22')) throw new HttpError(400, 'INVALID_DATE');
      throw err;
    })
  ]);
  res.set('Cache-Control', 'no-store');
  res.json({
    date, durationMin: durationDefault, durations: { min: durationMin, max: durationMax, step: durationStep, default: durationDefault }, tables, busy,
    hours: { open: hrs.open, close: hrs.close, lastReservation: hrs.lastReservation, openLabel: hrs.openLabel, closeLabel: hrs.closeLabel, lastReservationLabel: hrs.lastReservationLabel }
  });
}));

// POST /api/reservations
router.post('/reservations', requireVerified, validate(reservationSchema), asyncHandler(async (req, res) => {
  const { date, time, guests, phone, note, tableIds, durationMin: duration } = req.valid.body;

  // Opening hours of that date; a time like 00:30 means after midnight, i.e. the next calendar day
  const hrs = hoursFor(date), mins = dayMinutes(time);
  if (mins < hrs.open || mins > hrs.lastReservation) {
    throw new HttpError(400, 'RES_CLOSED', { vars: { from: hrs.openLabel, to: hrs.lastReservationLabel, close: hrs.closeLabel } });
  }
  // The whole stay must end by closing time
  if (mins + duration > hrs.close) {
    throw new HttpError(400, 'RES_DURATION_CLOSE', { vars: { close: hrs.closeLabel, max: (hrs.close - mins) / 60 } });
  }
  const { rows: [check] } = await query(
    `SELECT (($1::date + $5::int) + $2::time) AT TIME ZONE $3            AS reserved_at,
            ((($1::date + $5::int) + $2::time) AT TIME ZONE $3) > now() + interval '1 hour' AS is_future,
            $1::date <= (now() AT TIME ZONE $3)::date + $4::int AS in_range`,
    [date, time, timeZone, maxDaysAhead, mins >= 1440 ? 1 : 0]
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
      const taken = takenIds(await busyOnDate(db, restaurant.id, date), mins, duration);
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
      [req.user.id, restaurant.id, check.reserved_at, guests, phone, note, duration]
    );
    for (const tb of chosen) {
      await db.query('INSERT INTO reservation_tables (reservation_id, table_id) VALUES ($1, $2)', [r.id, tb.id]);
    }
    return r;
  });
  const { rows: [row] } = await query(`SELECT ${RESERVATION_SELECT} FROM reservations rs WHERE rs.id = $1`, [created.id]);
  // Confirmation of the request by email (a failed email must not undo the reservation)
  query('SELECT full_name, email, locale FROM users WHERE id = $1', [req.user.id])
    .then(({ rows: [u] }) => sendReservationReceivedEmail(u, row))
    .catch(err => console.error('[email] reservation received', err.message));
  scheduleAutoConfirm();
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

// PUT /api/me/reservations/:id/tables  { tableIds } — change my tables for the same date and time
router.put('/me/reservations/:id/tables', requireAuth, validate(idParam, 'params'), validate(tablesSchema), asyncHandler(async (req, res) => {
  const { tableIds } = req.valid.body, id = req.valid.params.id;
  await transaction(async db => {
    const { rows: [rs] } = await db.query(
      `SELECT rs.id, rs.restaurant_id, rs.guests, rs.duration_min,
              to_char((rs.reserved_at AT TIME ZONE $3) - make_interval(hours => $4), 'YYYY-MM-DD') AS service_date,
              (EXTRACT(EPOCH FROM ((rs.reserved_at AT TIME ZONE $3) - (((rs.reserved_at AT TIME ZONE $3) - make_interval(hours => $4))::date)::timestamp)) / 60)::int AS start_min
         FROM reservations rs
        WHERE rs.id = $1 AND rs.user_id = $2 AND rs.status IN ('pending', 'confirmed') AND rs.reserved_at > now() FOR UPDATE`,
      [id, req.user.id, timeZone, DAY_SHIFT]
    );
    if (!rs) throw new HttpError(404, 'NOT_CANCELLABLE');
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`tables:${rs.restaurant_id}:${rs.service_date}`]);
    const all = await listTables(db, rs.restaurant_id);
    const byId = new Map(all.map(x => [Number(x.id), x]));
    const ids = [...new Set(tableIds)];
    if (ids.some(x => !byId.has(x))) throw new HttpError(400, 'TABLES_INVALID');
    const taken = takenIds(await busyOnDate(db, rs.restaurant_id, rs.service_date, rs.id), rs.start_min, rs.duration_min);
    if (ids.some(x => taken.has(x))) throw new HttpError(409, 'TABLE_TAKEN');
    const chosen = ids.map(x => byId.get(x)), seats = chosen.reduce((n, x) => n + x.seats, 0);
    if (seats < rs.guests) throw new HttpError(400, 'TABLE_CAPACITY', { vars: { seats, guests: rs.guests } });
    if (chosen.some(x => seats - x.seats >= rs.guests)) throw new HttpError(400, 'TABLES_INVALID');
    await db.query('DELETE FROM reservation_tables WHERE reservation_id = $1', [rs.id]);
    for (const x of chosen) await db.query('INSERT INTO reservation_tables (reservation_id, table_id) VALUES ($1, $2)', [rs.id, x.id]);
    // The reminder mentions the table, so it should be sent again for the new one if not sent yet (no change needed)
  });
  const { rows: [row] } = await query(`SELECT ${RESERVATION_SELECT} FROM reservations rs WHERE rs.id = $1`, [id]);
  res.json({ message: t(req.lang, 'msg.tablesChanged'), reservation: toReservation(row) });
}));

// POST /api/me/reservations/:id/cancel — before it is confirmed, or until 2.5 h before the time; the guest gets an email
router.post('/me/reservations/:id/cancel', requireAuth, validate(idParam, 'params'), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE reservations rs SET status = 'cancelled', updated_at = now()
      WHERE rs.id = $1 AND rs.user_id = $2 AND rs.reserved_at > now()
        AND (rs.status = 'pending' OR (rs.status = 'confirmed' AND rs.reserved_at > now() + make_interval(mins => $3)))
      RETURNING ${RESERVATION_SELECT}`,
    [req.valid.params.id, req.user.id, cancelCutoffMinutes]
  );
  if (!rows[0]) {
    const { rows: [rs] } = await query(
      "SELECT status FROM reservations WHERE id = $1 AND user_id = $2 AND status = 'confirmed' AND reserved_at > now()",
      [req.valid.params.id, req.user.id]);
    throw rs ? new HttpError(409, 'RES_CANCEL_LATE', { vars: { hours: cancelCutoffMinutes / 60 } }) : new HttpError(404, 'NOT_CANCELLABLE');
  }
  query('SELECT full_name, email, locale FROM users WHERE id = $1', [req.user.id])
    .then(({ rows: [u] }) => sendReservationCancelledEmail(u, rows[0], 'user'))
    .catch(err => console.error('[email] reservation cancelled', err.message));
  res.json({ message: t(req.lang, 'msg.reservationCancelled'), reservation: toReservation(rows[0]) });
}));

export default router;
