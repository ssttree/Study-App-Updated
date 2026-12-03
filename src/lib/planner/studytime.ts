// Sessions ticked off on the planner, counted by subject and by type
// (Apply, Practice, Flashcards, Homework, Exam prep), with their hours.
// Also the colour each type and subject gets on the planner.

import { getPlan, newId, savePlans } from '../db';
import type { DayPlan, PlanItem } from '../types';
import { addDays } from './dates';
import { isSession } from './sessions';

export type StudyType = 'apply' | 'practice' | 'flashcards' | 'homework' | 'prep' | 'other';

export const STUDY_TYPES: { id: StudyType; label: string; colour: string }[] = [
  { id: 'practice', label: 'Practice', colour: '#7fd1a3' },
  { id: 'apply', label: 'Apply', colour: '#7fb2ff' },
  { id: 'flashcards', label: 'Flashcards', colour: '#c3a6ff' },
  { id: 'homework', label: 'Homework', colour: '#f0a63a' },
  { id: 'prep', label: 'Exam prep', colour: '#ff8a4c' },
  { id: 'other', label: 'No type', colour: '#8a8f99' },
];
export const TYPE_COLOUR = Object.fromEntries(STUDY_TYPES.map((t) => [t.id, t.colour])) as Record<StudyType, string>;
export const TYPE_LABEL = Object.fromEntries(STUDY_TYPES.map((t) => [t.id, t.label])) as Record<StudyType, string>;

export const SUBJECT_COLOUR: Record<string, string> = {
  'Maths Advanced': '#7fb2ff',
  'Maths Extension 1': '#c3a6ff',
  'Maths Extension 2': '#f28bd0',
  'English Advanced': '#ffe08a',
  Chemistry: '#7fd1a3',
  'Business Studies': '#f0a63a',
  'Engineering Studies': '#5fd3d3',
};
export const NO_SUBJECT_COLOUR = '#8a8f99';

/**
 * What kind of session an item is. A type you picked wins. Otherwise
 * flashcards (the flashcard block, or only decks picked), homework, exam prep,
 * and practice for the built-in problem blocks.
 */
export function studyType(item: Pick<PlanItem, 'kind' | 'session' | 'study' | 'loggedType'>): StudyType {
  if (item.loggedType) return item.loggedType;
  const skills = item.study?.skillIds?.length ?? 0;
  const decks = item.study?.deckIds?.length ?? 0;
  if (item.kind === 'flashcards' || (decks && !skills)) return 'flashcards';
  if (item.session) return item.session;
  if (item.kind === 'homework') return 'homework';
  if (item.kind === 'prep' || item.kind === 'final') return 'prep';
  if (item.kind === 'problems') return 'practice';
  return 'other';
}

/** Where an item's subject comes from: its own, or what is studied in it. */
export interface SubjectLookup {
  task: (id: string) => string | undefined;
  skill: (id: string) => string | undefined;
  deck: (id: string) => string | undefined;
  assessment: (id: string) => string | undefined;
}

export function itemSubject(item: PlanItem, find: SubjectLookup): string | undefined {
  if (item.subjects?.length) return item.subjects[0];
  if (item.taskId) {
    const s = find.task(item.taskId);
    if (s) return s;
  }
  if (item.assessmentId) {
    const s = find.assessment(item.assessmentId);
    if (s) return s;
  }
  for (const id of item.study?.skillIds ?? []) {
    const s = find.skill(id);
    if (s) return s;
  }
  for (const id of item.study?.deckIds ?? []) {
    const s = find.deck(id);
    if (s) return s;
  }
  return undefined;
}

export interface Tally {
  sessions: number;
  /** Real minutes where known, otherwise the length it was planned for. */
  minutes: number;
}
const zero = (): Tally => ({ sessions: 0, minutes: 0 });
function emptyTypes(): Record<StudyType, Tally> {
  return { apply: zero(), practice: zero(), flashcards: zero(), homework: zero(), prep: zero(), other: zero() };
}

/** Minutes a done session counts for: what was really spent, if known. */
export const minutesOf = (it: PlanItem) => it.actualMinutes ?? it.minutes;

export interface SubjectTime extends Tally {
  /** Empty for sessions with no subject. */
  subject: string;
  types: Record<StudyType, Tally>;
  /** Everything put on the plan for it (done, still to do or missed), at planned length. */
  planned: Tally;
}

export interface StudyTime {
  total: Tally;
  planned: Tally;
  /** Done sessions with a real time, and their planned length, to compare. */
  measured: { sessions: number; actual: number; planned: number };
  types: Record<StudyType, Tally>;
  /** Most hours first. */
  subjects: SubjectTime[];
}

/** Sessions from `start` to `end` (date keys, inclusive; leave out for all). */
export function studyTime(plans: Iterable<DayPlan>, find: SubjectLookup, start?: string, end?: string): StudyTime {
  const total = zero();
  const planned = zero();
  const measured = { sessions: 0, actual: 0, planned: 0 };
  const types = emptyTypes();
  const bySubject = new Map<string, SubjectTime>();
  const subjectRow = (subject: string) => {
    let s = bySubject.get(subject);
    if (!s) bySubject.set(subject, (s = { subject, ...zero(), types: emptyTypes(), planned: zero() }));
    return s;
  };
  for (const plan of plans) {
    if ((start && plan.date < start) || (end && plan.date > end)) continue;
    for (const it of plan.items) {
      if (!isSession(it)) continue;
      const subject = itemSubject(it, find) ?? '';
      if (!it.extra) {
        const s = subjectRow(subject);
        for (const t of [planned, s.planned]) {
          t.sessions += 1;
          t.minutes += it.minutes;
        }
      }
      if (it.status !== 'done') continue;
      const type = studyType(it);
      const s = subjectRow(subject);
      const m = minutesOf(it);
      for (const t of [total, types[type], s, s.types[type]]) {
        t.sessions += 1;
        t.minutes += m;
      }
      if (it.actualMinutes !== undefined && !it.extra) {
        measured.sessions += 1;
        measured.actual += it.actualMinutes;
        measured.planned += it.minutes;
      }
    }
  }
  const subjects = [...bySubject.values()].sort(
    (a, b) => b.minutes - a.minutes || b.planned.minutes - a.planned.minutes || (a.subject ? 0 : 1) - (b.subject ? 0 : 1),
  );
  return { total, planned, measured, types, subjects };
}

/**
 * Days in a row with at least one session done. Today only adds to it once
 * something is done, so the streak isn't broken before the day is over.
 */
export function streak(plans: Iterable<DayPlan>, today: string): { current: number; best: number; doneToday: boolean } {
  const days = new Set<string>();
  for (const p of plans) if (p.items.some((it) => it.status === 'done' && isSession(it))) days.add(p.date);
  const doneToday = days.has(today);
  let current = 0;
  for (let d = doneToday ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) current++;
  let best = 0;
  for (const d of days) {
    if (days.has(addDays(d, -1))) continue;
    let n = 0;
    for (let x = d; days.has(x); x = addDays(x, 1)) n++;
    best = Math.max(best, n);
  }
  return { current, best, doneToday };
}

/**
 * A nudge when a subject leans all one way: lots of Apply with no Practice
 * means new skills aren't being drilled; all Practice means nothing new.
 * `testIn` is days to its next test, if one is close.
 */
export function balanceNote(s: Pick<SubjectTime, 'types'>, testIn?: number): string | null {
  const a = s.types.apply.sessions;
  const p = s.types.practice.sessions;
  if (a + p < 2) return null;
  const share = p / (a + p);
  if (testIn !== undefined && testIn <= 14 && share < 0.5) return `Test in ${testIn === 0 ? 'today' : testIn === 1 ? '1 day' : `${testIn} days`}: more Practice than Apply from here.`;
  if (p === 0) return 'All Apply so far: add Practice so the new skills stick.';
  if (a === 0 && p >= 4) return 'All Practice: an Apply session would move you onto something new.';
  if (share < 0.25) return 'Mostly Apply: add some Practice.';
  return null;
}

export interface LogStudy {
  date: string;
  /** HH:MM, or left off. */
  start?: string;
  minutes: number;
  subject: string;
  type: StudyType;
  title?: string;
}

/** Study done outside the plan, saved on that day as a done session. */
export async function logStudy(e: LogStudy): Promise<PlanItem> {
  const plan = (await getPlan(e.date)) ?? { date: e.date, items: [], built: Date.now() };
  const session = e.type === 'apply' || e.type === 'practice' ? e.type : undefined;
  const item: PlanItem = {
    id: newId(),
    kind: 'event',
    windowId: 'calendar',
    minutes: Math.max(5, Math.min(720, Math.round(e.minutes))),
    pinned: true,
    status: 'done',
    title: e.title?.trim() || 'Extra study',
    subjects: e.subject ? [e.subject] : undefined,
    extra: true,
  };
  if (e.start) item.start = e.start;
  if (session) item.session = session;
  else item.loggedType = e.type as PlanItem['loggedType'];
  await savePlans([{ ...plan, items: [...plan.items, item] }]);
  return item;
}
