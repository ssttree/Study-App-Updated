<script lang="ts">
  // Sessions ticked off on the planner: how many and how long, per subject and
  // per type, against what was planned, with your streak and weekly goals.
  import {
    STUDY_TYPES,
    balanceNote,
    streak,
    studyTime,
    type StudyType,
    type SubjectLookup,
  } from '../lib/planner/studytime';
  import { daysBetween, dateKey } from '../lib/planner/dates';
  import { hoursText } from '../lib/progress/activity';
  import { shortSubject } from '../lib/practice/load';
  import { plural } from '../lib/load';
  import type { DayPlan, TestPlan } from '../lib/types';
  import WeeklyGoals from './WeeklyGoals.svelte';
  import { subjectColour, typeColour } from '../lib/colours.svelte';
  import LogStudyDialog from './LogStudyDialog.svelte';

  let {
    plans,
    find,
    start,
    end,
    label,
    today,
    assessments,
    goals,
    onchanged,
  }: {
    plans: DayPlan[];
    find: SubjectLookup;
    /** The period shown (date keys, inclusive). */
    start: string;
    end: string;
    /** "this week", "this month" */
    label: string;
    today: string;
    assessments: TestPlan[];
    goals: Record<string, number>;
    /** Something was saved (a goal, logged time): reload. */
    onchanged: () => void;
  } = $props();

  let all = $state(false);
  let logging = $state(false);
  const t = $derived(all ? studyTime(plans, find) : studyTime(plans, find, start, end));
  const run = $derived(streak(plans, today));
  const types = $derived(STUDY_TYPES.filter((x) => x.id !== 'other' || t.types.other.sessions > 0));
  const maxSubject = $derived(Math.max(1, ...t.subjects.map((s) => Math.max(s.minutes, s.planned.minutes))));
  const subjectName = (s: string) => (s ? shortSubject(s) : 'No subject');
  const shown = (types: Record<StudyType, { sessions: number }>) => STUDY_TYPES.filter((x) => types[x.id].sessions > 0);
  /** Days to the next test in a subject, if there is one coming. */
  function testIn(subject: string): number | undefined {
    const days = assessments
      .filter((a) => a.subject === subject && a.kind !== 'assignment')
      .map((a) => daysBetween(today, dateKey(a.date)))
      .filter((d) => d >= 0);
    return days.length ? Math.min(...days) : undefined;
  }
</script>

<section class="sessions">
  <WeeklyGoals {plans} {find} {today} {goals} {onchanged} />

  <div class="section-head">
    <h2>Sessions {all ? 'all time' : label}</h2>
    <div class="right">
      <button class="btn small" onclick={() => (logging = true)}>+ Log study time</button>
      <div class="seg small-seg" role="group" aria-label="Sessions period">
        <button class:on={!all} aria-pressed={!all} onclick={() => (all = false)}>{label[0].toUpperCase() + label.slice(1)}</button>
        <button class:on={all} aria-pressed={all} onclick={() => (all = true)}>All time</button>
      </div>
    </div>
  </div>
  <p class="muted small">
    Sessions you ticked off on the planner, plus study you logged. Hours are the real time where the app measured it
    (flashcards and practice started from the planner), otherwise the length planned.
  </p>

  <div class="type-tiles">
    <div class="tile total">
      <span class="big mono">{t.total.sessions}</span>
      <span class="small">{t.total.sessions === 1 ? 'session' : 'sessions'} · {hoursText(t.total.minutes)}</span>
      <span class="muted small">of {t.planned.sessions} planned ({hoursText(t.planned.minutes)})</span>
    </div>
    <div class="tile streak" title="Days in a row with at least one session done">
      <span class="name">Streak</span>
      <span class="big mono">{run.current}</span>
      <span class="muted small">{run.current === 1 ? 'day' : 'days'}{run.current && !run.doneToday ? ' · do one today' : ''} · best {run.best}</span>
    </div>
    {#each types as x (x.id)}
      <div class="tile" style:--c={typeColour(x.id)}>
        <span class="name"><i></i>{x.label}</span>
        <span class="big mono">{t.types[x.id].sessions}</span>
        <span class="muted small">{hoursText(t.types[x.id].minutes)}</span>
      </div>
    {/each}
  </div>

  {#if t.measured.sessions}
    {@const diff = t.measured.actual - t.measured.planned}
    <p class="small measured">
      Real time: {plural(t.measured.sessions, 'measured session')} took <strong>{hoursText(t.measured.actual)}</strong> of the
      {hoursText(t.measured.planned)} planned ({diff === 0 ? 'right on' : diff > 0 ? `${hoursText(diff)} over` : `${hoursText(-diff)} under`}).
    </p>
  {/if}

  {#if t.subjects.length}
    <div class="subjects">
      <div class="subj legend-row muted small">
        <span></span>
        <span class="key"><span class="k done"></span>Done (by type) <span class="k plan"></span>Planned</span>
        <span>Hours</span>
        <span>Sessions</span>
      </div>
      {#each t.subjects as s (s.subject)}
        {@const note = balanceNote(s, testIn(s.subject))}
        <div class="subj">
          <span class="sname"><i style:background={subjectColour(s.subject)}></i>{subjectName(s.subject)}</span>
          <span class="track" title="Done by type, against what was planned">
            <span class="planned" style:width="{(s.planned.minutes / maxSubject) * 100}%"></span>
            <span class="stack" style:width="{(s.minutes / maxSubject) * 100}%">
              {#each shown(s.types) as x (x.id)}
                <span class="part" style:flex={s.types[x.id].minutes} style:background={typeColour(x.id)} title="{x.label}: {plural(s.types[x.id].sessions, 'session')}, {hoursText(s.types[x.id].minutes)}"></span>
              {/each}
            </span>
          </span>
          <span class="mono">{hoursText(s.minutes)}<span class="muted small"> / {hoursText(s.planned.minutes)}</span></span>
          <span class="mono">{s.sessions}<span class="muted small"> / {s.planned.sessions}</span></span>
          <span class="small muted split">
            {shown(s.types).map((x) => `${s.types[x.id].sessions} ${x.label}`).join(' · ') || 'Nothing done yet'}
            {#if s.types.apply.sessions + s.types.practice.sessions > 0}
              · Apply {s.types.apply.sessions} : {s.types.practice.sessions} Practice
            {/if}
          </span>
          {#if note}<span class="small warn-note">{note}</span>{/if}
        </div>
      {/each}
    </div>
  {:else}
    <p class="muted">No sessions {all ? 'yet' : label}. Tick sessions off on the planner, or log study time, and they add up here.</p>
  {/if}
</section>

{#if logging}
  <LogStudyDialog {today} onsaved={onchanged} onclose={() => (logging = false)} />
{/if}

<style>
  .sessions {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .section-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  h2 {
    margin: 0;
  }
  p {
    margin: 0;
  }
  .small {
    font-size: 13px;
  }
  .small-seg {
    display: flex;
    gap: 4px;
  }
  .small-seg button {
    background: none;
    border: 1px solid var(--line-strong);
    color: inherit;
    border-radius: 16px;
    padding: 4px 12px;
    font-size: 13px;
    cursor: pointer;
  }
  .small-seg button.on {
    background: var(--accent);
    border-color: var(--accent);
    color: #111;
  }
  .type-tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: 10px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-top: 3px solid var(--c, var(--line-strong));
  }
  .tile .name {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
  }
  .tile .name i {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: var(--c);
  }
  .big {
    font-size: 28px;
  }
  .subjects {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .right {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .measured {
    margin: 0;
  }
  .legend-row .key {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .k {
    width: 14px;
    height: 8px;
    border-radius: 3px;
    display: inline-block;
  }
  .k.done {
    background: linear-gradient(90deg, #7fd1a3 0 33%, #7fb2ff 33% 66%, #c3a6ff 66%);
  }
  .k.plan {
    margin-left: 8px;
    background: repeating-linear-gradient(45deg, color-mix(in srgb, currentColor 35%, transparent) 0 3px, transparent 3px 6px);
  }
  .warn-note {
    grid-column: 2 / -1;
    color: var(--warn);
  }
  .planned {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    border-radius: 6px;
    background: repeating-linear-gradient(45deg, color-mix(in srgb, currentColor 22%, transparent) 0 4px, transparent 4px 8px);
  }
  .subj {
    display: grid;
    grid-template-columns: 150px 1fr 140px 70px;
    grid-template-areas: 'name track hours count' '. split split split';
    align-items: center;
    gap: 2px 12px;
  }
  .sname {
    grid-area: name;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .sname i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }
  .track {
    grid-area: track;
    position: relative;
    height: 12px;
    border-radius: 6px;
    background: color-mix(in srgb, currentColor 8%, transparent);
    overflow: hidden;
  }
  .stack {
    position: relative;
    display: flex;
    height: 100%;
  }
  .part {
    display: block;
    height: 100%;
  }
  .split {
    grid-area: split;
  }
  .subj > .mono {
    white-space: nowrap;
  }
  .legend-row span:nth-child(3),
  .legend-row span:nth-child(4) {
    font-family: inherit;
  }
</style>
