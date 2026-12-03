import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanReasons, clearReasons, markMissed, resetMissed, missedToAsk, missStats, pastReasons, reasonsOf, reasonsText } from '../src/lib/planner/missed';
import { DB_NAME, getAvailability, getPlan, resetDbConnection, saveAvailability, savePlans } from '../src/lib/db';
import type { DayPlan, PlanItem } from '../src/lib/types';

function item(fields: Partial<PlanItem> = {}): PlanItem {
  return { id: 'i1', kind: 'event', windowId: 'cal', start: '16:00', minutes: 30, pinned: true, status: 'todo', session: 'practice', ...fields };
}
const TODAY = '2026-12-01';

describe('asking about missed sessions', () => {
  const plans: DayPlan[] = [
    { date: '2026-11-30', built: 0, items: [item({ id: 'a' }), item({ id: 'b', status: 'done' }), item({ id: 'c', kind: 'event', session: undefined, title: 'Dentist' })] },
    { date: TODAY, built: 0, items: [item({ id: 'd', start: '06:00' }), item({ id: 'e', start: '18:00' }), item({ id: 'f', status: 'skipped', start: undefined })] },
    { date: '2026-11-20', built: 0, items: [item({ id: 'old' })] },
    { date: '2026-11-29', built: 0, items: [item({ id: 'answered', status: 'skipped', missed: 'tired' }), item({ id: 'loose', start: undefined })] },
  ];

  it('asks about sessions whose time has gone and skipped ones, from the last week', () => {
    const ids = missedToAsk(plans, TODAY, 7 * 60 + 13).map((m) => m.item.id);
    expect(ids).toEqual(['a', 'f', 'd']);
  });

  it('counts each reason and finds the top one', () => {
    const more: DayPlan[] = [
      ...plans,
      { date: '2026-11-28', built: 0, items: [item({ id: 'x', status: 'skipped', missed: 'tired' }), item({ id: 'y', status: 'skipped', missed: 'busy' })] },
    ];
    const s = missStats(more);
    expect(s.counts).toEqual({ busy: 1, lazy: 0, tired: 2 });
    expect(s.total).toBe(3);
    expect(s.top).toBe('tired');
    expect(s.recent[0].item.id).toBe('answered');
    expect(missStats(more, '2026-11-29').total).toBe(1);
  });

  it('has no top reason on a tie', () => {
    const tie: DayPlan[] = [{ date: TODAY, built: 0, items: [item({ id: 'p', status: 'skipped', missed: 'lazy' }), item({ id: 'q', status: 'skipped', missed: 'busy' })] }];
    expect(missStats(tie).top).toBeNull();
  });

  it('counts a session with several reasons once in the total and once for each reason', () => {
    const two: DayPlan[] = [
      { date: TODAY, built: 0, items: [item({ id: 'p', status: 'skipped', missed: ['tired', 'Soccer ran late'] }), item({ id: 'q', status: 'skipped', missed: ['soccer ran late'] })] },
    ];
    const s = missStats(two);
    expect(s.total).toBe(2);
    expect(s.counts).toEqual({ busy: 0, lazy: 0, tired: 1, 'Soccer ran late': 2 });
    expect(s.top).toBe('Soccer ran late');
  });
});

describe('your own reasons', () => {
  it('reads old single reasons and new lists', () => {
    expect(reasonsOf({ missed: 'busy' })).toEqual(['busy']);
    expect(reasonsOf({ missed: ['busy', 'Sick'] })).toEqual(['busy', 'Sick']);
    expect(reasonsOf({})).toEqual([]);
    expect(reasonsText({ missed: ['tired', 'Sick'] })).toBe('Tired, Sick');
  });

  it('tidies typed reasons: built-ins by id, no repeats, no blanks', () => {
    expect(cleanReasons(['  Busy ', 'sick', 'Sick', '', 'forgot   book'])).toEqual(['busy', 'sick', 'forgot book']);
  });

  it('lists past reasons you wrote, most used first, without busy, tired or lazy', () => {
    const plans: DayPlan[] = [
      { date: '2026-11-20', built: 0, items: [item({ id: 'a', status: 'skipped', missed: ['Sick', 'tired'] })] },
      { date: '2026-11-25', built: 0, items: [item({ id: 'b', status: 'skipped', missed: ['Soccer'] }), item({ id: 'c', status: 'skipped', missed: ['soccer'] })] },
      { date: '2026-11-28', built: 0, items: [item({ id: 'd', status: 'skipped', missed: 'Forgot' })] },
    ];
    expect(pastReasons(plans)).toEqual(['Soccer', 'Forgot', 'Sick']);
  });
});

describe('saving a reason', () => {
  beforeEach(async () => {
    await resetDbConnection();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });

  it('marks it skipped with the reason, and can take it back', async () => {
    await savePlans([{ date: TODAY, built: 0, items: [item({ id: 'a' })] }]);
    await markMissed(TODAY, 'a', 'lazy');
    expect((await getPlan(TODAY))!.items[0]).toMatchObject({ status: 'skipped', missed: ['lazy'] });
    await markMissed(TODAY, 'a', ['Tired', 'Soccer ran late', 'soccer ran late']);
    expect((await getPlan(TODAY))!.items[0].missed).toEqual(['tired', 'Soccer ran late']);
    await markMissed(TODAY, 'a', null);
    const back = (await getPlan(TODAY))!.items[0];
    expect(back.status).toBe('todo');
    expect(back.missed).toBeUndefined();
    await markMissed(TODAY, 'a', ['Sick']);
    await markMissed(TODAY, 'a', []);
    expect((await getPlan(TODAY))!.items[0].status).toBe('todo');
  });
});

describe('resetting missed reasons', () => {
  beforeEach(async () => {
    await resetDbConnection();
    indexedDB.deleteDatabase(DB_NAME);
  });

  const days = (): DayPlan[] => [
    { date: '2026-11-29', built: 0, items: [item({ id: 'a', status: 'skipped', missed: ['busy', 'Soccer ran late'] }), item({ id: 'b', status: 'done' })] },
    { date: '2026-11-30', built: 0, items: [item({ id: 'c', status: 'skipped', missed: 'lazy' }), item({ id: 'd' })] },
    { date: TODAY, built: 0, items: [item({ id: 'e', start: '06:00' }), item({ id: 'f', start: '18:00' })] },
  ];

  it('clears every reason, so the tally and typed suggestions start from zero', () => {
    const { changed, sessions } = clearReasons(days());
    expect(sessions).toBe(2);
    expect(changed.map((p) => p.date)).toEqual(['2026-11-29', '2026-11-30']);
    expect(missStats(changed).total).toBe(0);
    expect(pastReasons(changed)).toEqual([]);
    // Still skipped, not back to do.
    expect(changed[0].items[0]).not.toHaveProperty('missed');
    expect(changed[0].items[0].status).toBe('skipped');
  });

  it("doesn't ask again about anything over before the reset", () => {
    const { changed } = clearReasons(days());
    const plans = [...changed, days()[2]];
    const reset = { date: TODAY, minutes: 7 * 60 };
    // Later in the day, the 6 pm session has gone too: only it is asked about.
    expect(missedToAsk(plans, TODAY, 19 * 60, undefined, reset).map((m) => m.item.id)).toEqual(['f']);
    expect(missedToAsk(plans, TODAY, 19 * 60).map((m) => m.item.id)).toEqual(['a', 'c', 'd', 'e', 'f']);
  });

  it('keeps the reset when a screen saves an older copy of the planner settings', async () => {
    const old = await getAvailability();
    await resetMissed(TODAY, 7 * 60);
    await saveAvailability({ ...old, earliest: '07:00' });
    expect((await getAvailability()).missReset).toEqual({ date: TODAY, minutes: 7 * 60 });
  });

  it('counts a reset in the small hours as after the evening before', () => {
    const plans = [{ date: '2026-11-30', built: 0, items: [item({ id: 'late', start: '22:00' })] }];
    // 1 am on 1 Dec, still the study day of 30 Nov.
    expect(missedToAsk(plans, '2026-11-30', 25 * 60, undefined, { date: '2026-11-30', minutes: 25 * 60 })).toEqual([]);
  });

  it('saves the cleared days and the reset point', async () => {
    await savePlans(days());
    const n = await resetMissed(TODAY, 7 * 60);
    expect(n).toBe(2);
    expect(reasonsOf((await getPlan('2026-11-29'))!.items[0])).toEqual([]);
    expect((await getAvailability()).missReset).toEqual({ date: TODAY, minutes: 7 * 60 });
  });
});
