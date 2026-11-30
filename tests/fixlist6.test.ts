import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { defaultAvailability } from '../src/lib/planner/availability';
import { buildWeek, type PlannerInput } from '../src/lib/planner/build';
import { exceptRepeat, repeatItems, repeatTemplate, repeatText, stopRepeat, withRepeat } from '../src/lib/planner/blocks';
import { guessSubject } from '../src/lib/planner/calendar';
import { addPractice, listAttempts, listSkills, listProblems, mergeSkill, renameTopic, saveTestPlan, listTestPlans } from '../src/lib/db';
import { newSkill } from '../src/lib/practice/mix';
import type { Attempt, Problem, RepeatRule } from '../src/lib/types';

const MON = '2026-11-30';

const rule = (fields: Partial<RepeatRule> = {}): RepeatRule => ({
  id: 'r1',
  days: [1, 2, 3, 4, 5],
  start: '08:00',
  from: MON,
  item: { kind: 'event', minutes: 20, title: 'Flashcards', study: { deckIds: ['d1'] } },
  ...fields,
});

function input(fields: Partial<PlannerInput> = {}): PlannerInput {
  return {
    today: MON,
    availability: { ...defaultAvailability(), repeats: [rule()] },
    tasks: [],
    assessments: [],
    saved: new Map(),
    flashMinutes: () => 0,
    problemSubjects: [],
    now: 0,
    ...fields,
  };
}

describe('repeating blocks', () => {
  it('puts the block on every weekday at its time, not weekends', () => {
    const week = buildWeek(input(), 7);
    const on = week.filter((d) => d.plan.items.some((it) => it.repeatId === 'r1')).map((d) => d.date);
    expect(on).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    const it = week[0].plan.items[0];
    expect(it).toMatchObject({ kind: 'event', title: 'Flashcards', start: '08:00', minutes: 20, study: { deckIds: ['d1'] }, status: 'todo' });
  });

  it("doesn't add a second copy once a day's copy is saved", () => {
    const saved = { ...repeatItems([rule()], MON, [])[0], status: 'done' as const };
    const [mon] = buildWeek(input({ saved: new Map([[MON, { date: MON, items: [saved], built: 0 }]]) }), 1);
    expect(mon.plan.items).toHaveLength(1);
    expect(mon.plan.items[0].status).toBe('done');
  });

  it('skips days taken off, and stops from a date', () => {
    let a = withRepeat(defaultAvailability(), rule());
    a = exceptRepeat(a, 'r1', '2026-12-01');
    expect(repeatItems(a.repeats!, '2026-12-01', [])).toEqual([]);
    expect(repeatItems(a.repeats!, '2026-12-02', [])).toHaveLength(1);
    a = stopRepeat(a, 'r1', '2026-12-03');
    expect(a.repeats![0].until).toBe('2026-12-02');
    expect(repeatItems(a.repeats!, '2026-12-03', [])).toEqual([]);
    // Stopped before it started: it goes altogether.
    expect(stopRepeat(a, 'r1', MON).repeats).toEqual([]);
  });

  it('makes a template without the day details', () => {
    const t = repeatTemplate({ id: 'x', kind: 'flashcards', windowId: 'cal', start: '08:00', minutes: 15, pinned: true, status: 'done', started: true, repeatId: 'r9' });
    expect(t).toEqual({ kind: 'flashcards', minutes: 15 });
  });

  it('says when it repeats', () => {
    expect(repeatText([1, 2, 3, 4, 5])).toBe('every weekday');
    expect(repeatText([0, 1, 2, 3, 4, 5, 6])).toBe('every day');
    expect(repeatText([2])).toBe('every Tuesday');
    expect(repeatText([0, 1, 3])).toBe('Mon, Wed and Sun');
  });
});

describe('planning study in a class', () => {
  it('guesses the subject from the timetable name', () => {
    expect(guessSubject('Maths Ext 1')).toBe('Maths Extension 1');
    expect(guessSubject('Ext 2')).toBe('Maths Extension 2');
    expect(guessSubject('Maths Adv')).toBe('Maths Advanced');
    expect(guessSubject('Chemistry')).toBe('Chemistry');
    expect(guessSubject('Engineering')).toBe('Engineering Studies');
    expect(guessSubject('English')).toBe('English Advanced');
    expect(guessSubject('Business')).toBe('Business Studies');
    expect(guessSubject('Study period')).toBe('');
  });
});

describe('tidying skills', () => {
  it('renames a module on every skill in it', async () => {
    const a = newSkill({ subject: 'Chemistry', name: 'Le Chatelier', topic: 'M5' });
    const b = newSkill({ subject: 'Chemistry', name: 'Kc', topic: 'Module 5: Equilibrium and acid reactions' });
    await addPractice([a, b], [], []);
    expect(await renameTopic('Chemistry', 'M5', 'Module 5: Equilibrium and acid reactions')).toBe(1);
    const topics = (await listSkills()).filter((s) => s.id === a.id || s.id === b.id).map((s) => s.topic);
    expect(new Set(topics)).toEqual(new Set(['Module 5: Equilibrium and acid reactions']));
  });

  it('merges one skill into another, keeping questions, attempts and assessments', async () => {
    const from = newSkill({ subject: 'Chemistry', name: 'Equilibrium (M5)' });
    const into = newSkill({ subject: 'Chemistry', name: 'Equilibrium' });
    const child = newSkill({ subject: 'Chemistry', name: 'Sub', parentId: from.id });
    const p: Problem = { id: 'pm1', skillId: from.id, source: 'typed', label: 'Q1', from: 'x', key: 'k', marks: 1, mc: false, questionImage: '', order: 0, created: 0 };
    await addPractice([from, into, child], [p], []);
    const { recordAttempt } = await import('../src/lib/db');
    const attempt = { id: 'am1', problemId: 'pm1', skillId: from.id, at: 1, rating: 3, method: 'yes' } as unknown as Attempt;
    await recordAttempt(from, attempt);
    await saveTestPlan({ id: 'tp1', name: 'Test', subject: 'Chemistry', date: 0, skillIds: [from.id, into.id], created: 0 });
    await mergeSkill(from.id, into.id);
    const skills = await listSkills();
    expect(skills.some((s) => s.id === from.id)).toBe(false);
    expect(skills.find((s) => s.id === child.id)?.parentId).toBe(into.id);
    expect((await listProblems(into.id)).map((x) => x.id)).toContain('pm1');
    expect((await listAttempts()).find((x) => x.id === 'am1')?.skillId).toBe(into.id);
    expect((await listTestPlans()).find((x) => x.id === 'tp1')?.skillIds).toEqual([into.id]);
  });
});
