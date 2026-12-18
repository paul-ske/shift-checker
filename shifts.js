// Pure scheduling logic: no DOM. Dates are "YYYY-MM-DD" strings handled as UTC
// calendar days, so daylight-saving changes never shift a result by a day.

const DAY_MS = 86400000;

export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function fmtDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date, n) {
  return fmtDate(parseDate(date) + n * DAY_MS);
}

export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / DAY_MS);
}

/** Today's date in the device's local time zone. */
export function today(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Day of week, 0 = Monday … 6 = Sunday. */
export function weekday(date) {
  return (new Date(parseDate(date)).getUTCDay() + 6) % 7;
}

const mod = (n, m) => ((n % m) + m) % m;

/** The shift a worker has on a date, or null when off. */
export function shiftOn(worker, date) {
  const ex = worker.exceptions;
  if (ex && Object.hasOwn(ex, date)) return ex[date];
  if (!worker.anchorDate || !worker.cycle?.length) return null;
  return worker.cycle[mod(daysBetween(worker.anchorDate, date), worker.cycle.length)] ?? null;
}

/** A shift that ends on the next calendar day (end at or before start). */
export function isOvernight(shift) {
  return !!shift && shift.end <= shift.start;
}

/** Full picture for a date: today's shift plus any overnight shift finishing this morning. */
export function dayStatus(worker, date) {
  const shift = shiftOn(worker, date);
  const prev = shiftOn(worker, addDays(date, -1));
  return {
    shift,
    overnight: isOvernight(shift),
    carryover: isOvernight(prev) ? prev : null,
  };
}

/** True when no worker starts a shift on this date. */
export function bothOff(workers, date) {
  return workers.every((w) => !shiftOn(w, date));
}

export function formatHours(shift) {
  if (!shift) return '';
  return `${shift.start} – ${shift.end}${isOvernight(shift) ? ' (next day)' : ''}`;
}

// ---- Config validation and sharing ----

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function cleanShift(s) {
  if (!s || typeof s !== 'object') return null;
  if (!TIME.test(s.start) || !TIME.test(s.end)) return null;
  return { label: String(s.label ?? 'Shift').slice(0, 30), start: s.start, end: s.end };
}

/** Validate and normalise a config from storage or a share link. Throws if unusable. */
export function normalizeConfig(cfg) {
  if (!cfg || !Array.isArray(cfg.workers) || cfg.workers.length === 0) {
    throw new Error('No workers in setup');
  }
  return {
    workers: cfg.workers.slice(0, 6).map((w, i) => {
      const exceptions = {};
      for (const [d, s] of Object.entries(w.exceptions ?? {})) {
        if (DATE.test(d)) exceptions[d] = cleanShift(s);
      }
      return {
        name: String(w.name ?? `Worker ${i + 1}`).slice(0, 40),
        colour: /^#[0-9a-f]{6}$/i.test(w.colour) ? w.colour : '#3b82f6',
        anchorDate: DATE.test(w.anchorDate) ? w.anchorDate : today(),
        cycle: (Array.isArray(w.cycle) ? w.cycle : []).slice(0, 366).map(cleanShift),
        exceptions,
      };
    }),
  };
}

export function encodeConfig(cfg) {
  const bytes = new TextEncoder().encode(JSON.stringify(cfg));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeConfig(str) {
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return normalizeConfig(JSON.parse(new TextDecoder().decode(bytes)));
}

// ---- Presets ----

const day = (start = '07:00', end = '19:00') => ({ label: 'Day', start, end });
const night = (start = '19:00', end = '07:00') => ({ label: 'Night', start, end });

export const PRESETS = {
  '4on4off': { name: '4 on, 4 off (days)', cycle: () => [day(), day(), day(), day(), null, null, null, null] },
  '2d2n4o': { name: '2 days, 2 nights, 4 off', cycle: () => [day(), day(), night(), night(), null, null, null, null] },
  '3on3off': { name: '3 on, 3 off (days)', cycle: () => [day(), day(), day(), null, null, null] },
  monfri: {
    name: 'Mon–Fri 9–5 (start on a Monday)',
    cycle: () => [1, 2, 3, 4, 5].map(() => day('09:00', '17:00')).concat([null, null]),
  },
};
