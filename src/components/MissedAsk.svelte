<script lang="ts">
  // Sessions whose time has gone without a tick: did you do it, or why not?
  import { MISS_REASONS, type Missed } from '../lib/planner/missed';
  import { dayLabel } from '../lib/planner/dates';
  import type { MissReason } from '../lib/types';

  let {
    missed,
    today,
    title,
    busy = false,
    onreason,
    ondid,
  }: {
    missed: Missed[];
    today: string;
    title: (m: Missed) => string;
    busy?: boolean;
    onreason: (m: Missed, reason: MissReason) => void;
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
        <span class="btns">
          {#each MISS_REASONS as r (r.id)}
            <button class="btn small reason {r.id}" disabled={busy} title={r.hint} onclick={() => onreason(m, r.id)}>{r.label}</button>
          {/each}
          {#if m.item.status !== 'skipped'}
            <button class="btn small did" disabled={busy} onclick={(e) => ondid(m, e.currentTarget)}>I did it</button>
          {/if}
        </span>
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
  .btns {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .reason.busy {
    border-color: #7cb7ff;
  }
  .reason.tired {
    border-color: #c3a6ff;
  }
  .reason.lazy {
    border-color: #f28b82;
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
