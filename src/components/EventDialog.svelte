<script lang="ts" module>
  import { activeSubjects } from '../lib/subjects.svelte';
  import type { BlockTemplate, PlanItem } from '../lib/types';
  import type { BuiltDay } from '../lib/planner/build';

  /** What the window is open for. */
  export type EventTarget =
    | { mode: 'new'; date: string; start: string; minutes?: number; title?: string; subject?: string; from?: string }
    | { mode: 'item'; day: BuiltDay; item: PlanItem }
    | { mode: 'block'; block: BlockTemplate | null };
</script>

<script lang="ts">
  // One window for three jobs: adding an event by hand, opening anything on
  // the calendar to choose what you'll study in it (and start it), and making
  // or changing one of your reusable blocks.
  import StudyPicker from './StudyPicker.svelte';
  import { completeItem, setActual, deleteBlock, endRepeat, placeItem, removeItem, reopenItem, saveBlock, saveRepeat, updateItem } from '../lib/planner/actions';
  import { changedItem, EVERY_DAY, eventItem, repeatsOf, repeatTemplate, repeatText, SESSION_TYPES, WEEKDAYS_ONLY } from '../lib/planner/blocks';
  import { decksLink, hasPick, itemLink, itemText, skillsLink, type StudyNames } from '../lib/planner/labels';
  import { addDays, clockMinutes, clockText, dayLabel, weekday } from '../lib/planner/dates';
  import type { PlannerData } from '../lib/planner/load';
  import { newId } from '../lib/db';
  import { rememberSession } from '../lib/planner/active';
  import { markMissed, reasonsOf, reasonsText } from '../lib/planner/missed';
  import ReasonPicker from './ReasonPicker.svelte';
  import { isSession } from '../lib/planner/sessions';
  import { type MissReason, type SessionType, type StudyPick } from '../lib/types';

  let {
    target,
    data,
    names,
    past = [],
    onclose,
    onchanged,
    ondone,
  }: {
    target: EventTarget;
    data: PlannerData;
    names: StudyNames;
    /** Your own missed reasons from before, to pick again. */
    past?: MissReason[];
    onclose: () => void;
    /** Something was saved: reload the planner. */
    onchanged: () => Promise<void> | void;
    /** A session was ticked off here: the planner cheers. */
    ondone?: () => void;
  } = $props();

  // The window is made fresh for each target, so the starting values are read once.
  // svelte-ignore state_referenced_locally
  const t = target;
  const item = t.mode === 'item' ? t.item : null;
  const isEvent = t.mode === 'new' || t.mode === 'block' || item?.kind === 'event';
  const tasks = $derived(new Map(data.tasks.map((x) => [x.id, x])));
  const assessments = $derived(new Map(data.assessments.map((x) => [x.id, x])));
  const text = $derived(item ? itemText(item, tasks, assessments, data.today, names) : null);

  let title = $state(t.mode === 'block' ? (t.block?.name ?? '') : t.mode === 'new' ? (t.title ?? '') : item?.kind === 'event' ? (item.title ?? '') : '');
  let date = $state(t.mode === 'new' ? t.date : t.mode === 'item' ? t.day.date : '');
  let start = $state(t.mode === 'new' ? t.start : (item?.start ?? ''));
  let minutes = $state(t.mode === 'block' ? (t.block?.minutes ?? 30) : t.mode === 'new' ? (t.minutes ?? 30) : (item?.minutes ?? 30));
  let study = $state<StudyPick>(structuredClone((t.mode === 'block' ? t.block?.study : item?.study) ?? {}));
  let session = $state<SessionType | undefined>(t.mode === 'block' ? t.block?.session : item?.session);
  let subject = $state((t.mode === 'block' ? t.block?.subject : t.mode === 'new' ? t.subject : item?.kind === 'event' ? item.subjects?.[0] : '') ?? '');
  let notes = $state((t.mode === 'block' ? t.block?.notes : item?.notes) ?? '');
  let actual = $state<number | ''>(item?.actualMinutes ?? '');
  async function saveActual() {
    if (t.mode !== 'item' || !item || item.status !== 'done') return;
    await setActual(t.day.date, item.id, Number(actual) || 0);
    await onchanged();
  }
  let asBlock = $state(false);

  // Repeat: every weekday, every day, every week on this day, or days you pick.
  type RepeatChoice = 'none' | 'weekdays' | 'daily' | 'weekly' | 'custom';
  // svelte-ignore state_referenced_locally
  const rule = item?.repeatId ? repeatsOf(data.availability).find((r) => r.id === item.repeatId) : undefined;
  const sameDays = (a: number[], b: number[]) => [...a].sort().join() === [...b].sort().join();
  function choiceOf(days: number[] | undefined, on: string): RepeatChoice {
    if (!days) return 'none';
    if (sameDays(days, WEEKDAYS_ONLY)) return 'weekdays';
    if (sameDays(days, EVERY_DAY)) return 'daily';
    if (on && days.length === 1 && days[0] === weekday(on)) return 'weekly';
    return 'custom';
  }
  // svelte-ignore state_referenced_locally
  let repeat = $state<RepeatChoice>(choiceOf(rule?.days, date));
  // svelte-ignore state_referenced_locally
  let customDays = $state<number[]>(rule?.days ? [...rule.days] : date ? [weekday(date)] : []);
  /** Changing one day of a repeat: change every one, or just this day. */
  let changeAll = $state(true);
  const repeatDays = $derived(
    repeat === 'weekdays' ? WEEKDAYS_ONLY : repeat === 'daily' ? EVERY_DAY : repeat === 'weekly' ? (date ? [weekday(date)] : []) : repeat === 'custom' ? customDays : [],
  );
  const canRepeat = $derived(t.mode === 'new' || (t.mode === 'item' && !!item && (item.kind === 'event' || item.kind === 'flashcards' || item.kind === 'problems')));
  const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  let saving = $state(false);
  let error = $state('');

  const heading = $derived(
    t.mode === 'new' ? (t.from ? `Plan study in ${t.from}` : 'Add an event') : t.mode === 'block' ? (t.block ? 'Change block' : 'New block') : (text?.title ?? 'Event'),
  );
  const done = item?.status === 'done';
  /** The subject to open the lists on: the item's own, if it has one. */
  const subjectHint = $derived(subject || (item?.subjects?.[0] ?? (item?.taskId ? tasks.get(item.taskId)?.subject : '') ?? ''));

  let dialog = $state<HTMLDialogElement | null>(null);
  $effect(() => {
    dialog?.showModal();
  });

  /** Saves what's in the window. Returns false if something's missing. */
  async function save(started = false): Promise<boolean> {
    error = '';
    if (t.mode === 'block') {
      if (!title.trim()) return fail('Give the block a name.');
      await saveBlock(data.availability, { id: t.block?.id ?? newId(), name: title, minutes, study, session, subject, notes });
      return true;
    }
    if (t.mode === 'new') {
      if (!title.trim()) return fail('Give the event a name.');
      if (!date || date < data.today) return fail('Pick today or a later day.');
      if (repeat !== 'none') {
        if (!start) return fail('Give it a start time to repeat it.');
        if (!repeatDays.length) return fail('Pick the days it repeats on.');
        const { start: _s, ...made } = eventItem({ title, start, minutes, study, session, subject, notes });
        await saveRepeat({ id: newId(), days: repeatDays, start, from: date, item: made });
      } else await placeItem(data.days, date, eventItem({ title, start: start || undefined, minutes, study, session, subject, notes }));
      if (asBlock) await saveBlock(data.availability, { id: newId(), name: title, minutes, study, session, subject, notes });
      return true;
    }
    if (item && t.mode === 'item') {
      const changes = {
        title: item.kind === 'event' ? title : undefined,
        minutes,
        start: start || undefined,
        study,
        session,
        subject: isEvent ? subject : undefined,
        notes,
        started,
      };
      const day = t.day.date;
      if (rule && repeat === 'none') {
        // Stops after this day; this one stays.
        await endRepeat(rule.id, addDays(day, 1));
      } else if (rule && changeAll) {
        if (!start) return fail('A repeat needs a start time.');
        if (!repeatDays.length) return fail('Pick the days it repeats on.');
        await saveRepeat({ ...rule, days: repeatDays, start, item: repeatTemplate(changedItem(item, changes)) });
      } else if (!rule && repeat !== 'none') {
        if (!start) return fail('Give it a start time to repeat it.');
        if (!repeatDays.length) return fail('Pick the days it repeats on.');
        const id = newId();
        await saveRepeat({ id, days: repeatDays, start, from: day, item: repeatTemplate(changedItem(item, changes)) });
        await updateItem(t.day, item, { ...changes, repeatId: id });
        return true;
      }
      await updateItem(t.day, item, changes);
    }
    return true;
  }
  /** Ticks it off with what's in the window kept (one save, so nothing is lost). */
  async function markDone(it: PlanItem) {
    if (t.mode !== 'item') return;
    const changed = changedItem(it, { title: it.kind === 'event' ? title : undefined, minutes, start: start || undefined, study, session, subject: isEvent ? subject : undefined, notes });
    const day = { ...t.day, plan: { ...t.day.plan, items: t.day.plan.items.map((x) => (x.id === it.id ? changed : x)) } };
    await completeItem(day, changed, data.tasks, undefined, Number(actual) || undefined);
  }
  function fail(message: string): false {
    error = message;
    return false;
  }

  /** Runs a change, tells the planner, and closes. */
  async function run(fn: () => Promise<unknown>) {
    if (saving) return;
    saving = true;
    try {
      await fn();
      await onchanged();
      dialog?.close();
    } finally {
      saving = false;
    }
  }

  // Start: saves what you picked, marks the item started, then opens the study.
  const picked = $derived({ ...item, study, minutes } as PlanItem);
  const practiceLink = $derived(skillsLink(study, minutes));
  const cardsLink = $derived(decksLink(study));
  const defaultLink = $derived(item && !hasPick(study) ? itemLink(picked, tasks) : '');
  async function startWith(link: string) {
    if (saving || !item || t.mode !== 'item') return;
    saving = true;
    try {
      await save(true);
      rememberSession(t.day.date, item.id);
      location.hash = link;
    } finally {
      saving = false;
    }
  }
  const canStart = $derived(t.mode === 'item' && !!item && !done && t.day.date >= data.today);
  const lengths = [15, 20, 30, 45, 60, 75, 90, 120, 180];
  const lengthOptions = $derived(lengths.includes(minutes) ? lengths : [...lengths, minutes].sort((a, b) => a - b));
</script>

<dialog bind:this={dialog} class="ev-dialog" aria-labelledby="ev-title" {onclose}>
  <form
    method="dialog"
    onsubmit={(e) => {
      e.preventDefault();
      run(async () => {
        if (!(await save())) throw new Error('missing');
      }).catch(() => {});
    }}
  >
    <div class="head">
      <div>
        <h2 id="ev-title">{heading}</h2>
        {#if t.mode === 'item'}
          <p class="muted small sub">
            {dayLabel(t.day.date, data.today)}{item?.start ? ` · ${clockText(clockMinutes(item.start))}` : ''}{text?.detail && !isEvent ? ` · ${text.detail}` : ''}
          </p>
        {:else if t.mode === 'new' && t.from}
          <p class="muted small sub">Pick what you'll do in it. It goes on your calendar over the class, and can repeat each week.</p>
        {:else if t.mode === 'block'}
          <p class="muted small sub">A block you can drag onto the calendar whenever you want this session.</p>
        {/if}
      </div>
      <button type="button" class="btn small" onclick={() => dialog?.close()}>Close</button>
    </div>

    <div class="fields">
      {#if isEvent}
        <label class="field name">
          Name
          <!-- svelte-ignore a11y_autofocus -->
          <input type="text" bind:value={title} placeholder={t.mode === 'block' ? 'e.g. Chem flashcards' : 'e.g. Ext 2 proofs, or Dentist'} autofocus={t.mode !== 'item'} />
        </label>
      {/if}
      {#if t.mode === 'new'}
        <label class="field">Day<input type="date" bind:value={date} min={data.today} /></label>
      {/if}
      {#if t.mode !== 'block'}
        <label class="field">Starts<input type="time" step="900" bind:value={start} /></label>
      {/if}
      {#if isEvent}
        <label class="field">
          Subject
          <select bind:value={subject}>
            <option value="">No subject</option>
            {#each activeSubjects() as s (s)}<option value={s}>{s}</option>{/each}
          </select>
        </label>
      {/if}
      <label class="field">
        Length
        <select bind:value={minutes}>
          {#each lengthOptions as m (m)}<option value={m}>{m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`}</option>{/each}
        </select>
      </label>
    </div>

    <label class="field notes">
      Description
      <textarea rows="2" bind:value={notes} placeholder="e.g. Ex 4.08 Q1 to 12, then check answers. Bring the formula sheet."></textarea>
    </label>

    <section class="session">
      <h3 id="session-label">Type of session</h3>
      <div class="session-pick" role="radiogroup" aria-labelledby="session-label">
        {#each SESSION_TYPES as s (s.value)}
          <button
            type="button"
            role="radio"
            aria-checked={session === s.value}
            class="session-opt {s.value}"
            class:on={session === s.value}
            onclick={() => (session = session === s.value ? undefined : s.value)}
          >
            <strong>{s.label}</strong>
            <span class="small">{s.help}</span>
          </button>
        {/each}
      </div>
    </section>

    <section class="study">
      <h3>What you'll study</h3>
      {#if item && !isEvent && !hasPick(study)}
        <p class="muted small">Start opens {text?.title ?? 'this'} as usual. Pick skills or decks to study something else in this time instead.</p>
      {/if}
      <StudyPicker skills={data.practice.skills} decks={data.decks} value={study} onchange={(v) => (study = v)} {subjectHint} />
    </section>

    {#if canRepeat}
      <section class="repeat">
        <label class="field">
          Repeat
          <select bind:value={repeat}>
            <option value="none">{rule ? 'Stop repeating after this day' : "Doesn't repeat"}</option>
            <option value="weekdays">Every weekday</option>
            <option value="daily">Every day</option>
            <option value="weekly">Every {date ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday(date)] : 'week'}</option>
            <option value="custom">Days I pick</option>
          </select>
        </label>
        {#if repeat === 'custom'}
          <div class="days" role="group" aria-label="Repeat on">
            {#each [1, 2, 3, 4, 5, 6, 0] as d (d)}
              <button
                type="button"
                class="day"
                class:on={customDays.includes(d)}
                aria-pressed={customDays.includes(d)}
                aria-label={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]}
                onclick={() => (customDays = customDays.includes(d) ? customDays.filter((x) => x !== d) : [...customDays, d])}>{DAY_LETTERS[d]}</button
              >
            {/each}
          </div>
        {/if}
        {#if rule}
          <p class="muted small">Repeats {repeatText(rule.days)} at {clockText(clockMinutes(rule.start))}.</p>
          {#if repeat !== 'none'}
            <label class="check small"><input type="checkbox" bind:checked={changeAll} /> Save changes to every repeat, not just this day</label>
          {/if}
        {:else if repeat !== 'none' && repeatDays.length}
          <p class="muted small">Comes back {repeatText(repeatDays)}{start ? ` at ${clockText(clockMinutes(start))}` : ''}. Take one day off without stopping the rest.</p>
        {/if}
      </section>
    {/if}

    {#if t.mode === 'new'}
      <label class="check">
        <input type="checkbox" bind:checked={asBlock} />
        Also keep it as a block, to drag in again next time
      </label>
    {/if}

    {#if error}<p class="warn small">{error}</p>{/if}

    {#if t.mode === 'item' && item && item.status !== 'skipped' && t.day.date <= data.today && isSession(item)}
      <label class="actual-row">
        <span class="small">Time really spent</span>
        <input type="number" min="0" max="720" step="5" bind:value={actual} onchange={saveActual} placeholder={String(item.minutes)} />
        <span class="small muted">min{item.status === 'done' ? '' : ', saved when you press Done'}. Leave empty to count the {item.minutes} min planned.</span>
      </label>
    {/if}

    {#if t.mode === 'item' && item && item.status !== 'done' && t.day.date <= data.today && isSession(item)}
      <div class="missed-row">
        <span class="small">{reasonsOf(item).length ? `Missed: ${reasonsText(item)}.` : 'Missed it?'} Why (pick any):</span>
        {#key item.id + reasonsText(item)}
          <ReasonPicker selected={reasonsOf(item)} {past} busy={saving} saveLabel={reasonsOf(item).length ? 'Save reasons' : 'Mark missed'} onsave={(rs) => run(() => markMissed(t.day.date, item.id, rs))} />
        {/key}
        {#if item.status === 'skipped'}
          <button type="button" class="btn small" disabled={saving} onclick={() => run(() => reopenItem(t.day, item, data.tasks))}>Not missed</button>
        {/if}
      </div>
    {/if}

    <div class="foot">
      {#if canStart}
        {#if practiceLink}<button type="button" class="btn primary" disabled={saving} onclick={() => startWith(practiceLink)}>Start practice</button>{/if}
        {#if cardsLink}<button type="button" class="btn" class:primary={!practiceLink} disabled={saving} onclick={() => startWith(cardsLink)}>Start flashcards</button>{/if}
        {#if defaultLink}<button type="button" class="btn primary" disabled={saving} onclick={() => startWith(defaultLink)}>Start</button>{/if}
      {/if}
      <button type="submit" class="btn" class:primary={!canStart || !(practiceLink || cardsLink || defaultLink)} disabled={saving}>
        {t.mode === 'new' ? 'Add to calendar' : t.mode === 'block' ? 'Save block' : 'Save'}
      </button>
      <span class="grow"></span>
      {#if t.mode === 'item' && item}
        {#if item.status === 'done'}
          <button type="button" class="btn small" disabled={saving} onclick={() => run(() => reopenItem(t.day, item, data.tasks))}>Not done</button>
        {:else}
          <button type="button" class="btn small" disabled={saving} onclick={() => run(() => markDone(item)).then(() => ondone?.())}>Done</button>
        {/if}
        <button type="button" class="btn small danger" disabled={saving} onclick={() => run(() => removeItem(t.day, item))}>Take off calendar</button>
      {:else if t.mode === 'block' && t.block}
        <button type="button" class="btn small danger" disabled={saving} onclick={() => run(() => deleteBlock(data.availability, t.block!.id))}>Delete block</button>
      {/if}
    </div>
  </form>
</dialog>

<style>
  .actual-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .actual-row input {
    width: 80px;
  }
  .missed-row {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 6px 8px;
    padding: 10px 12px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--warn) 8%, transparent);
  }
  .session {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .session-pick {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 10px;
  }
  .session-opt {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    text-align: left;
    padding: 12px 14px;
    border-radius: var(--radius);
    border: 1px solid var(--line-strong);
    background: transparent;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .session-opt span {
    color: var(--muted);
  }
  .session-opt.on.apply {
    border-color: var(--info);
    background: color-mix(in srgb, var(--info) 14%, transparent);
  }
  .session-opt.on.practice {
    border-color: var(--good);
    background: color-mix(in srgb, var(--good) 14%, transparent);
  }
  .ev-dialog {
    width: min(760px, calc(100vw - 32px));
    max-height: calc(100vh - 32px);
    padding: 20px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
  }
  .ev-dialog::backdrop {
    background: rgb(0 0 0 / 55%);
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }
  h2 {
    font-size: 20px;
    margin: 0;
  }
  h3 {
    font-size: 15px;
    margin: 0 0 8px;
  }
  .sub {
    margin: 4px 0 0;
  }
  .small {
    font-size: 13px;
  }
  .fields {
    display: grid;
    grid-template-columns: 2fr 1fr 1fr 1fr;
    gap: 12px;
  }
  @media (max-width: 640px) {
    .fields {
      grid-template-columns: 1fr 1fr;
    }
    .name {
      grid-column: 1 / -1;
    }
  }
  .fields input[type='time'],
  .fields input[type='date'] {
    min-height: 44px;
    padding: 10px 12px;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    background: var(--surface);
    color: var(--text);
    font: 400 16px var(--font);
    color-scheme: dark;
  }
  .check {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    font-size: 14px;
  }
  .check input {
    width: 18px;
    height: 18px;
    accent-color: var(--accent);
  }
  .warn {
    color: var(--warn);
    margin: 0;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .grow {
    flex: 1;
  }
  .repeat {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 14px;
    align-items: end;
  }
  .repeat .field {
    min-width: 220px;
  }
  .repeat p,
  .repeat .check {
    flex-basis: 100%;
    margin: 0;
  }
  .days {
    display: flex;
    gap: 4px;
  }
  .day {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: 1px solid var(--line-strong);
    background: transparent;
    color: var(--muted);
    font: 600 13px var(--font);
    cursor: pointer;
  }
  .day.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--text);
  }
</style>
