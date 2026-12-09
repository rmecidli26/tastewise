import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { issueCode, consumeCode } from '../services/codes.js';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate } from '../middleware/validate.js';
import { requireAdmin } from '../middleware/auth.js';
import { t } from '../i18n.js';
import { config } from '../config.js';
import { sendReservationStatusEmail, sendOrderStatusEmail, sendReservationDeleteCodeEmail, sendReservationCancelledEmail } from '../services/email.js';
import { RESERVATION_SELECT, toReservation } from './reservations.js';
import { ORDER_SELECT, toOrder, getOrder } from './orders.js';

const router = Router();
router.use('/admin', requireAdmin);

const listQuery = z.object({
  status: z.enum(['pending', 'confirmed', 'declined', 'cancelled', 'completed', 'all']).default('pending'),
  upcoming: z.enum(['true', 'false']).default('true')
});
const idParam = z.object({ id: z.coerce.number().int().positive() });
const updateSchema = z.object({
  status: z.enum(['confirmed', 'declined']),
  adminNote: z.string().trim().max(300).default('')
});

// GET /api/admin/reservations?status=pending&upcoming=true
router.get('/admin/reservations', validate(listQuery, 'query'), asyncHandler(async (req, res) => {
  const { status, upcoming } = req.valid.query;
  const { rows } = await query(
    `SELECT ${RESERVATION_SELECT}, u.full_name AS user_name, u.email AS user_email
       FROM reservations rs JOIN users u ON u.id = rs.user_id
      WHERE ($1 = 'all' OR rs.status = $1)
        AND ($2 = 'false' OR rs.reserved_at + make_interval(mins => rs.duration_min::int) > now() - interval '1 hour')
      ORDER BY rs.reserved_at ASC
      LIMIT 200`,
    [status, upcoming]
  );
  res.json({ reservations: rows.map(toReservation) });
}));

// PATCH /api/admin/reservations/:id  { status: "confirmed" | "declined", adminNote? }
router.patch('/admin/reservations/:id', validate(idParam, 'params'), validate(updateSchema), asyncHandler(async (req, res) => {
  const { status, adminNote } = req.valid.body;
  const { rows } = await query(
    `UPDATE reservations rs SET status = $2, admin_note = $3, updated_at = now()
      WHERE rs.id = $1 AND rs.status IN ('pending', 'confirmed', 'declined')
      RETURNING ${RESERVATION_SELECT}, rs.user_id`,
    [req.valid.params.id, status, adminNote]
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', { key: 'err.RES_NOT_FOUND' });

  // Let the guest know (a failed email must not undo the status change)
  const { rows: [user] } = await query('SELECT full_name, email, locale FROM users WHERE id = $1', [row.user_id]);
  sendReservationStatusEmail(user, row).catch(err => console.error('[email] reservation status', err));

  res.json({ reservation: toReservation(row) });
}));

// POST /api/admin/reservations/:id/release — the guests left early: the table is free again right now.
// The booking is closed as "completed" and its length is cut to the time they actually sat.
router.post('/admin/reservations/:id/release', validate(idParam, 'params'), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE reservations rs
        SET status = 'completed',
            duration_min = LEAST(rs.duration_min, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (now() - rs.reserved_at)) / 60)))::smallint,
            updated_at = now()
      WHERE rs.id = $1 AND rs.status IN ('pending', 'confirmed') AND rs.reserved_at <= now()
        AND rs.reserved_at + make_interval(mins => rs.duration_min::int) > now()
      RETURNING ${RESERVATION_SELECT}`,
    [req.valid.params.id]
  );
  if (!rows[0]) throw new HttpError(409, 'RES_NOT_RELEASABLE');
  res.json({ message: t(req.lang, 'msg.resReleased'), reservation: toReservation(rows[0]) });
}));

// Deleting a guest's reservation needs the guest's consent: a code goes to THEIR email, the admin types it in.
const deleteCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'v.code') });
const resPurpose = id => `delete_res_${id}`;
const ownerOf = async id => (await query(
  `SELECT rs.id, rs.reserved_at, rs.guests, rs.user_id, u.full_name, u.email, u.locale
     FROM reservations rs JOIN users u ON u.id = rs.user_id WHERE rs.id = $1`, [id])).rows[0];

// POST /api/admin/reservations/:id/delete-code
router.post('/admin/reservations/:id/delete-code', validate(idParam, 'params'), asyncHandler(async (req, res) => {
  const rs = await ownerOf(req.valid.params.id);
  if (!rs) throw new HttpError(404, 'NOT_FOUND', { key: 'err.RES_NOT_FOUND' });
  if (rs.user_id === req.user.id) return res.json({ needsCode: false }); // your own reservation: no code needed
  const code = await issueCode({ query }, rs.user_id, resPurpose(rs.id));
  await sendReservationDeleteCodeEmail({ full_name: rs.full_name, email: rs.email, locale: rs.locale }, rs, code)
    .catch(err => { console.error('[email] delete code', err); throw new HttpError(502, 'EMAIL_SEND_FAILED'); });
  res.json({ needsCode: true, message: t(req.lang, 'msg.resDeleteCodeSent'), email: rs.email.replace(/^(.).*(@.*)$/, '$1***$2'), ...(config.exposeDevCodes && { devCode: code }) });
}));

// POST /api/admin/reservations/:id/delete  { code }
router.post('/admin/reservations/:id/delete', validate(idParam, 'params'), asyncHandler(async (req, res) => {
  const rs = await ownerOf(req.valid.params.id);
  if (!rs) throw new HttpError(404, 'NOT_FOUND', { key: 'err.RES_NOT_FOUND' });
  if (rs.user_id !== req.user.id) {
    const parsed = deleteCodeSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'CODE_NOT_FOUND');
    await consumeCode({ query }, rs.user_id, resPurpose(rs.id), parsed.data.code);
  }
  await query('DELETE FROM reservations WHERE id = $1', [rs.id]);
  sendReservationCancelledEmail({ full_name: rs.full_name, email: rs.email, locale: rs.locale }, rs, 'admin')
    .catch(err => console.error('[email] reservation deleted', err.message));
  res.json({ message: t(req.lang, 'msg.resDeleted') });
}));

/* ---------- Orders ---------- */
const orderListQuery = z.object({
  status: z.enum(['active', 'pending', 'confirmed', 'ready', 'completed', 'declined', 'cancelled', 'all']).default('active')
});
const orderUpdateSchema = z.object({
  status: z.enum(['confirmed', 'ready', 'completed', 'declined']),
  adminNote: z.string().trim().max(300).default('')
});
// Allowed moves: pending → confirmed/declined, confirmed → ready/declined, ready → completed
const NEXT = { pending: ['confirmed', 'declined'], confirmed: ['ready', 'declined', 'completed'], ready: ['completed'] };

// GET /api/admin/orders?status=active
router.get('/admin/orders', validate(orderListQuery, 'query'), asyncHandler(async (req, res) => {
  const { status } = req.valid.query;
  const { rows } = await query(
    `SELECT ${ORDER_SELECT}, u.full_name AS user_name, u.email AS user_email
       FROM orders o JOIN users u ON u.id = o.user_id
      WHERE ($1 = 'all' OR ($1 = 'active' AND o.status IN ('pending', 'confirmed', 'ready')) OR o.status = $1)
      ORDER BY (o.status = 'pending') DESC, o.created_at DESC
      LIMIT 200`,
    [status]
  );
  res.json({ orders: rows.map(toOrder) });
}));

// PATCH /api/admin/orders/:id  { status, adminNote? }
router.patch('/admin/orders/:id', validate(idParam, 'params'), validate(orderUpdateSchema), asyncHandler(async (req, res) => {
  const { status, adminNote } = req.valid.body;
  const id = req.valid.params.id;
  const allowedFrom = Object.keys(NEXT).filter(s => NEXT[s].includes(status));
  const { rows } = await query(
    `UPDATE orders SET status = $2, admin_note = CASE WHEN $3 = '' THEN admin_note ELSE $3 END, updated_at = now()
      WHERE id = $1 AND status = ANY($4::text[])
      RETURNING id, user_id, locale`,
    [id, status, adminNote, allowedFrom]
  );
  if (!rows[0]) throw new HttpError(409, 'ORDER_STATUS_CHANGE');
  const order = toOrder(await getOrder(id));

  // Tell the customer (a failed email must not undo the change)
  if (status !== 'completed') {
    const { rows: [user] } = await query('SELECT full_name, email FROM users WHERE id = $1', [rows[0].user_id]);
    sendOrderStatusEmail({ ...user, locale: rows[0].locale }, order).catch(err => console.error('[email] order status', err));
  }
  res.json({ order });
}));

/* ---------- Users ---------- */
const userListQuery = z.object({
  q: z.string().trim().max(80).default(''),
  role: z.enum(['all', 'user', 'admin']).default('all'),
  state: z.enum(['all', 'active', 'blocked', 'unverified']).default('all'),
  page: z.coerce.number().int().min(1).default(1)
});
const userUpdateSchema = z.object({
  role: z.enum(['user', 'admin']).optional(),
  blocked: z.boolean().optional()
}).refine(b => b.role !== undefined || b.blocked !== undefined, { message: 'v.invalid' });

const PAGE_SIZE = 20;
const USER_COLS = `u.id, u.full_name, u.email, u.role, u.phone, u.city, u.created_at, u.last_login_at,
  u.email_verified_at, u.is_blocked`;
const USER_COUNTS = `
  (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orders_count,
  (SELECT COALESCE(SUM(o.total), 0) FROM orders o WHERE o.user_id = u.id AND o.status = 'completed') AS spent,
  (SELECT COUNT(*) FROM reservations r WHERE r.user_id = u.id) AS reservations_count,
  (SELECT COUNT(*) FROM reviews rv WHERE rv.user_id = u.id) AS reviews_count,
  (SELECT COUNT(*) FROM favorites f WHERE f.user_id = u.id) AS favorites_count`;

const toAdminUser = r => ({
  id: r.id,
  name: r.full_name,
  email: r.email,
  role: r.role,
  phone: r.phone || '',
  city: r.city || '',
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
  emailVerified: Boolean(r.email_verified_at),
  blocked: r.is_blocked,
  counts: {
    orders: Number(r.orders_count),
    spent: Number(r.spent),
    reservations: Number(r.reservations_count),
    reviews: Number(r.reviews_count),
    favorites: Number(r.favorites_count)
  }
});

// GET /api/admin/users?q=&role=&state=&page=
router.get('/admin/users', validate(userListQuery, 'query'), asyncHandler(async (req, res) => {
  const { q, role, state, page } = req.valid.query;
  const like = `%${q.toLowerCase().replace(/[\\%_]/g, c => `\\${c}`)}%`;
  const where = `($1 = '' OR lower(u.full_name) LIKE $2 OR u.email LIKE $2 OR COALESCE(u.phone, '') LIKE $2)
    AND ($3 = 'all' OR u.role = $3)
    AND ($4 = 'all'
         OR ($4 = 'active' AND NOT u.is_blocked)
         OR ($4 = 'blocked' AND u.is_blocked)
         OR ($4 = 'unverified' AND u.email_verified_at IS NULL))`;
  const params = [q, like, role, state];
  const [{ rows }, { rows: [tot] }, { rows: [sum] }] = await Promise.all([
    query(`SELECT ${USER_COLS}, ${USER_COUNTS} FROM users u WHERE ${where}
            ORDER BY u.created_at DESC, u.id DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, params),
    query(`SELECT COUNT(*) AS n FROM users u WHERE ${where}`, params),
    query(`SELECT COUNT(*) AS total,
                  COUNT(*) FILTER (WHERE role = 'admin') AS admins,
                  COUNT(*) FILTER (WHERE is_blocked) AS blocked,
                  COUNT(*) FILTER (WHERE email_verified_at IS NULL) AS unverified
             FROM users`)
  ]);
  res.json({
    users: rows.map(toAdminUser),
    total: Number(tot.n),
    page,
    pages: Math.max(1, Math.ceil(Number(tot.n) / PAGE_SIZE)),
    summary: { total: Number(sum.total), admins: Number(sum.admins), blocked: Number(sum.blocked), unverified: Number(sum.unverified) }
  });
}));

// GET /api/admin/users/:id — one user with recent orders and reservations
router.get('/admin/users/:id', validate(idParam, 'params'), asyncHandler(async (req, res) => {
  const id = req.valid.params.id;
  const { rows: [row] } = await query(`SELECT ${USER_COLS}, ${USER_COUNTS} FROM users u WHERE u.id = $1`, [id]);
  if (!row) throw new HttpError(404, 'USER_NOT_FOUND');
  const [{ rows: orders }, { rows: reservations }] = await Promise.all([
    query(`SELECT id, status, total, fulfillment, created_at FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 5`, [id]),
    query(`SELECT id, status, guests, reserved_at FROM reservations WHERE user_id = $1 ORDER BY reserved_at DESC LIMIT 5`, [id])
  ]);
  res.json({
    user: toAdminUser(row),
    orders: orders.map(o => ({ id: o.id, status: o.status, total: Number(o.total), fulfillment: o.fulfillment, createdAt: o.created_at })),
    reservations: reservations.map(r => ({ id: r.id, status: r.status, guests: r.guests, reservedAt: r.reserved_at }))
  });
}));

// PATCH /api/admin/users/:id  { role?: "user"|"admin", blocked?: boolean }
router.patch('/admin/users/:id', validate(idParam, 'params'), validate(userUpdateSchema), asyncHandler(async (req, res) => {
  const id = req.valid.params.id;
  if (id === Number(req.user.id)) throw new HttpError(400, 'CANNOT_SELF');
  const { role, blocked } = req.valid.body;
  const { rowCount } = await query(
    `UPDATE users SET
        role = COALESCE($2, role),
        is_blocked = COALESCE($3, is_blocked),
        blocked_at = CASE WHEN $3 IS TRUE THEN now() WHEN $3 IS FALSE THEN NULL ELSE blocked_at END,
        updated_at = now()
      WHERE id = $1`,
    [id, role ?? null, blocked ?? null]
  );
  if (!rowCount) throw new HttpError(404, 'USER_NOT_FOUND');
  const { rows: [row] } = await query(`SELECT ${USER_COLS}, ${USER_COUNTS} FROM users u WHERE u.id = $1`, [id]);
  res.json({ user: toAdminUser(row) });
}));

// DELETE /api/admin/users/:id — removes the account and its orders, reservations, reviews, favorites
router.delete('/admin/users/:id', validate(idParam, 'params'), asyncHandler(async (req, res) => {
  const id = req.valid.params.id;
  if (id === Number(req.user.id)) throw new HttpError(400, 'CANNOT_SELF');
  const { rows: [u] } = await query('SELECT role FROM users WHERE id = $1', [id]);
  if (!u) throw new HttpError(404, 'USER_NOT_FOUND');
  if (u.role === 'admin') throw new HttpError(409, 'ADMIN_DELETE');
  await query('DELETE FROM users WHERE id = $1', [id]);
  res.json({ ok: true });
}));

export default router;
