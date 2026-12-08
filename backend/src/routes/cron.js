import { Router } from 'express';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { runScheduled } from '../services/reminders.js';

const router = Router();
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// GET|POST /api/cron/reminders — reminder emails + auto-confirmation of reservations and orders  (header "x-cron-secret: ..." or ?key=...)
// Free hosts put the server to sleep, so an external pinger (e.g. cron-job.org) can call this every 5 minutes.
router.all('/cron/reminders', asyncHandler(async (req, res) => {
  if (!config.cronSecret) throw new HttpError(404, 'NOT_FOUND');
  const given = String(req.get('x-cron-secret') || req.query.key || '');
  if (!same(given, config.cronSecret)) throw new HttpError(403, 'FORBIDDEN');
  res.json(await runScheduled());
}));

export default router;
