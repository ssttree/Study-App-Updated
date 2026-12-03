<script lang="ts">
  import { activeSubjects } from '../lib/subjects.svelte';
  // Study done off the plan: a quick form that saves it as a done session.
  import { onMount } from 'svelte';
  import { STUDY_TYPES, logStudy, type StudyType } from '../lib/planner/studytime';
  import { typeColour } from '../lib/colours.svelte';
  import { shortSubject } from '../lib/practice/load';
  
  let { today, onsaved, onclose }: { today: string; onsaved: () => void; onclose: () => void } = $props();

  let dialog = $state<HTMLDialogElement>();
  onMount(() => dialog?.showModal());

  // svelte-ignore state_referenced_locally
  let date = $state(today);
  let start = $state('');
  let minutes = $state(30);
  let subject = $state('');
  let type = $state<StudyType>('practice');
  let title = $state('');
  let saving = $state(false);
  const TYPES = STUDY_TYPES.filter((t) => t.id !== 'prep');

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (saving || !(minutes > 0) || !date) return;
    saving = true;
    try {
      await logStudy({ date, start: start || undefined, minutes, subject, type, title });
      onsaved();
      dialog?.close();
    } finally {
      saving = false;
    }
  }
</script>

<dialog bind:this={dialog} class="log-dialog" onclose={onclose}>
  <form onsubmit={save}>
    <div class="top">
      <h2>Log study time</h2>
      <button type="button" class="btn small" onclick={() => dialog?.close()}>Close</button>
    </div>
    <p class="muted small">Study you did that wasn't on the planner. It counts towards your hours, goals and streak.</p>

    <div class="grid">
      <label>
        <span class="small">Subject</span>
        <select bind:value={subject}>
          <option value="">No subject</option>
          {#each activeSubjects() as s (s)}<option value={s}>{shortSubject(s)}</option>{/each}
        </select>
      </label>
      <label>
        <span class="small">How long</span>
        <select bind:value={minutes}>
          {#each [10, 15, 20, 30, 45, 60, 75, 90, 120, 150, 180] as m (m)}<option value={m}>{m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`}</option>{/each}
        </select>
      </label>
      <label>
        <span class="small">Day</span>
        <input type="date" bind:value={date} max={today} />
      </label>
      <label>
        <span class="small">Started (optional)</span>
        <input type="time" step="300" bind:value={start} />
      </label>
    </div>

    <fieldset class="types">
      <legend class="small">Type</legend>
      {#each TYPES as t (t.id)}
        <label class="type" class:on={type === t.id} style:--c={typeColour(t.id)}>
          <input type="radio" name="type" value={t.id} bind:group={type} />
          <i></i>{t.label}
        </label>
      {/each}
    </fieldset>

    <label>
      <span class="small">What you did (optional)</span>
      <input type="text" bind:value={title} placeholder="e.g. Past paper Q11 to 14" />
    </label>

    <div class="foot">
      <button type="submit" class="btn primary" disabled={saving}>Save</button>
    </div>
  </form>
</dialog>

<style>
  .log-dialog {
    width: min(560px, calc(100vw - 32px));
    max-height: calc(100vh - 32px);
    padding: 20px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
  }
  .log-dialog::backdrop {
    background: rgb(0 0 0 / 55%);
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  h2 {
    margin: 0;
  }
  p {
    margin: 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .types {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    border: 0;
    padding: 0;
    margin: 0;
  }
  .types legend {
    margin-bottom: 6px;
  }
  .type {
    flex-direction: row;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border: 1px solid var(--line-strong);
    border-radius: 16px;
    cursor: pointer;
  }
  .type input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  .type i {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: var(--c);
  }
  .type.on {
    border-color: var(--c);
    background: color-mix(in srgb, var(--c) 14%, transparent);
  }
  .foot {
    display: flex;
    justify-content: flex-end;
  }
  .small {
    font-size: 13px;
  }
</style>
