// "Your table is in 2 hours" emails. Safe to call as often as you like: each reservation is claimed once.
import { config } from '../config.js';
import { query } from '../db.js';
import { sendReservationReminderEmail } from './email.js';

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

export function startReminderLoop() {
  if (!config.remindersEnabled) return;
  const tick = () => sendDueReminders().then(n => n && console.log(`[reminders] sent ${n}`)).catch(e => console.error('[reminders]', e.message));
  setTimeout(tick, 15_000).unref();
  setInterval(tick, 60_000).unref();
}
