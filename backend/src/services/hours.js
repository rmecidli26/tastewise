// Opening hours per calendar date. Minutes are counted from midnight of the day the restaurant opened,
// so a closing time of 01:00 is 1500.
import { config } from '../config.js';

const { open, close, overrides, lastOrderBeforeCloseMin, lastReservationBeforeCloseMin, dayShiftHours } = config.hours;
export const DAY_SHIFT = dayShiftHours;
export const toMin = hm => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
export const fmt = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** { open, close, lastOrder, lastReservation } in minutes, plus "HH:MM" labels. */
export function hoursFor(dateISO) {
  const o = toMin(open);
  let c = toMin(overrides[dateISO] || close);
  if (c <= o) c += 1440;
  const lastOrder = c - lastOrderBeforeCloseMin, lastReservation = c - lastReservationBeforeCloseMin;
  return { open: o, close: c, lastOrder, lastReservation, openLabel: fmt(o), closeLabel: fmt(c), lastOrderLabel: fmt(lastOrder), lastReservationLabel: fmt(lastReservation) };
}

/** "00:30" typed for a day that opens at 10:00 means 00:30 after midnight, i.e. 1470. */
export const dayMinutes = hm => { const m = toMin(hm); return m < DAY_SHIFT * 60 ? m + 1440 : m; };
