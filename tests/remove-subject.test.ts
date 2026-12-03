import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DB_NAME,
  addDecksAndCards,
  getAvailability,
  getSettings,
  listCards,
  listDecks,
  listMarks,
  listPlans,
  listProblems,
  listSkills,
  listTasks,
  listTestPlans,
  resetDbConnection,
  saveAvailability,
  saveMark,
  savePlans,
  saveProblem,
  saveSettings,
  saveSkill,
  saveTask,
  saveTestPlan,
} from '../src/lib/db';
import { newSkill } from '../src/lib/practice/mix';
import { activeSubjects, countSubject, loadRemovedSubjects, removed, removeSubject, restoreSubject } from '../src/lib/subjects.svelte';
import type { Card, Deck, Mark, PlanItem, Problem, Task, TestPlan } from '../src/lib/types';

const BUS = 'Business Studies';

function deck(id: string, subject: string): Deck {
  return { id, name: id, subject, created: 1, updated: 1 } as unknown as Deck;
}
function card(id: string, deckId: string): Card {
  return { id, deckId, front: 'q', back: 'a' } as unknown as Card;
}
function item(id: string, extra: Partial<PlanItem>): PlanItem {
  return { id, kind: 'event', windowId: '', minutes: 30, pinned: true, status: 'todo', ...extra };
}

describe('removing a subject', () => {
  beforeEach(async () => {
    await resetDbConnection();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
    await loadRemovedSubjects();
  });

  it('deletes everything for the subject and leaves the rest', async () => {
    await addDecksAndCards([deck('dB', BUS), deck('dC', 'Chemistry')], [card('c1', 'dB'), card('c2', 'dB'), card('c3', 'dC')]);
    const sB = newSkill({ subject: BUS, name: 'Marketing' });
    const sBchild = newSkill({ subject: BUS, name: 'Pricing', parentId: sB.id });
    const sC = newSkill({ subject: 'Chemistry', name: 'Equilibrium' });
    for (const s of [sB, sBchild, sC]) await saveSkill(s);
    await saveProblem({ id: 'p1', skillId: sB.id } as unknown as Problem);
    await saveProblem({ id: 'p2', skillId: sC.id } as unknown as Problem);
    await saveTask({ id: 'tB', subject: BUS } as unknown as Task);
    await saveTask({ id: 'tC', subject: 'Chemistry' } as unknown as Task);
    await saveTestPlan({ id: 'aB', subject: BUS, skillIds: [] } as unknown as TestPlan);
    await saveMark({ id: 'mB', subject: BUS } as unknown as Mark);
    await saveMark({ id: 'mC', subject: 'Chemistry' } as unknown as Mark);
    await savePlans([
      {
        date: '2026-12-04',
        built: 1,
        items: [
          item('homework', { kind: 'homework', taskId: 'tB' }),
          item('prep', { kind: 'prep', assessmentId: 'aB' }),
          item('problems', { kind: 'problems', subjects: [BUS] }),
          item('mixed', { kind: 'problems', subjects: [BUS, 'Chemistry'] }),
          item('onlyBus', { study: { deckIds: ['dB'], skillIds: [sB.id] } }),
          item('both', { study: { deckIds: ['dB', 'dC'] } }),
          item('chem', { kind: 'homework', taskId: 'tC' }),
        ],
      },
    ]);
    await saveAvailability({
      ...(await getAvailability()),
      blocks: [
        { id: 'b1', name: 'Bus', minutes: 30, subject: BUS },
        { id: 'b2', name: 'Chem', minutes: 30, subject: 'Chemistry' },
      ],
    });
    await saveSettings({ ...(await getSettings()), weeklyGoals: { [BUS]: 60, Chemistry: 120 }, colours: { subjects: { [BUS]: '#ffffff' } } });

    const counts = await countSubject(BUS);
    expect(counts).toMatchObject({ decks: 1, cards: 2, skills: 2, questions: 1, homework: 1, assessments: 1, marks: 1, planItems: 4 });

    await removeSubject(BUS);

    expect((await listDecks()).map((d) => d.id)).toEqual(['dC']);
    expect((await listCards()).map((c) => c.id)).toEqual(['c3']);
    expect((await listSkills()).map((s) => s.id)).toEqual([sC.id]);
    expect((await listProblems()).map((p) => p.id)).toEqual(['p2']);
    expect((await listTasks()).map((t) => t.id)).toEqual(['tC']);
    expect(await listTestPlans()).toEqual([]);
    expect((await listMarks()).map((m) => m.id)).toEqual(['mC']);
    const items = (await listPlans())[0].items;
    expect(items.map((i) => i.id)).toEqual(['mixed', 'both', 'chem']);
    expect(items[0].subjects).toEqual(['Chemistry']);
    expect(items[1].study).toEqual({ deckIds: ['dC'] });
    expect((await getAvailability()).blocks?.map((b) => b.id)).toEqual(['b2']);
    const settings = await getSettings();
    expect(settings.weeklyGoals).toEqual({ Chemistry: 120 });
    expect(settings.colours?.subjects).toEqual({});
    expect(settings.removedSubjects).toEqual([BUS]);
    expect(activeSubjects()).not.toContain(BUS);
    expect(activeSubjects()).toContain('Chemistry');
  });

  it('keeps the removed list after a reload, and can put a subject back', async () => {
    await removeSubject(BUS);
    removed.subjects = [];
    await loadRemovedSubjects();
    expect(activeSubjects()).not.toContain(BUS);
    await restoreSubject(BUS);
    expect(activeSubjects()).toContain(BUS);
    expect((await getSettings()).removedSubjects).toEqual([]);
  });
});
