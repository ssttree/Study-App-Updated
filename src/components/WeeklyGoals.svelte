<script lang="ts">
  import { activeSubjects } from '../lib/subjects.svelte';
  // Hours you aim for each week per subject, and how far through this week you are.
  import { getSettings, saveSettings } from '../lib/db';
  import { studyTime, type SubjectLookup } from '../lib/planner/studytime';
  import { subjectColour } from '../lib/colours.svelte';
  import { addDays, weekday } from '../lib/planner/dates';
  import { hoursText } from '../lib/progress/activity';
  import { shortSubject } from '../lib/practice/load';
  import { SUBJECTS, type DayPlan } from '../lib/types';

  let {
    plans,
    find,
    today,
    goals,
    compact = false,
    onchanged,
  }: {
    plans: DayPlan[];
    find: SubjectLookup;
    today: string;
    goals: Record<string, number>;
    compact?: boolean;
    onchanged?: () => void;
  } = $props();

  const monday = $derived(addDays(today, -((weekday(today) + 6) % 7)));
  const week = $derived(studyTime(plans, find, monday, addDays(monday, 6)));
  const rows = $derived(
    Object.entries(goals)
      .filter(([, m]) => m > 0)
      .map(([subject, goal]) => {
        const s = week.subjects.find((x) => x.subject === subject);
        const done = s?.minutes ?? 0;
        const planned = s?.planned.minutes ?? 0;
        return { subject, goal, done, planned };
      })
      .sort((a, b) => SUBJECTS.indexOf(a.subject as never) - SUBJECTS.indexOf(b.subject as never)),
  );
  /** Days left in the week, counting today. */
  const daysLeft = $derived(7 - ((weekday(today) + 6) % 7));

  let editing = $state(false);
  let draft = $state<Record<string, string>>({});
  function edit() {
    draft = Object.fromEntries(activeSubjects().map((s) => [s, goals[s] ? String(goals[s] / 60) : '']));
    editing = true;
  }
  async function save() {
    const out: Record<string, number> = {};
    for (const s of activeSubjects()) {
      const h = Number(draft[s]);
      if (h > 0) out[s] = Math.round(h * 60);
    }
    await saveSettings({ ...(await getSettings()), weeklyGoals: out });
    editing = false;
    onchanged?.();
  }
</script>

<section class="goals" class:panel={compact} class:compact aria-label="Weekly goals">
  <div class="head">
    <h2>Weekly goals</h2>
    {#if !editing}<button class="btn small" onclick={edit}>{rows.length ? 'Change' : 'Set goals'}</button>{/if}
  </div>

  {#if editing}
    <p class="muted small">Hours a week for each subject. Leave a box empty for no goal.</p>
    <div class="edit">
      {#each activeSubjects() as s (s)}
        <label>
          <span><i style:background={subjectColour(s)}></i>{shortSubject(s)}</span>
          <input type="number" min="0" max="40" step="0.5" placeholder="–" bind:value={draft[s]} aria-label="{s} hours a week" />
          <span class="muted small">h</span>
        </label>
      {/each}
    </div>
    <div class="actions">
      <button class="btn small primary" onclick={save}>Save goals</button>
      <button class="btn small" onclick={() => (editing = false)}>Cancel</button>
    </div>
  {:else if !rows.length}
    <p class="muted small">Set how many hours you want to do each week per subject, and see this week fill up.</p>
  {:else}
    {#each rows as r (r.subject)}
      {@const pct = Math.min(100, (r.done / r.goal) * 100)}
      {@const planPct = Math.min(100, ((r.done + Math.max(0, r.planned - r.done)) / r.goal) * 100)}
      <div class="goal-row">
        <span class="name"><i style:background={subjectColour(r.subject)}></i>{shortSubject(r.subject)}</span>
        <span class="mono small n" class:met={r.done >= r.goal}>{hoursText(r.done)} / {hoursText(r.goal)}</span>
        <span class="track">
          <span class="plan" style:width="{planPct}%"></span>
          <span class="fill" style:width="{pct}%" style:background={subjectColour(r.subject)}></span>
        </span>
        <span class="muted small note">
          {#if r.done >= r.goal}Goal met{:else}{[
            `${hoursText(r.goal - r.done)} to go`,
            r.planned > r.done ? `${hoursText(Math.min(r.planned, r.goal) - Math.min(r.done, r.goal))} of it planned` : '',
            daysLeft > 1 ? `${daysLeft} days left` : '',
          ]
            .filter(Boolean)
            .join(' · ')}{/if}
        </span>
      </div>
    {/each}
  {/if}
</section>

<style>
  .goals {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .compact {
    padding: 14px 16px;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  h2 {
    margin: 0;
  }
  .compact h2 {
    font-size: 18px;
  }
  p {
    margin: 0;
  }
  .goal-row {
    display: grid;
    grid-template-columns: 1fr auto;
    grid-template-areas: 'name n' 'track track' 'note note';
    gap: 4px 8px;
  }
  .name {
    grid-area: name;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
    display: inline-block;
  }
  .n {
    grid-area: n;
  }
  .met {
    color: var(--good);
  }
  .track {
    grid-area: track;
    position: relative;
    height: 10px;
    border-radius: 5px;
    background: color-mix(in srgb, currentColor 8%, transparent);
    overflow: hidden;
  }
  .plan,
  .fill {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    border-radius: 5px;
  }
  .plan {
    background: repeating-linear-gradient(45deg, color-mix(in srgb, currentColor 22%, transparent) 0 4px, transparent 4px 8px);
  }
  .note {
    grid-area: note;
  }
  .edit {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 8px 16px;
  }
  .edit label {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .edit label > span:first-child {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .edit input {
    width: 70px;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .small {
    font-size: 13px;
  }
</style>
