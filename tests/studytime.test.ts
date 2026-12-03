import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { balanceNote, itemSubject, logStudy, streak, studyTime, studyType, type SubjectLookup } from '../src/lib/planner/studytime';
import { measuredMinutes } from '../src/lib/planner/active';
import { DB_NAME, getPlan, recordAttempt, recordReview, resetDbConnection } from '../src/lib/db';
import type { DayPlan, PlanItem } from '../src/lib/types';

function item(fields: Partial<PlanItem> = {}): PlanItem {
  return { id: 'i', kind: 'event', windowId: 'cal', start: '16:00', minutes: 30, pinned: true, status: 'done', ...fields };
}
const find: SubjectLookup = {
  task: (id) => (id === 't1' ? 'Chemistry' : undefined),
  skill: (id) => (id === 's1' ? 'Maths Extension 1' : undefined),
  deck: (id) => (id === 'd1' ? 'Chemistry' : undefined),
  assessment: () => undefined,
};

describe('session type', () => {
  it('uses the type you picked, and flashcards when only decks are picked', () => {
    expect(studyType(item({ session: 'apply', study: { skillIds: ['s1'] } }))).toBe('apply');
    expect(studyType(item({ session: 'practice', study: { deckIds: ['d1'] } }))).toBe('flashcards');
    expect(studyType(item({ kind: 'flashcards' }))).toBe('flashcards');
    expect(studyType(item({ kind: 'homework' }))).toBe('homework');
    expect(studyType(item({ kind: 'problems' }))).toBe('practice');
    expect(studyType(item({ kind: 'prep' }))).toBe('prep');
    expect(studyType(item({ study: { skillIds: ['s1'] } }))).toBe('other');
  });
});

describe('subject of a session', () => {
  it('comes from the item, its homework, or what is studied in it', () => {
    expect(itemSubject(item({ subjects: ['English Advanced'] }), find)).toBe('English Advanced');
    expect(itemSubject(item({ kind: 'homework', taskId: 't1' }), find)).toBe('Chemistry');
    expect(itemSubject(item({ study: { skillIds: ['s1'] } }), find)).toBe('Maths Extension 1');
    expect(itemSubject(item({ study: { deckIds: ['d1'] } }), find)).toBe('Chemistry');
    expect(itemSubject(item({}), find)).toBeUndefined();
  });
});

describe('study time', () => {
  const plans: DayPlan[] = [
    {
      date: '2026-11-30',
      built: 0,
      items: [
        item({ id: 'a', session: 'apply', minutes: 60, study: { skillIds: ['s1'] } }),
        item({ id: 'b', minutes: 30, study: { deckIds: ['d1'] } }),
        item({ id: 'c', session: 'practice', minutes: 45, study: { skillIds: ['s1'] }, status: 'todo' }),
        item({ id: 'd', title: 'Dentist', minutes: 60 }),
        item({ id: 'e', kind: 'homework', taskId: 't1', minutes: 20 }),
      ],
    },
    { date: '2026-11-20', built: 0, items: [item({ id: 'f', session: 'practice', minutes: 40, study: { skillIds: ['s1'] } })] },
  ];

  it('adds up done sessions by type and subject, leaving out plain events and ones not done', () => {
    const t = studyTime(plans, find);
    expect(t.total).toEqual({ sessions: 4, minutes: 150 });
    expect(t.types.apply).toEqual({ sessions: 1, minutes: 60 });
    expect(t.types.practice).toEqual({ sessions: 1, minutes: 40 });
    expect(t.types.flashcards).toEqual({ sessions: 1, minutes: 30 });
    expect(t.types.homework).toEqual({ sessions: 1, minutes: 20 });
    expect(t.subjects.map((s) => [s.subject, s.sessions, s.minutes])).toEqual([
      ['Maths Extension 1', 2, 100],
      ['Chemistry', 2, 50],
    ]);
  });

  it('keeps to the dates asked for', () => {
    expect(studyTime(plans, find, '2026-11-23', '2026-11-29').total.sessions).toBe(0);
    expect(studyTime(plans, find, '2026-11-30', '2026-12-06').total.sessions).toBe(3);
  });
});


describe('planned, real time and logged study', () => {
  it('counts what was planned next to what was done, and real minutes where known', () => {
    const plans: DayPlan[] = [
      {
        date: '2026-12-01',
        built: 0,
        items: [
          item({ id: 'a', session: 'practice', minutes: 45, actualMinutes: 38, study: { skillIds: ['s1'] } }),
          item({ id: 'b', session: 'apply', minutes: 60, status: 'todo', study: { skillIds: ['s1'] } }),
          item({ id: 'c', session: 'apply', minutes: 30, status: 'skipped', study: { skillIds: ['s1'] } }),
          item({ id: 'x', extra: true, minutes: 20, loggedType: 'flashcards', subjects: ['Maths Extension 1'] }),
        ],
      },
    ];
    const t = studyTime(plans, find);
    expect(t.total).toEqual({ sessions: 2, minutes: 58 });
    expect(t.planned).toEqual({ sessions: 3, minutes: 135 });
    expect(t.measured).toEqual({ sessions: 1, actual: 38, planned: 45 });
    expect(t.types.flashcards).toEqual({ sessions: 1, minutes: 20 });
    const ext1 = t.subjects[0];
    expect([ext1.subject, ext1.sessions, ext1.planned.sessions]).toEqual(['Maths Extension 1', 2, 3]);
  });
});

describe('streak', () => {
  const done = (date: string): DayPlan => ({ date, built: 0, items: [item({ session: 'practice' })] });
  it('counts days in a row, and today only once something is done', () => {
    const plans = [done('2026-11-28'), done('2026-11-30'), done('2026-12-01'), done('2026-12-02')];
    expect(streak(plans, '2026-12-03')).toEqual({ current: 3, best: 3, doneToday: false });
    expect(streak([...plans, done('2026-12-03')], '2026-12-03')).toEqual({ current: 4, best: 4, doneToday: true });
    expect(streak(plans, '2026-12-05').current).toBe(0);
  });
});

describe('apply vs practice', () => {
  const types = (apply: number, practice: number) => {
    const z = { sessions: 0, minutes: 0 };
    return { apply: { sessions: apply, minutes: 0 }, practice: { sessions: practice, minutes: 0 }, flashcards: z, homework: z, prep: z, other: z };
  };
  it('nudges when a subject leans all one way, or before a test', () => {
    expect(balanceNote({ types: types(3, 0) })).toContain('All Apply');
    expect(balanceNote({ types: types(0, 5) })).toContain('All Practice');
    expect(balanceNote({ types: types(2, 2) })).toBeNull();
    expect(balanceNote({ types: types(2, 1) }, 5)).toContain('Test in 5 days');
    expect(balanceNote({ types: types(1, 0) })).toBeNull();
  });
});

describe('saving study', () => {
  beforeEach(async () => {
    await resetDbConnection();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });

  it('logs extra study as a done session on that day', async () => {
    await logStudy({ date: '2026-12-02', minutes: 40, subject: 'Chemistry', type: 'flashcards', title: '' });
    await logStudy({ date: '2026-12-02', minutes: 30, subject: 'Chemistry', type: 'apply', start: '21:00', title: 'Past paper' });
    const plan = (await getPlan('2026-12-02'))!;
    expect(plan.items).toHaveLength(2);
    expect(plan.items[0]).toMatchObject({ status: 'done', extra: true, loggedType: 'flashcards', minutes: 40, title: 'Extra study' });
    expect(plan.items[1]).toMatchObject({ session: 'apply', start: '21:00', title: 'Past paper' });
    expect(studyTime([plan], find).subjects[0]).toMatchObject({ subject: 'Chemistry', sessions: 2, minutes: 70 });
  });

  it('measures real minutes from flashcard and question times', async () => {
    const at = 1_000_000;
    const card = { id: 'c', deckId: 'd' } as never;
    await recordReview(card, { id: 'l1', cardId: 'c', reviewedAt: at + 60_000, durationMs: 90_000 } as never);
    await recordReview(card, { id: 'l2', cardId: 'c', reviewedAt: at - 60_000, durationMs: 90_000 } as never);
    await recordAttempt({ id: 's' } as never, { id: 'a1', problemId: 'p', skillId: 's', at: at + 120_000, seconds: 600 } as never);
    expect(await measuredMinutes(at, at + 3_600_000)).toBe(12);
  });
});
