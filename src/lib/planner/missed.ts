// Study sessions you missed, and why: busy, lazy or tired. The planner asks
// about each one once its time has gone, and keeps a tally of the answers.

import { getPlan, savePlans } from '../db';
import type { DayPlan, MissReason, PlanItem } from '../types';
import { addDays } from './dates';
import { isSession } from './sessions';

export const MISS_REASONS: { id: MissReason; label: string; hint: string }[] = [
  { id: 'busy', label: 'Busy', hint: 'Something else took the time' },
  { id: 'tired', label: 'Tired', hint: 'No energy left for it' },
  { id: 'lazy', label: 'Lazy', hint: 'Could have, didn\'t feel like it' },
];

export const MISS_LABEL: Record<MissReason, string> = { busy: 'Busy', tired: 'Tired', lazy: 'Lazy' };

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
      if (!isSession(it) || it.missed) continue;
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

/** Saves why a session was missed. It then counts as skipped, not still to do. */
export async function markMissed(date: string, itemId: string, reason: MissReason | null): Promise<void> {
  const plan = await getPlan(date);
  if (!plan) return;
  const items = plan.items.map((it) => {
    if (it.id !== itemId) return it;
    if (reason === null) {
      const { missed: _gone, ...rest } = it;
      return { ...rest, status: 'todo' as const };
    }
    return { ...it, status: 'skipped' as const, missed: reason };
  });
  await savePlans([{ ...plan, items }]);
}

export interface MissStats {
  total: number;
  counts: Record<MissReason, number>;
  /** The reason picked most, or null with none (or a tie at the top). */
  top: MissReason | null;
  /** Most recent first. */
  recent: Missed[];
}

/** Tallies the reasons, from `since` (a date key) on, or all of them. */
export function missStats(plans: Iterable<DayPlan>, since?: string): MissStats {
  const counts: Record<MissReason, number> = { busy: 0, lazy: 0, tired: 0 };
  const recent: Missed[] = [];
  for (const plan of plans) {
    if (since && plan.date < since) continue;
    for (const it of plan.items) {
      if (!it.missed || it.status !== 'skipped') continue;
      counts[it.missed] += 1;
      recent.push({ date: plan.date, item: it });
    }
  }
  const total = counts.busy + counts.lazy + counts.tired;
  const best = Math.max(counts.busy, counts.lazy, counts.tired);
  const tops = (Object.keys(counts) as MissReason[]).filter((r) => counts[r] === best);
  recent.sort((a, b) => b.date.localeCompare(a.date) || (b.item.start ?? '').localeCompare(a.item.start ?? ''));
  return { total, counts, top: total && tops.length === 1 ? tops[0] : null, recent };
}
