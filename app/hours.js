// Opening hours. A place's hours look like this in the map file:
//
//   { "mon": [["09:00", "12:30"], ["14:00", "17:00"]], "fri": [["18:00", "02:00"]], "sun": [] }
//
// A day can have several spans. A span that ends at or before its start runs past midnight. An empty list means
// closed, and a day that is left out means nobody knows. ["00:00", "24:00"] is open all day.

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const DAY = 24 * 60;
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const isTime = (time) => typeof time === 'string' && /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(time);
const endOf = ([start, end]) => (minutes(end) <= minutes(start) ? minutes(end) + DAY : minutes(end));

export function cleanHours(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const hours = {};
  for (const day of DAYS) {
    if (!Array.isArray(input[day])) continue;
    const spans = input[day].filter((span) => Array.isArray(span) && span.length === 2 && span.every(isTime));
    if (input[day].length && !spans.length) continue; // Unreadable is not the same as closed.
    hours[day] = spans.map(([a, b]) => [a, b]).sort((a, b) => minutes(a[0]) - minutes(b[0]));
  }
  return Object.keys(hours).length ? hours : null;
}

// The date, day and minute it is now in the map's time zone.
export function clock(timezone, date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date).map((part) => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  return { today, day: dayOf(today), minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

const dayOf = (isoDate) => (new Date(`${isoDate}T00:00Z`).getUTCDay() + 6) % 7;
const addDays = (isoDate, days) => new Date(Date.parse(`${isoDate}T00:00Z`) + days * 864e5).toISOString().slice(0, 10);

const closing = (end) => (end % DAY === 0 ? 'midnight' : `${String(Math.floor((end % DAY) / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`);
const allDay = (span) => span[0] === '00:00' && span[1] === '24:00';
const alwaysOpen = (hours) => DAYS.every((day) => hours[day]?.some(allDay));

// What to say right now: { open: true, false or null when nobody knows, text }
export function openNow(hours, { timezone, holidays = [] }, date = new Date()) {
  if (alwaysOpen(hours)) return { open: true, text: 'Always open' };
  const { today, day, minute } = clock(timezone, date);
  const spansOn = (offset) => hours[DAYS[(day + offset + 7) % 7]];

  // Last night's opening can still be running.
  const late = holidays.includes(addDays(today, -1)) ? null : spansOn(-1)?.find((span) => endOf(span) - DAY > minute);
  if (late) return { open: true, text: `Open now, closes at ${closing(endOf(late))}` };
  if (holidays.includes(today)) return { open: null, text: 'Public holiday, so hours may differ' };
  if (!spansOn(0)) return { open: null, text: 'Hours not known today' };

  const current = spansOn(0).find((span) => minutes(span[0]) <= minute && minute < endOf(span));
  if (current) return { open: true, text: allDay(current) ? 'Open all day' : `Open now, closes at ${closing(endOf(current))}` };

  const later = spansOn(0).find((span) => minutes(span[0]) > minute);
  if (later) return { open: false, text: `Closed now, opens at ${later[0]}` };
  for (let offset = 1; offset <= 7; offset++) {
    if (!spansOn(offset) || holidays.includes(addDays(today, offset))) break; // Nobody knows.
    const [next] = spansOn(offset);
    if (next) return { open: false, text: `Closed now, opens ${offset === 1 ? 'tomorrow' : DAY_NAMES[(day + offset) % 7]} at ${next[0]}` };
  }
  return { open: false, text: 'Closed now' };
}

// The coming seven days, to choose one to go on.
export function comingDays(timezone, date = new Date()) {
  const { today, day } = clock(timezone, date);
  return DAYS.map((_, offset) => ({
    date: addDays(today, offset),
    key: DAYS[(day + offset) % 7],
    label: ['Today', 'Tomorrow'][offset] ?? DAY_NAMES[(day + offset) % 7],
  }));
}

export function isOpenOn(hours, day) {
  return Boolean(hours?.[day]?.length);
}

// Days in a row with the same hours go together: [['Mon to Fri', '09:00 to 17:00'], ['Sat', 'Closed']]
export function hoursLines(hours) {
  if (alwaysOpen(hours)) return [['Every day', 'Always open']];
  const groups = [];
  DAYS.forEach((day, i) => {
    const spans = hours[day];
    const text = !spans ? 'Not known' : !spans.length ? 'Closed' : spans.map((span) => (allDay(span) ? 'Open all day' : span.join(' to '))).join(', ');
    const last = groups.at(-1);
    if (last?.text === text) last.to = i;
    else groups.push({ from: i, to: i, text });
  });
  const short = (i) => DAY_NAMES[i].slice(0, 3);
  return groups.map(({ from, to, text }) => [to - from === 6 ? 'Every day' : from === to ? short(from) : `${short(from)} to ${short(to)}`, text]);
}

// Reads hours as people type them in a spreadsheet: "09:00-17:00", "9:00-12:30, 14:00-17:00", "closed" or "24 hours".
// Returns a list of spans, or undefined when it can't be read.
export function parseDay(text) {
  const clean = String(text ?? '').trim().toLowerCase();
  if (!clean) return undefined;
  if (clean === 'closed') return [];
  if (/^(24 ?h(ou)?rs?|always|all day)$/.test(clean)) return [['00:00', '24:00']];
  const spans = clean.split(/[,;&]/).map((part) => {
    const match = /^(\d{1,2})[:.h](\d{2})\s*(?:-|–|to)\s*(\d{1,2})[:.h](\d{2})$/.exec(part.trim());
    return match && [`${match[1].padStart(2, '0')}:${match[2]}`, `${match[3].padStart(2, '0')}:${match[4]}`];
  });
  return spans.every((span) => span?.every(isTime)) ? spans : undefined;
}

export const dayText = (spans) => (!spans ? '' : !spans.length ? 'closed' : spans.map((span) => (allDay(span) ? '24 hours' : span.join('-'))).join(', '));
