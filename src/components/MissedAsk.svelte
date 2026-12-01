<script lang="ts">
  // Sessions whose time has gone without a tick: did you do it, or why not?
  import type { Missed } from '../lib/planner/missed';
  import ReasonPicker from './ReasonPicker.svelte';
  import { dayLabel } from '../lib/planner/dates';
  import type { MissReason } from '../lib/types';

  let {
    missed,
    today,
    title,
    busy = false,
    past = [],
    onreason,
    ondid,
  }: {
    missed: Missed[];
    today: string;
    title: (m: Missed) => string;
    busy?: boolean;
    /** Your own reasons from before, to pick again. */
    past?: MissReason[];
    /** One or more reasons. */
    onreason: (m: Missed, reasons: MissReason[]) => void;
    ondid: (m: Missed, el: Element) => void;
  } = $props();

  const SHOWN = 3;
  let all = $state(false);
  const list = $derived(all ? missed : missed.slice(0, SHOWN));
</script>

{#if missed.length}
  <section class="missed" aria-label="Missed sessions">
    {#each list as m (m.date + m.item.id)}
      <div class="miss-row">
        <span class="what">
          {m.item.status === 'skipped' ? 'Skipped' : 'Missed'} <strong>{title(m)}</strong>
          <span class="muted small">{dayLabel(m.date, today)}{m.item.start ? ` at ${m.item.start}` : ''}</span>
          <span class="small why">Why?</span>
        </span>
        {#if m.item.status !== 'skipped'}
          <button class="btn small did" disabled={busy} onclick={(e) => ondid(m, e.currentTarget)}>I did it</button>
        {/if}
        <div class="pick">
          <ReasonPicker {past} {busy} onsave={(rs) => onreason(m, rs)} />
        </div>
      </div>
    {/each}
    {#if missed.length > SHOWN}
      <button class="more small" onclick={() => (all = !all)}>{all ? 'Show fewer' : `${missed.length - SHOWN} more to answer`}</button>
    {/if}
  </section>
{/if}

<style>
  .missed {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 16px;
    border: 1px solid color-mix(in srgb, var(--warn) 45%, transparent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--warn) 7%, transparent);
  }
  .miss-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
  }
  .what {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
  }
  .why {
    color: var(--warn);
  }
  .pick {
    flex: 1 1 100%;
  }
  .did {
    border-color: var(--good);
  }
  .more {
    align-self: flex-start;
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    text-decoration: underline;
  }
</style>
