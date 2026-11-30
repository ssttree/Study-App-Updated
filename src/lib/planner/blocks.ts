// Hand-made calendar events and the reusable blocks you drag in for sessions
// you plan again and again. Kept free of the screen so it can be tested.

import type { Availability, BlockTemplate, PlanItem, RepeatRule, SessionType, StudyPick } from '../types';
import { addDays, weekday } from './dates';

export const SESSION_TYPES: { value: SessionType; label: string; help: string }[] = [
  { value: 'apply', label: 'Apply', help: 'Learning or figuring out a skill and how to use it in different situations' },
  { value: 'practice', label: 'Practice', help: 'Going over a skill you already know, for repetition' },
];

/** A session type kept only when it is one of the two. */
export function cleanSession(s: unknown): SessionType | undefined {
  return s === 'apply' || s === 'practice' ? s : undefined;
}

/** A pick with empty lists and repeats taken out, or undefined when nothing is left. */
export function cleanPick(p: StudyPick | undefined): StudyPick | undefined {
  const skillIds = [...new Set(p?.skillIds ?? [])].filter(Boolean);
  const deckIds = [...new Set(p?.deckIds ?? [])].filter(Boolean);
  if (!skillIds.length && !deckIds.length) return undefined;
  const out: StudyPick = {};
  if (skillIds.length) out.skillIds = skillIds;
  if (deckIds.length) out.deckIds = deckIds;
  return out;
}

/** Minutes kept to something sensible: 5 minutes to 12 hours, in whole minutes. */
export function cleanMinutes(m: number, fallback = 30): number {
  const n = Math.round(Number(m));
  return Number.isFinite(n) && n > 0 ? Math.min(12 * 60, Math.max(5, n)) : fallback;
}

export type EventFields = Pick<PlanItem, 'start' | 'minutes' | 'title' | 'study' | 'blockId' | 'session' | 'notes'> & {
  /** The subject it's for. */
  subject?: string;
};

/** The plan item for an event you add by hand (or drag in from a block). */
export function eventItem(f: EventFields): Omit<PlanItem, 'id' | 'windowId' | 'pinned' | 'status'> {
  const out: Omit<PlanItem, 'id' | 'windowId' | 'pinned' | 'status'> = {
    kind: 'event',
    start: f.start,
    minutes: cleanMinutes(f.minutes),
    title: f.title?.trim() || 'Event',
  };
  const study = cleanPick(f.study);
  if (study) out.study = study;
  if (f.blockId) out.blockId = f.blockId;
  const session = cleanSession(f.session);
  if (session) out.session = session;
  if (f.subject?.trim()) out.subjects = [f.subject.trim()];
  if (f.notes?.trim()) out.notes = f.notes.trim();
  return out;
}

/** What dragging a block onto `start` (HH:MM) makes. Later edits to the block leave it alone. */
export function blockItem(b: BlockTemplate, start: string): Omit<PlanItem, 'id' | 'windowId' | 'pinned' | 'status'> {
  return eventItem({ start, minutes: b.minutes, title: b.name, study: b.study, blockId: b.id, session: b.session, subject: b.subject, notes: b.notes });
}

export function blocksOf(a: Availability): BlockTemplate[] {
  return a.blocks ?? [];
}

/** Adds a block, or replaces the one with the same id. */
export function withBlock(a: Availability, b: BlockTemplate): Availability {
  const clean: BlockTemplate = { id: b.id, name: b.name.trim() || 'Study block', minutes: cleanMinutes(b.minutes) };
  const study = cleanPick(b.study);
  if (study) clean.study = study;
  const session = cleanSession(b.session);
  if (session) clean.session = session;
  if (b.subject?.trim()) clean.subject = b.subject.trim();
  if (b.notes?.trim()) clean.notes = b.notes.trim();
  const list = blocksOf(a);
  const blocks = list.some((x) => x.id === b.id) ? list.map((x) => (x.id === b.id ? clean : x)) : [...list, clean];
  return { ...a, blocks };
}

export function withoutBlock(a: Availability, id: string): Availability {
  return { ...a, blocks: blocksOf(a).filter((x) => x.id !== id) };
}

/** Changes made in an item's window: anything left out stays as it is. */
export interface ItemChanges {
  title?: string;
  minutes?: number;
  start?: string;
  study?: StudyPick | undefined;
  /** Apply or Practice. Given as undefined clears it. */
  session?: SessionType | undefined;
  /** Events only: the subject it's for. Given as undefined or empty clears it. */
  subject?: string | undefined;
  /** The description. Empty clears it. */
  notes?: string;
  /** Opened from the window, so a rebuild leaves it alone. */
  started?: boolean;
  /** The repeat it belongs to. Given as undefined unlinks it. */
  repeatId?: string | undefined;
}

export function changedItem(item: PlanItem, c: ItemChanges): PlanItem {
  const out: PlanItem = { ...item, pinned: true };
  if (c.title !== undefined && item.kind === 'event') out.title = c.title.trim() || 'Event';
  if (c.minutes !== undefined) out.minutes = cleanMinutes(c.minutes, item.minutes);
  if (c.start) out.start = c.start;
  if (c.started) out.started = true;
  if ('study' in c) {
    const study = cleanPick(c.study);
    if (study) out.study = study;
    else delete out.study;
  }
  if ('subject' in c && item.kind === 'event') {
    if (c.subject?.trim()) out.subjects = [c.subject.trim()];
    else delete out.subjects;
  }
  if (c.notes !== undefined) {
    if (c.notes.trim()) out.notes = c.notes.trim();
    else delete out.notes;
  }
  if ('repeatId' in c) {
    if (c.repeatId) out.repeatId = c.repeatId;
    else delete out.repeatId;
  }
  if ('session' in c) {
    const session = cleanSession(c.session);
    if (session) out.session = session;
    else delete out.session;
  }
  return out;
}

// Repeats: an item that comes back on set days at the same time. Each day's
// copy only exists in the plan once you touch it (tick, change or start it);
// until then it's made fresh from the rule, so changing the rule changes them all.

export const CALENDAR_WINDOW_ID = 'cal';

export function repeatsOf(a: Availability): RepeatRule[] {
  return a.repeats ?? [];
}

/** True when the rule puts an item on this date. */
export function repeatsOn(r: RepeatRule, date: string): boolean {
  return date >= r.from && (!r.until || date <= r.until) && r.days.includes(weekday(date)) && !(r.except ?? []).includes(date);
}

/** Items the repeats add to a day, leaving out ones already in the day's plan. */
export function repeatItems(rules: RepeatRule[], date: string, saved: PlanItem[]): PlanItem[] {
  const have = new Set(saved.map((it) => it.repeatId).filter(Boolean));
  return rules
    .filter((r) => !have.has(r.id) && repeatsOn(r, date))
    .map((r) => ({ ...structuredClone(r.item), id: `rep:${r.id}:${date}`, windowId: CALENDAR_WINDOW_ID, start: r.start, pinned: true, status: 'todo' as const, repeatId: r.id }));
}

export function withRepeat(a: Availability, r: RepeatRule): Availability {
  const clean: RepeatRule = { ...r, days: [...new Set(r.days)].filter((d) => d >= 0 && d <= 6).sort() };
  const list = repeatsOf(a);
  return { ...a, repeats: list.some((x) => x.id === r.id) ? list.map((x) => (x.id === r.id ? clean : x)) : [...list, clean] };
}

/** Takes one day off a repeat (removed or moved to another day). */
export function exceptRepeat(a: Availability, id: string, date: string): Availability {
  return { ...a, repeats: repeatsOf(a).map((r) => (r.id === id ? { ...r, except: [...new Set([...(r.except ?? []), date])].sort() } : r)) };
}

/** Stops a repeat from a date on. One that hasn't started yet goes altogether. */
export function stopRepeat(a: Availability, id: string, from: string): Availability {
  const repeats = repeatsOf(a)
    .map((r) => (r.id === id ? { ...r, until: addDays(from, -1) } : r))
    .filter((r) => !r.until || r.until >= r.from);
  return { ...a, repeats };
}

export const WEEKDAYS_ONLY = [1, 2, 3, 4, 5];
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "every weekday", "every day", "every Tuesday", "Mon, Wed and Fri". */
export function repeatText(days: number[]): string {
  const d = [...new Set(days)].sort();
  if (d.length === 7) return 'every day';
  if (d.join() === WEEKDAYS_ONLY.join()) return 'every weekday';
  if (d.join() === '0,6') return 'every weekend day';
  if (d.length === 1) return `every ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d[0]]}`;
  const names = [...d.filter((x) => x !== 0), ...d.filter((x) => x === 0)].map((x) => SHORT[x]);
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** What a repeat makes each day, from one of its items: everything but the day's own details. */
export function repeatTemplate(it: PlanItem): RepeatRule['item'] {
  const { id: _id, windowId: _w, pinned: _p, status: _s, start: _st, started: _sd, repeatId: _r, ...rest } = it;
  return structuredClone(rest);
}
