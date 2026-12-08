// "Your table is in 2 hours" emails. Safe to call as often as you like: each reservation is claimed once.
import { config } from '../config.js';
import { query } from '../db.js';
import { sendReservationReminderEmail, sendReservationStatusEmail, sendOrderStatusEmail } from './email.js';
import { toOrder, getOrder } from '../routes/orders.js';

/** Sends every due reminder; returns how many were sent. */
export async function sendDueReminders() {
  const lead = config.reservations.reminderLeadMinutes;
  // Only confirmed bookings that were made well in advance (a booking made 30 min ahead needs no reminder)
  const { rows } = await query(
    `UPDATE reservations rs SET reminder_sent_at = now()
      WHERE rs.status = 'confirmed' AND rs.reminder_sent_at IS NULL
        AND rs.reserved_at > now() AND rs.reserved_at <= now() + make_interval(mins => $1)
        AND rs.created_at <= rs.reserved_at - make_interval(mins => $1)
      RETURNING rs.id, rs.user_id, rs.reserved_at, rs.guests`,
    [lead]
  );
  let sent = 0;
  for (const r of rows) {
    try {
      const { rows: [u] } = await query('SELECT full_name, email, locale FROM users WHERE id = $1', [r.user_id]);
      const { rows: tables } = await query(
        `SELECT tb.code, tb.seats FROM reservation_tables rt JOIN restaurant_tables tb ON tb.id = rt.table_id
          WHERE rt.reservation_id = $1 ORDER BY tb.code`, [r.id]);
      await sendReservationReminderEmail(u, { ...r, tables });
      sent++;
    } catch (err) {
      console.error('[reminders] failed for reservation', r.id, err.message);
      await query('UPDATE reservations SET reminder_sent_at = NULL WHERE id = $1', [r.id]).catch(() => {});
    }
  }
  return sent;
}

/**
 * Pending reservations and orders that nobody answered within `autoConfirmMinutes` are confirmed by the system
 * and the guest gets the usual "confirmed" email. Returns how many of each were confirmed.
 */
export async function autoConfirmPending() {
  const mins = config.autoConfirmMinutes;
  const done = { reservations: 0, orders: 0 };
  if (!mins) return done;

  const { rows: reservations } = await query(
    `UPDATE reservations rs SET status = 'confirmed', updated_at = now()
      WHERE rs.status = 'pending' AND rs.reserved_at > now() AND rs.created_at <= now() - make_interval(mins => $1)
      RETURNING rs.id, rs.user_id, rs.reserved_at, rs.guests, rs.status, rs.admin_note`,
    [mins]
  );
  for (const r of reservations) {
    try {
      const [{ rows: [u] }, { rows: tables }] = await Promise.all([
        query('SELECT full_name, email, locale FROM users WHERE id = $1', [r.user_id]),
        query(`SELECT tb.code, tb.seats FROM reservation_tables rt JOIN restaurant_tables tb ON tb.id = rt.table_id
                WHERE rt.reservation_id = $1 ORDER BY tb.code`, [r.id])
      ]);
      await sendReservationStatusEmail(u, { ...r, tables });
      done.reservations++;
    } catch (err) { console.error('[auto-confirm] reservation email failed', r.id, err.message); }
  }

  const { rows: orders } = await query(
    `UPDATE orders o SET status = 'confirmed', updated_at = now()
      WHERE o.status = 'pending' AND o.created_at <= now() - make_interval(mins => $1)
      RETURNING o.id, o.user_id, o.locale`,
    [mins]
  );
  for (const o of orders) {
    try {
      const { rows: [u] } = await query('SELECT full_name, email FROM users WHERE id = $1', [o.user_id]);
      await sendOrderStatusEmail({ ...u, locale: o.locale }, toOrder(await getOrder(o.id)));
      done.orders++;
    } catch (err) { console.error('[auto-confirm] order email failed', o.id, err.message); }
  }
  return done;
}

/** Everything the scheduler does: reminders + auto-confirmation. */
export async function runScheduled() {
  const [reminders, confirmed] = await Promise.all([sendDueReminders(), autoConfirmPending()]);
  return { reminders, ...confirmed };
}

export function startReminderLoop() {
  if (!config.remindersEnabled) return;
  const tick = () => runScheduled()
    .then(r => (r.reminders || r.reservations || r.orders) && console.log('[scheduler]', JSON.stringify(r)))
    .catch(e => console.error('[scheduler]', e.message));
  setTimeout(tick, 15_000).unref();
  setInterval(tick, 60_000).unref();
}
