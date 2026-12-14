/**
 * iCalendar (.ics) import and export, entirely in the browser. Pure; no React.
 *
 * Import: VEVENTs with a start and end time become work shifts. Roster systems
 * (Titania, MaraPlan, Quinyx, Workinfo) export one event per shift, with UTC
 * times (…Z), a TZID, or floating local times; all three are handled. All-day
 * events (VALUE=DATE) and events longer than 24 h are skipped.
 *
 * Export: shifts as VEVENTs in UTC, optionally widened by a commute buffer and
 * without any pay data (for shift daycare / family calendars).
 */
import { TZDate } from '@date-fns/tz';
import type { CalendarEntry } from '../../engine/types';
import { shiftIsoRange } from './time';

const HELSINKI = 'Europe/Helsinki';

/** Windows time zone names some exporters use, mapped to IANA. */
const WINDOWS_TZ: Record<string, string> = {
  'FLE Standard Time': 'Europe/Helsinki',
  'FLE Daylight Time': 'Europe/Helsinki',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest',
  'GMT Standard Time': 'Europe/London',
  UTC: 'UTC',
};

export interface IcsShift {
  uid?: string;
  summary?: string;
  /** Local date (Helsinki) the shift starts on. */
  date: string;
  /** 'HH:mm' local start and end. */
  start: string;
  end: string;
  startIso: string;
  endIso: string;
}

export interface IcsParseResult {
  shifts: IcsShift[];
  /** Events that were not shifts (all-day, missing times, too long). */
  skipped: number;
}

/** Unfold RFC 5545 folded lines (a line starting with space/tab continues the previous one). */
function unfold(text: string): string[] {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

function parseLine(line: string): Prop | null {
  const colon = line.indexOf(':');
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [name, ...rawParams] = head.split(';');
  const params: Record<string, string> = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value: value.trim() };
}

function unescapeText(v: string): string {
  return v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Instant (ms) of a DATE-TIME property, or null for DATE values / bad input. */
export function icsInstant(prop: Prop): number | null {
  if (prop.params.VALUE === 'DATE') return null;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(prop.value);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number);
  if (m[7]) return Date.UTC(y, mo - 1, d, h, mi, s);
  const tzid = prop.params.TZID;
  const tz = tzid ? (WINDOWS_TZ[tzid] ?? tzid) : HELSINKI;
  try {
    const t = new TZDate(y, mo - 1, d, h, mi, s, tz).getTime();
    if (Number.isFinite(t)) return t;
  } catch {
    // Unknown zone: fall through to Helsinki.
  }
  return new TZDate(y, mo - 1, d, h, mi, s, HELSINKI).getTime();
}

function helsinkiParts(ms: number): { date: string; hhmm: string } {
  const d = new TZDate(ms, HELSINKI);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, hhmm: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

export function parseIcs(text: string): IcsParseResult {
  const shifts: IcsShift[] = [];
  let skipped = 0;
  let cur: Prop[] | null = null;
  for (const raw of unfold(text)) {
    const line = raw.trimEnd();
    if (line === 'BEGIN:VEVENT') {
      cur = [];
      continue;
    }
    if (line === 'END:VEVENT') {
      if (cur) {
        const get = (n: string) => cur!.find((p) => p.name === n);
        const ds = get('DTSTART');
        const de = get('DTEND');
        const start = ds ? icsInstant(ds) : null;
        let end = de ? icsInstant(de) : null;
        const dur = get('DURATION');
        if (start !== null && end === null && dur) {
          const dm = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(dur.value);
          if (dm) end = start + (Number(dm[1] ?? 0) * 60 + Number(dm[2] ?? 0)) * 60_000;
        }
        if (start === null || end === null || end <= start || end - start > 24 * 3600_000) skipped += 1;
        else {
          const s = helsinkiParts(start);
          const e = helsinkiParts(end);
          const summary = get('SUMMARY');
          const uid = get('UID');
          // Rebuild through shiftIsoRange so the stored ISO strings match the app's own format.
          const range = shiftIsoRange(s.date, s.hhmm, e.hhmm);
          shifts.push({
            ...(uid ? { uid: uid.value } : {}),
            ...(summary ? { summary: unescapeText(summary.value) } : {}),
            date: s.date,
            start: s.hhmm,
            end: e.hhmm,
            startIso: range.startIso,
            endIso: range.endIso,
          });
        }
      }
      cur = null;
      continue;
    }
    if (cur) {
      const p = parseLine(line);
      if (p) cur.push(p);
    }
  }
  shifts.sort((a, b) => a.startIso.localeCompare(b.startIso));
  return { shifts, skipped };
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

function utcStamp(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function escapeText(v: string): string {
  return v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** Fold a content line to 75 octets (approximated by characters). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 75) {
    out.push(rest.slice(0, 75));
    rest = ` ${rest.slice(75)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}

export interface IcsExportOptions {
  /** Minutes added before the start and after the end (commute). Default 0. */
  bufferMinutes?: number;
  /** Event title, e.g. 'Työvuoro'. */
  title: string;
  /** Optional description line (no pay data). */
  description?: string;
  /** Timestamp for DTSTAMP (ms). Default now. */
  now?: number;
}

/** Shifts as an .ics calendar. Only times are exported: no pay, TES or notes. */
export function exportShiftsIcs(entries: CalendarEntry[], opts: IcsExportOptions): string {
  const buffer = Math.max(0, Math.round(opts.bufferMinutes ?? 0)) * 60_000;
  const stamp = utcStamp(opts.now ?? Date.now());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kilahti//Shift schedule//FI', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  const shifts = entries
    .filter((e) => e.type === 'WORK_SHIFT' && e.startIso && e.endIso)
    .sort((a, b) => a.startIso!.localeCompare(b.startIso!));
  for (const e of shifts) {
    const start = Date.parse(e.startIso!) - buffer;
    const end = Date.parse(e.endIso!) + buffer;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@kilahti`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${utcStamp(start)}`,
      `DTEND:${utcStamp(end)}`,
      fold(`SUMMARY:${escapeText(opts.title)}`),
      ...(opts.description ? [fold(`DESCRIPTION:${escapeText(opts.description)}`)] : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
