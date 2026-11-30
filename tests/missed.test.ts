import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { markMissed, missedToAsk, missStats } from '../src/lib/planner/missed';
import { DB_NAME, getPlan, resetDbConnection, savePlans } from '../src/lib/db';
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
    expect((await getPlan(TODAY))!.items[0]).toMatchObject({ status: 'skipped', missed: 'lazy' });
    await markMissed(TODAY, 'a', null);
    const back = (await getPlan(TODAY))!.items[0];
    expect(back.status).toBe('todo');
    expect(back.missed).toBeUndefined();
  });
});
