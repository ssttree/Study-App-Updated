// Subjects you've dropped. Removing one deletes everything that belongs to it
// (decks and cards, skills and questions, homework, assessments, marks and
// planner items) and takes it out of every subject list. Kept in one place so
// every screen changes together, like the colours.

import { db, deleteDeck, deleteMark, deleteSkill, deleteTask, deleteTestPlan, getAvailability, getSettings, saveAvailability, saveSettings } from './db';
import { SUBJECTS, type DayPlan, type PlanItem } from './types';

export const removed = $state<{ subjects: string[] }>({ subjects: [] });

/** Reads the removed subjects from settings. Called once at start, and after a sync. */
export async function loadRemovedSubjects(): Promise<void> {
  removed.subjects = (await getSettings()).removedSubjects ?? [];
}

export function isRemoved(subject: string | undefined): boolean {
  return !!subject && removed.subjects.includes(subject);
}

/** The built-in subjects you still do, in their usual order. */
export function activeSubjects(): string[] {
  return SUBJECTS.filter((s) => !removed.subjects.includes(s));
}

/** Any list of subjects without the removed ones. */
export function keepActive<T extends string>(list: readonly T[]): T[] {
  return list.filter((s) => !removed.subjects.includes(s));
}

export interface SubjectCounts {
  decks: number;
  cards: number;
  skills: number;
  questions: number;
  homework: number;
  assessments: number;
  marks: number;
  planItems: number;
}

/** How much a subject has, to show before you remove it. */
export async function countSubject(subject: string): Promise<SubjectCounts> {
  const database = await db();
  const decks = (await database.getAll('decks')).filter((d) => d.subject === subject);
  let cards = 0;
  for (const d of decks) cards += (await database.getAllKeysFromIndex('cards', 'deckId', d.id)).length;
  const skills = (await database.getAll('skills')).filter((s) => s.subject === subject);
  let questions = 0;
  for (const s of skills) questions += (await database.getAllKeysFromIndex('problems', 'skillId', s.id)).length;
  const tasks = (await database.getAll('tasks')).filter((t) => t.subject === subject);
  const plans = (await database.getAll('testPlans')).filter((p) => p.subject === subject);
  const marks = (await database.getAll('marks')).filter((m) => m.subject === subject);
  const gone = goneIds(decks.map((d) => d.id), skills.map((s) => s.id), tasks.map((t) => t.id), plans.map((p) => p.id));
  let planItems = 0;
  for (const day of await database.getAll('plans')) planItems += day.items.filter((i) => dropItem(i, subject, gone)).length;
  return { decks: decks.length, cards, skills: skills.length, questions, homework: tasks.length, assessments: plans.length, marks: marks.length, planItems };
}

interface Gone {
  decks: Set<string>;
  skills: Set<string>;
  tasks: Set<string>;
  plans: Set<string>;
}

function goneIds(decks: string[], skills: string[], tasks: string[], plans: string[]): Gone {
  return { decks: new Set(decks), skills: new Set(skills), tasks: new Set(tasks), plans: new Set(plans) };
}

/** A planner item that is only about the removed subject. */
export function dropItem(item: Pick<PlanItem, 'subjects' | 'taskId' | 'assessmentId' | 'study'>, subject: string, gone: Gone): boolean {
  if (item.taskId && gone.tasks.has(item.taskId)) return true;
  if (item.assessmentId && gone.plans.has(item.assessmentId)) return true;
  if (item.subjects?.length && item.subjects.every((s) => s === subject)) return true;
  const picks = [...(item.study?.skillIds ?? []), ...(item.study?.deckIds ?? [])];
  return picks.length > 0 && picks.every((id) => gone.skills.has(id) || gone.decks.has(id));
}

/** Takes the removed subject's decks and skills out of what an item studies, and the subject out of its list. */
function tidyItem<T extends Pick<PlanItem, 'subjects' | 'study'>>(item: T, subject: string, gone: Gone): T {
  const out = { ...item };
  if (out.subjects?.includes(subject)) out.subjects = out.subjects.filter((s) => s !== subject);
  if (out.study) {
    const skillIds = out.study.skillIds?.filter((id) => !gone.skills.has(id));
    const deckIds = out.study.deckIds?.filter((id) => !gone.decks.has(id));
    out.study = { ...(skillIds ? { skillIds } : {}), ...(deckIds ? { deckIds } : {}) };
  }
  return out;
}

/**
 * Removes a subject for good: deletes its decks (cards and review history),
 * skills (questions, pictures and attempts), homework, assessments, marks and
 * planner items, its reusable blocks and repeats, its weekly goal and colour,
 * and hides it from every subject list. Sync sends the deletions to your other
 * devices.
 */
export async function removeSubject(subject: string): Promise<void> {
  const database = await db();
  const decks = (await database.getAll('decks')).filter((d) => d.subject === subject);
  const skills = (await database.getAll('skills')).filter((s) => s.subject === subject);
  const tasks = (await database.getAll('tasks')).filter((t) => t.subject === subject);
  const plans = (await database.getAll('testPlans')).filter((p) => p.subject === subject);
  const marks = (await database.getAll('marks')).filter((m) => m.subject === subject);
  const gone = goneIds(decks.map((d) => d.id), skills.map((s) => s.id), tasks.map((t) => t.id), plans.map((p) => p.id));

  for (const d of decks) await deleteDeck(d.id);
  // Sub-skills go with their parent, so skip ones already deleted.
  for (const s of skills) if (await database.get('skills', s.id)) await deleteSkill(s.id);
  for (const t of tasks) await deleteTask(t.id);
  for (const p of plans) await deleteTestPlan(p.id);
  for (const m of marks) await deleteMark(m.id);

  // Planner days: drop its items, and take its decks and skills out of mixed ones.
  const days = await database.getAll('plans');
  const changed: DayPlan[] = [];
  for (const day of days) {
    const items = day.items.filter((i) => !dropItem(i, subject, gone)).map((i) => tidyItem(i, subject, gone));
    if (JSON.stringify(items) !== JSON.stringify(day.items)) changed.push({ ...day, items });
  }
  if (changed.length) {
    const tx = database.transaction('plans', 'readwrite');
    for (const day of changed) await tx.store.put(day);
    await tx.done;
  }

  // Reusable blocks and repeats.
  const availability = await getAvailability();
  const blocks = availability.blocks
    ?.filter((b) => b.subject !== subject && !dropItem({ study: b.study }, subject, gone))
    .map((b) => tidyItem(b, subject, gone));
  const repeats = availability.repeats?.filter((r) => !dropItem(r.item, subject, gone));
  await saveAvailability({
    ...availability,
    ...(availability.blocks ? { blocks } : {}),
    ...(availability.repeats ? { repeats: repeats?.map((r) => ({ ...r, item: tidyItem(r.item, subject, gone) })) } : {}),
  });

  // Settings: weekly goal, colour, and the removed list.
  const settings = await getSettings();
  const weeklyGoals = settings.weeklyGoals ? { ...settings.weeklyGoals } : undefined;
  if (weeklyGoals) delete weeklyGoals[subject];
  const subjects = settings.colours?.subjects ? { ...settings.colours.subjects } : undefined;
  if (subjects) delete subjects[subject];
  const removedSubjects = [...new Set([...(settings.removedSubjects ?? []), subject])];
  await saveSettings({
    ...settings,
    ...(weeklyGoals ? { weeklyGoals } : {}),
    ...(settings.colours ? { colours: { ...settings.colours, subjects } } : {}),
    removedSubjects,
  });
  removed.subjects = removedSubjects;
}

/** Puts a removed subject back in the lists. Its deleted data doesn't come back. */
export async function restoreSubject(subject: string): Promise<void> {
  const settings = await getSettings();
  const removedSubjects = (settings.removedSubjects ?? []).filter((s) => s !== subject);
  await saveSettings({ ...settings, removedSubjects });
  removed.subjects = removedSubjects;
}
