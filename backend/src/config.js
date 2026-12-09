import 'dotenv/config';

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const port = Number(env.PORT || 4000);

if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must be set to a random string of at least 32 characters in production.');
}

export const config = {
  env: env.NODE_ENV || 'development',
  isProd,
  port,
  appUrl: env.APP_URL || `http://localhost:${port}`,
  corsOrigin: env.CORS_ORIGIN ? env.CORS_ORIGIN.split(',').map(s => s.trim()).filter(Boolean) : [],

  databaseUrl: env.DATABASE_URL || 'postgres://tastewise:tastewise@localhost:5432/tastewise',
  databaseSsl: env.DATABASE_SSL === 'true',

  jwtSecret: env.JWT_SECRET || 'dev-only-secret-change-me-dev-only-secret',
  jwtExpiresDays: Number(env.JWT_EXPIRES_DAYS || 7),

  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || ''
  },
  brevoApiKey: env.BREVO_API_KEY || '',

  mailFrom: env.MAIL_FROM || 'Tastewise by AFA <no-reply@tastewise.az>',

  // Email verification / password reset codes
  code: {
    length: 6,
    ttlMinutes: 10,
    maxAttempts: 5,
    resendCooldownSeconds: 120
  },

  // Online orders (paid on pickup / delivery)
  orders: {
    deliveryFee: Number(env.DELIVERY_FEE || 0),      // AZN, 0 = free delivery
    minTotal: Number(env.ORDER_MIN_TOTAL || 0),       // AZN, minimum food total for delivery
    maxActivePerUser: 5,
    notifyEmail: env.ORDER_NOTIFY_EMAIL || '',        // restaurant inbox for new orders (optional)
    cancelMinutes: 5,                                  // (legacy) kept for the API; pending orders can now be cancelled until accepted
    cancelCutoffMinutes: 150,                          // a confirmed scheduled order can be cancelled until 2.5 h before its time
    // "test" = card form works but no money is taken (until a provider such as Payriff/Epoint is connected)
    // "off"  = hide card payment on the site
    cardPayments: env.CARD_PAYMENTS === 'off' ? 'off' : 'test',
    maxSavedCards: 5
  },

  // Reservations (restaurant local time)
  reservations: {
    timeZone: 'Asia/Baku',
    firstSlot: '10:00',
    lastSlot: '22:00',
    maxDaysAhead: 60,
    maxActivePerUser: 3,
    // How long a guest keeps the table: chosen in the form, 1 h … 3.5 h in 30-minute steps
    durationMin: Number(env.RES_MIN_DURATION ?? 60),
    durationMax: Number(env.RES_MAX_DURATION ?? 210),
    durationStep: 30,
    durationDefault: 120,
    reminderLeadMinutes: 120,  // reminder email goes out 2 hours before the reservation
    cancelCutoffMinutes: 150   // a confirmed reservation can be cancelled until 2.5 h before it
  },

  // Pending reservations and orders are confirmed automatically after this many minutes (0 = off) and the guest is emailed
  autoConfirmMinutes: Number(env.AUTO_CONFIRM_MINUTES ?? 2),

  // Opening hours (restaurant time). A "day" runs from opening until closing, which may be after midnight.
  // HOURS_OVERRIDES="2026-12-08=01:00,2026-12-31=03:00" sets a different closing time for single dates.
  hours: {
    open: env.OPEN_TIME || '10:00',
    close: env.CLOSE_TIME || '23:00',
    overrides: Object.fromEntries((env.HOURS_OVERRIDES ?? '2026-12-08=01:00').split(',').map(x => x.trim().split('=')).filter(x => x.length === 2)),
    lastOrderBeforeCloseMin: 30,        // last online order / pickup time
    lastReservationBeforeCloseMin: 60,  // last reservation start (a table is held 2 h or until closing)
    dayShiftHours: 5                    // times before 05:00 still belong to the previous day
  },

  // Verified accounts with these emails are admins automatically (comma separated)
  adminEmails: (env.ADMIN_EMAILS ?? 'weareready.100@gmail.com').split(',').map(x => x.trim().toLowerCase()).filter(Boolean),

  // Secret for GET/POST /api/cron/reminders (external pinger on hosts that sleep). Empty = endpoint disabled.
  cronSecret: env.CRON_SECRET || '',
  // Built-in reminder check every minute (set REMINDERS=off to disable)
  remindersEnabled: (env.REMINDERS || 'on') !== 'off'
};

// In development without SMTP, the API also returns the code in the response so the
// flow can be tested without a mail server. Never enabled in production.
config.exposeDevCodes = !config.isProd && !config.smtp.host && !config.brevoApiKey;
