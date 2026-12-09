// Right after a reservation/order is created, run the auto-confirmation once the waiting time is over.
// The server is awake at that moment (it just served the request), so this works even on hosts that sleep
// when idle; the 60 s loop and the cron endpoint stay as a safety net.
import { config } from '../config.js';

export function scheduleAutoConfirm() {
  const mins = config.autoConfirmMinutes;
  if (!mins || !config.remindersEnabled) return;
  setTimeout(async () => {
    try {
      const { autoConfirmPending } = await import('./reminders.js');   // lazy: reminders.js imports the order routes
      const r = await autoConfirmPending();
      if (r.reservations || r.orders) console.log('[auto-confirm]', JSON.stringify(r));
    } catch (e) { console.error('[auto-confirm]', e.message); }
  }, (mins * 60 + 3) * 1000);
}
