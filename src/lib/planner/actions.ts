// Changes you make to a plan or a task. Each one saves straight away and the
// screen reloads, which rebuilds everything you haven't touched.

import { getAvailability, getPlan, newId, saveAvailability, saveTask, savePlans } from '../db';
import type { Availability, BlockTemplate, DayPlan, PlanItem, RepeatRule, Task } from '../types';
import { changedItem, exceptRepeat, stopRepeat, withBlock, withoutBlock, withRepeat, type ItemChanges } from './blocks';
import { CALENDAR_WINDOW, remaining, type BuiltDay } from './build';
import type { QuickTask } from './quickadd';

export function taskFromQuick(q: QuickTask, now = Date.now()): Task {
  return {
    id: newId(),
    title: q.title,
    subject: q.subject,
    type: q.type,
    due: q.due,
    minutes: q.minutes,
    spent: 0,
    required: q.required,
    study: q.study,
    status: 'open',
    notes: '',
    carryOvers: 0,
    created: now,
  };
}

function withItem(plan: DayPlan, id: string, change: (it: PlanItem) => PlanItem): DayPlan {
  return { ...plan, items: plan.items.map((it) => (it.id === id ? change(it) : it)) };
}

/** Ticks an item off. Homework time counts towards its task, which is done once nothing is left. */
export async function completeItem(day: BuiltDay, item: PlanItem, tasks: Task[], now = Date.now(), actualMinutes?: number): Promise<void> {
  await savePlans([
    withItem(day.plan, item.id, (it) => ({ ...it, status: 'done', missed: undefined, ...(actualMinutes ? { actualMinutes: Math.round(actualMinutes) } : {}) })),
  ]);
  const task = item.taskId ? tasks.find((t) => t.id === item.taskId) : undefined;
  if (task && task.status === 'open') {
    const spent = task.spent + item.minutes;
    const done = spent >= task.minutes;
    await saveTask({ ...task, spent, status: done ? 'done' : 'open', finished: done ? now : undefined });
  }
}

/** Undoes a tick (or a skip). */
export async function reopenItem(day: BuiltDay, item: PlanItem, tasks: Task[]): Promise<void> {
  await savePlans([withItem(day.plan, item.id, (it) => ({ ...it, status: 'todo', missed: undefined }))]);
  const task = item.taskId ? tasks.find((t) => t.id === item.taskId) : undefined;
  if (task && item.status === 'done') {
    const spent = Math.max(0, task.spent - item.minutes);
    await saveTask({ ...task, spent, status: 'open', finished: undefined });
  }
}

/** Sets (or with 0, clears) the minutes really spent on an item. */
export async function setActual(date: string, itemId: string, minutes: number): Promise<void> {
  const plan = await getPlan(date);
  if (!plan) return;
  const m = Math.round(minutes);
  await savePlans([withItem(plan, itemId, (it) => ({ ...it, actualMinutes: m > 0 ? Math.min(m, 720) : undefined }))]);
}

export async function skipItem(day: BuiltDay, item: PlanItem): Promise<void> {
  await savePlans([withItem(day.plan, item.id, (it) => ({ ...it, status: 'skipped' }))]);
}

export async function togglePin(day: BuiltDay, item: PlanItem): Promise<void> {
  await savePlans([withItem(day.plan, item.id, (it) => ({ ...it, pinned: !it.pinned }))]);
}

/** Marks an item as started, so a rebuild doesn't move it while you work on it. */
export async function startItem(day: BuiltDay, item: PlanItem): Promise<void> {
  if (item.started) return;
  await savePlans([withItem(day.plan, item.id, (it) => ({ ...it, started: true }))]);
}

/** Changes the problem subject; the item is pinned so the choice sticks. */
export async function setSubject(day: BuiltDay, item: PlanItem, subjects: string[]): Promise<void> {
  await savePlans([withItem(day.plan, item.id, (it) => ({ ...it, kind: 'problems', assessmentId: undefined, subjects, pinned: true }))]);
}

export async function setMinutes(day: BuiltDay, item: PlanItem, minutes: number): Promise<void> {
  await savePlans([withItem(day.plan, item.id, (it) => ({ ...it, minutes: Math.max(5, Math.round(minutes)), pinned: true }))]);
}

/**
 * Moves an item to another window, on the same day or another one. Moving
 * pins it, so the next rebuild leaves it where you put it.
 */
export async function moveItem(days: BuiltDay[], fromDate: string, itemId: string, toDate: string, toWindow: string): Promise<void> {
  const from = days.find((d) => d.date === fromDate);
  const item = from?.plan.items.find((it) => it.id === itemId);
  if (!from || !item) return;
  const moved: PlanItem = { ...item, windowId: toWindow, pinned: true, status: 'todo', started: false };
  if (fromDate === toDate) {
    await savePlans([withItem(from.plan, itemId, () => moved)]);
    return;
  }
  const to = days.find((d) => d.date === toDate);
  const target: DayPlan = to?.plan ?? { date: toDate, items: [], built: Date.now() };
  // One day of a repeat moved to another day: it's a one-off now, and its old day stays empty.
  if (moved.repeatId) delete moved.repeatId;
  await savePlans([
    { ...from.plan, items: from.plan.items.filter((it) => it.id !== itemId) },
    { ...target, items: [...target.items, moved] },
  ]);
  if (item.repeatId) await saveAvailability(exceptRepeat(await getAvailability(), item.repeatId, fromDate));
}

/** Calendar mode: moves an item to a time, on the same day or another one. */
export async function moveItemTo(days: BuiltDay[], fromDate: string, itemId: string, toDate: string, start: string): Promise<void> {
  const from = days.find((d) => d.date === fromDate);
  const item = from?.plan.items.find((it) => it.id === itemId);
  if (!from || !item) return;
  const moved: PlanItem = { ...item, windowId: CALENDAR_WINDOW, start, pinned: true, status: 'todo', started: false };
  if (fromDate === toDate) {
    await savePlans([withItem(from.plan, itemId, () => moved)]);
    return;
  }
  const to = days.find((d) => d.date === toDate);
  const target: DayPlan = to?.plan ?? { date: toDate, items: [], built: Date.now() };
  await savePlans([
    { ...from.plan, items: from.plan.items.filter((it) => it.id !== itemId) },
    { ...target, items: [...target.items, moved] },
  ]);
}

/** Calendar mode: puts something from the to do list on a day at a time. */
export async function placeItem(days: BuiltDay[], date: string, item: Omit<PlanItem, 'id' | 'windowId' | 'pinned' | 'status'>): Promise<void> {
  const plan: DayPlan = days.find((d) => d.date === date)?.plan ?? { date, items: [], built: Date.now() };
  const full: PlanItem = { ...item, id: newId(), windowId: CALENDAR_WINDOW, pinned: true, status: 'todo' };
  await savePlans([{ ...plan, items: [...plan.items, full] }]);
}

export async function addItem(day: BuiltDay, item: PlanItem): Promise<void> {
  await savePlans([{ ...day.plan, items: [...day.plan.items, item] }]);
}

export async function removeItem(day: BuiltDay, item: PlanItem): Promise<void> {
  await savePlans([{ ...day.plan, items: day.plan.items.filter((it) => it.id !== item.id) }]);
  // A repeat taken off one day stays off that day; the others are left alone.
  if (item.repeatId) await saveAvailability(exceptRepeat(await getAvailability(), item.repeatId, day.date));
}

/** Makes a repeat, or changes one (and every day it hasn't been touched yet). */
export async function saveRepeat(rule: RepeatRule): Promise<void> {
  await saveAvailability(withRepeat(await getAvailability(), rule));
}

/** Stops a repeat from this date on; days already done stay. */
export async function endRepeat(id: string, from: string): Promise<void> {
  await saveAvailability(stopRepeat(await getAvailability(), id, from));
}

// Tasks

export async function finishTask(task: Task, now = Date.now()): Promise<void> {
  await saveTask({ ...task, status: 'done', spent: Math.max(task.spent, task.minutes), finished: now });
}

export async function reopenTask(task: Task): Promise<void> {
  await saveTask({ ...task, status: 'open', finished: undefined, spent: Math.min(task.spent, Math.max(0, task.minutes - 5)) });
}

/** The three answers to "this has been carried over twice". Each one resets the count. */
export async function rescheduleTask(task: Task, due: string): Promise<void> {
  await saveTask({ ...task, due, carryOvers: 0 });
}

export async function shrinkTask(task: Task, minutes: number): Promise<void> {
  await saveTask({ ...task, minutes: task.spent + Math.max(5, minutes), carryOvers: 0 });
}

export async function dropTask(task: Task, now = Date.now()): Promise<void> {
  await saveTask({ ...task, status: 'dropped', carryOvers: 0, finished: now });
}

export { remaining };

// Events, blocks and what you study in an item.

/** Saves changes made in an item's window (name, time, length, what to study). */
export async function updateItem(day: BuiltDay, item: PlanItem, changes: ItemChanges): Promise<void> {
  const changed = changedItem(item, changes);
  if (changes.start && !item.start) changed.windowId = CALENDAR_WINDOW;
  await savePlans([withItem(day.plan, item.id, () => changed)]);
}

export async function saveBlock(a: Availability, block: BlockTemplate): Promise<void> {
  await saveAvailability(withBlock(a, block));
}

export async function deleteBlock(a: Availability, id: string): Promise<void> {
  await saveAvailability(withoutBlock(a, id));
}
