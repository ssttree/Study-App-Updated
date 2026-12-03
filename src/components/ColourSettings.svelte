<script lang="ts">
  import { activeSubjects } from '../lib/subjects.svelte';
  // Pick your own colour for each session type, subject and missed reason.
  import { colours, defaultColour, missColour, resetColours, setColour, subjectColour, typeColour, type ColourGroup } from '../lib/colours.svelte';
  import { STUDY_TYPES } from '../lib/planner/studytime';
  import { MISS_REASONS, reasonLabel } from '../lib/planner/missed';
  import { shortSubject } from '../lib/practice/load';
  import { type MissReason } from '../lib/types';

  let {
    ownReasons = [],
    groups = ['types', 'subjects', 'misses'],
  }: {
    /** Missed reasons you wrote yourself, so they can have a colour too. */
    ownReasons?: MissReason[];
    groups?: ColourGroup[];
  } = $props();

  interface Row {
    key: string;
    label: string;
    colour: string;
    custom: boolean;
    n: number;
  }
  const sections = $derived.by(() => {
    const out: { group: ColourGroup; title: string; rows: Row[] }[] = [];
    if (groups.includes('types'))
      out.push({
        group: 'types',
        title: 'Session types',
        rows: STUDY_TYPES.map((t) => ({ key: t.id, label: t.label, colour: typeColour(t.id), custom: !!colours.types[t.id], n: 0 })),
      });
    if (groups.includes('subjects'))
      out.push({
        group: 'subjects',
        title: 'Subjects',
        rows: activeSubjects().map((s) => ({ key: s, label: shortSubject(s), colour: subjectColour(s), custom: !!colours.subjects[s], n: 0 })),
      });
    if (groups.includes('misses')) {
      const own = ownReasons.filter((r) => !MISS_REASONS.some((m) => m.id === r));
      out.push({
        group: 'misses',
        title: 'Missed reasons',
        rows: [
          ...MISS_REASONS.map((m) => ({ key: m.id as string, label: m.label, colour: missColour(m.id), custom: !!colours.misses[m.id], n: 0 })),
          ...own.map((r, i) => ({ key: r, label: reasonLabel(r), colour: missColour(r, i), custom: !!colours.misses[r], n: i })),
        ],
      });
    }
    return out;
  });
  const anyCustom = $derived(Object.keys(colours.types).length + Object.keys(colours.subjects).length + Object.keys(colours.misses).length > 0);

  function pick(group: ColourGroup, key: string, e: Event) {
    setColour(group, key, (e.currentTarget as HTMLInputElement).value);
  }
</script>

<div class="colours">
  {#each sections as sec (sec.group)}
    <div class="group">
      <h3>{sec.title}</h3>
      <div class="rows">
        {#each sec.rows as r (r.key)}
          <div class="colour-row">
            <label class="swatch" style:--c={r.colour} title="Pick a colour for {r.label}">
              <input type="color" value={r.colour} oninput={(e) => pick(sec.group, r.key, e)} aria-label="Colour for {r.label}" />
            </label>
            <span class="name">{r.label}</span>
            {#if r.custom}
              <button
                type="button"
                class="reset small"
                title="Back to {defaultColour(sec.group, r.key, r.n)}"
                onclick={() => setColour(sec.group, r.key, null)}>Reset</button
              >
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/each}
  {#if anyCustom}
    <button type="button" class="btn small" onclick={() => resetColours()}>Put every colour back</button>
  {/if}
</div>

<style>
  .colours {
    display: flex;
    flex-direction: column;
    gap: 16px;
    align-items: flex-start;
  }
  .group {
    width: 100%;
  }
  h3 {
    margin: 0 0 8px;
    font-size: 15px;
  }
  .rows {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 8px 14px;
  }
  .colour-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
  }
  .swatch {
    position: relative;
    width: 26px;
    height: 26px;
    border-radius: 8px;
    background: var(--c);
    border: 2px solid color-mix(in srgb, var(--text) 25%, transparent);
    cursor: pointer;
    flex: none;
  }
  .swatch input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
    border: 0;
    padding: 0;
  }
  .name {
    flex: 1;
  }
  .reset {
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    text-decoration: underline;
    cursor: pointer;
    font-size: 12px;
  }
  .small {
    font-size: 13px;
  }
</style>
