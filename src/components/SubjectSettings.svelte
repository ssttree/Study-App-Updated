<script lang="ts">
  // Settings > Subjects: remove a subject you've dropped, with all its data.
  import { activeSubjects, countSubject, removed, removeSubject, restoreSubject, type SubjectCounts } from '../lib/subjects.svelte';
  import { plural } from '../lib/load';

  let { onchange }: { onchange?: () => void } = $props();

  let asking = $state('');
  let counts = $state<SubjectCounts | null>(null);
  let working = $state(false);
  let done = $state('');

  async function ask(subject: string) {
    done = '';
    asking = subject;
    counts = null;
    counts = await countSubject(subject);
  }

  async function confirm() {
    working = true;
    try {
      await removeSubject(asking);
      done = `${asking} removed.`;
      asking = '';
      onchange?.();
    } finally {
      working = false;
    }
  }

  function summary(c: SubjectCounts): string {
    const parts = [
      c.decks && `${plural(c.decks, 'deck')} (${plural(c.cards, 'card')})`,
      c.skills && `${plural(c.skills, 'skill')} (${plural(c.questions, 'question')})`,
      c.homework && plural(c.homework, 'homework task'),
      c.assessments && plural(c.assessments, 'assessment'),
      c.marks && plural(c.marks, 'mark'),
      c.planItems && plural(c.planItems, 'planner item'),
    ].filter(Boolean);
    return parts.length ? parts.join(', ') : 'nothing saved yet';
  }
</script>

<ul class="subjects">
  {#each activeSubjects() as s (s)}
    <li>
      <span>{s}</span>
      {#if asking !== s}<button class="btn small" onclick={() => ask(s)} disabled={working}>Remove</button>{/if}
    </li>
    {#if asking === s}
      <li class="confirm">
        {#if counts}
          <p>
            This deletes everything saved for {s} ({summary(counts)}), plus its blocks, repeats, weekly goal and colour. Your
            other devices delete it too when they sync. <strong>It can't be undone</strong> (unless you restore a backup).
          </p>
          <div class="actions">
            <button class="btn danger small" onclick={confirm} disabled={working}>{working ? 'Deleting...' : `Delete ${s} and all its data`}</button>
            <button class="btn small" onclick={() => (asking = '')} disabled={working}>Cancel</button>
          </div>
        {:else}
          <p class="muted small">Counting...</p>
        {/if}
      </li>
    {/if}
  {/each}
</ul>
{#if done}<p class="muted small">{done}</p>{/if}
{#if removed.subjects.length}
  <p class="muted small">
    Removed:
    {#each removed.subjects as s, i (s)}{i ? ', ' : ''}{s} <button class="link" onclick={() => restoreSubject(s)}>put back</button>{/each}
    (puts it back in the lists, empty).
  </p>
{/if}

<style>
  .subjects {
    list-style: none;
    padding: 0;
    margin: 0.5rem 0;
  }
  .subjects li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    padding: 0.35rem 0;
    border-bottom: 1px solid var(--line, rgba(255, 255, 255, 0.08));
  }
  .subjects li.confirm {
    display: block;
  }
  .actions {
    display: flex;
    gap: 0.5rem;
  }
  .link {
    background: none;
    border: none;
    padding: 0;
    color: var(--accent, inherit);
    text-decoration: underline;
    cursor: pointer;
    font: inherit;
  }
</style>
