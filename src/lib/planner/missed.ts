// Study sessions you missed, and why: busy, lazy or tired. The planner asks
// about each one once its time has gone, and keeps a tally of the answers.

import { getPlan, savePlans } from '../db';
import type { BuiltInMissReason, DayPlan, MissReason, PlanItem } from '../types';
import { addDays } from './dates';
import { isSession } from './sessions';

export const MISS_REASONS: { id: BuiltInMissReason; label: string; hint: string }[] = [
  { id: 'busy', label: 'Busy', hint: 'Something else took the time' },
  { id: 'tired', label: 'Tired', hint: 'No energy left for it' },
  { id: 'lazy', label: 'Lazy', hint: 'Could have, didn\'t feel like it' },
];

export const MISS_LABEL: Record<BuiltInMissReason, string> = { busy: 'Busy', tired: 'Tired', lazy: 'Lazy' };
const BUILT_IN = new Set<string>(MISS_REASONS.map((r) => r.id));

/** True for busy, tired and lazy; false for a reason you wrote. */
export const builtIn = (r: MissReason): r is BuiltInMissReason => BUILT_IN.has(r);

/** What a reason is called: "Busy", or your own words as you wrote them. */
export const reasonLabel = (r: MissReason): string => (builtIn(r) ? MISS_LABEL[r] : r);

/** Every reason on an item (several since you can pick more than one). Empty when not missed. */
export function reasonsOf(it: Pick<PlanItem, 'missed'>): MissReason[] {
  const m = it.missed;
  return !m ? [] : Array.isArray(m) ? m.filter(Boolean) : [m];
}

/** "Busy, Tired" */
export const reasonsText = (it: Pick<PlanItem, 'missed'>): string => reasonsOf(it).map(reasonLabel).join(', ');

/** Tidies a list of reasons: trimmed, built-ins by id whatever the case you typed, no repeats. */
export function cleanReasons(list: MissReason[]): MissReason[] {
  const out: MissReason[] = [];
  for (const raw of list) {
    const t = raw.trim().replace(/\s+/g, ' ');
    if (!t) continue;
    const id = MISS_REASONS.find((r) => r.id === t.toLowerCase())?.id ?? t;
    if (!out.some((x) => x.toLowerCase() === id.toLowerCase())) out.push(id);
  }
  return out;
}

/** Reasons you wrote yourself before, most used first (then most recent), to pick again. */
export function pastReasons(plans: Iterable<DayPlan>): MissReason[] {
  const seen = new Map<string, { label: string; n: number; last: string }>();
  for (const plan of plans) {
    for (const it of plan.items) {
      for (const r of reasonsOf(it)) {
        if (builtIn(r)) continue;
        const key = r.toLowerCase();
        const s = seen.get(key) ?? { label: r, n: 0, last: '' };
        s.n += 1;
        if (plan.date >= s.last) s.last = plan.date;
        seen.set(key, s);
      }
    }
  }
  return [...seen.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last) || a.label.localeCompare(b.label)).map((s) => s.label);
}

/** How far back the planner asks about missed sessions. */
export const ASK_DAYS = 7;

export interface Missed {
  date: string;
  item: PlanItem;
}

function clockMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Sessions to ask about: on the calendar in the last week, with their time
 * gone and not ticked off, or skipped without a reason yet. Oldest first.
 */
export function missedToAsk(plans: Iterable<DayPlan>, today: string, nowMinutes: number, days = ASK_DAYS): Missed[] {
  const from = addDays(today, -days);
  const out: Missed[] = [];
  for (const plan of plans) {
    if (plan.date < from || plan.date > today) continue;
    for (const it of plan.items) {
      if (!isSession(it) || reasonsOf(it).length) continue;
      if (it.status === 'skipped') {
        out.push({ date: plan.date, item: it });
        continue;
      }
      if (it.status !== 'todo' || !it.start) continue;
      const over = plan.date < today || clockMinutes(it.start) + it.minutes <= nowMinutes;
      if (over) out.push({ date: plan.date, item: it });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.item.start ?? '').localeCompare(b.item.start ?? ''));
}

/** Saves why a session was missed (one reason or several). It then counts as skipped, not still to do. */
export async function markMissed(date: string, itemId: string, reason: MissReason | MissReason[] | null): Promise<void> {
  const reasons = reason === null ? [] : cleanReasons(Array.isArray(reason) ? reason : [reason]);
  const plan = await getPlan(date);
  if (!plan) return;
  const items = plan.items.map((it) => {
    if (it.id !== itemId) return it;
    if (!reasons.length) {
      const { missed: _gone, ...rest } = it;
      return { ...rest, status: 'todo' as const };
    }
    return { ...it, status: 'skipped' as const, missed: reasons };
  });
  await savePlans([{ ...plan, items }]);
}

export interface MissStats {
  /** Missed sessions (one with two reasons counts once here). */
  total: number;
  /** Sessions each reason was given for. Busy, tired and lazy are always there; your own reasons when used. */
  counts: Record<MissReason, number>;
  /** The reason picked most, or null with none (or a tie at the top). */
  top: MissReason | null;
  /** Most recent first. */
  recent: Missed[];
}

/** Tallies the reasons, from `since` (a date key) on, or all of them. */
export function missStats(plans: Iterable<DayPlan>, since?: string): MissStats {
  const counts: Record<MissReason, number> = { busy: 0, lazy: 0, tired: 0 };
  /** Your own reasons are counted together whatever their case, under the first way you wrote them. */
  const names = new Map<string, string>();
  const recent: Missed[] = [];
  for (const plan of plans) {
    if (since && plan.date < since) continue;
    for (const it of plan.items) {
      const reasons = reasonsOf(it);
      if (!reasons.length || it.status !== 'skipped') continue;
      for (const r of reasons) {
        const key = builtIn(r) ? r : (names.get(r.toLowerCase()) ?? (names.set(r.toLowerCase(), r), r));
        counts[key] = (counts[key] ?? 0) + 1;
      }
      recent.push({ date: plan.date, item: it });
    }
  }
  const total = recent.length;
  const best = Math.max(...Object.values(counts));
  const tops = Object.keys(counts).filter((r) => counts[r] === best);
  recent.sort((a, b) => b.date.localeCompare(a.date) || (b.item.start ?? '').localeCompare(a.item.start ?? ''));
  return { total, counts, top: total && tops.length === 1 ? tops[0] : null, recent };
}
