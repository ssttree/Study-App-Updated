<script lang="ts">
  // Why sessions get missed: how often each reason was picked.
  import { MISS_LABEL, MISS_REASONS, markMissed, missStats } from '../lib/planner/missed';
  import { addDays, dayLabel } from '../lib/planner/dates';
  import type { DayPlan, MissReason } from '../lib/types';

  let {
    plans,
    today,
    title,
    onchanged,
  }: {
    plans: DayPlan[];
    today: string;
    /** What a missed item is called. */
    title: (date: string, itemId: string) => string;
    /** A reason was changed or taken back. */
    onchanged?: () => void;
  } = $props();

  const RANGES = [
    { id: '4w', label: '4 weeks', days: 28 },
    { id: 'term', label: '10 weeks', days: 70 },
    { id: 'all', label: 'All time', days: 0 },
  ] as const;
  let range = $state<(typeof RANGES)[number]['id']>('all');
  const since = $derived.by(() => {
    const r = RANGES.find((x) => x.id === range)!;
    return r.days ? addDays(today, -r.days) : undefined;
  });
  const stats = $derived(missStats(plans, since));
  const order = $derived(MISS_REASONS.map((r) => r.id).sort((a, b) => stats.counts[b] - stats.counts[a]));
  const COLOUR: Record<MissReason, string> = { busy: '#7cb7ff', tired: '#c3a6ff', lazy: '#f28b82' };
  const WHY: Record<MissReason, string> = { busy: 'being busy', tired: 'being tired', lazy: 'feeling lazy' };
  let showAll = $state(false);
  const recent = $derived(showAll ? stats.recent.slice(0, 30) : stats.recent.slice(0, 4));

  async function change(date: string, itemId: string, e: Event) {
    const v = (e.currentTarget as HTMLSelectElement).value;
    await markMissed(date, itemId, v === 'undo' ? null : (v as MissReason));
    onchanged?.();
  }
</script>

<section class="panel misses" aria-label="Why sessions get missed">
  <div class="head">
    <h2>Missed sessions</h2>
    <div class="seg" role="group" aria-label="Time range">
      {#each RANGES as r (r.id)}
        <button class:on={range === r.id} aria-pressed={range === r.id} onclick={() => (range = r.id)}>{r.label}</button>
      {/each}
    </div>
  </div>
  {#if stats.total === 0}
    <p class="muted small">
      Nothing missed {range === 'all' ? 'yet' : 'in this time'}. When a session's time goes by without a tick, the planner
      asks why: busy, tired or lazy.
    </p>
  {:else}
    <p class="lead">
      {#if stats.top}
        Most often <strong style:color={COLOUR[stats.top]}>{MISS_LABEL[stats.top].toLowerCase()}</strong>:
        {stats.counts[stats.top]} of {stats.total} missed {stats.total === 1 ? 'session' : 'sessions'} were from {WHY[stats.top]}.
      {:else}
        {stats.total} missed {stats.total === 1 ? 'session' : 'sessions'}, with no one reason ahead.
      {/if}
    </p>
    <div class="bars">
      {#each order as r (r)}
        {@const n = stats.counts[r]}
        <div class="bar-row">
          <span class="name">{MISS_LABEL[r]}</span>
          <span class="track"><span class="fill" style:width="{(n / stats.total) * 100}%" style:background={COLOUR[r]}></span></span>
          <span class="mono small n">{n} · {Math.round((n / stats.total) * 100)}%</span>
        </div>
      {/each}
    </div>
    <h3 class="small muted">Recent</h3>
    <ul class="recent">
      {#each recent as m (m.date + m.item.id)}
        <li>
          <span class="grow small">{title(m.date, m.item.id)} <span class="muted">· {dayLabel(m.date, today)}</span></span>
          <select class="why" aria-label="Why" value={m.item.missed} onchange={(e) => change(m.date, m.item.id, e)}>
            {#each MISS_REASONS as r (r.id)}<option value={r.id}>{r.label}</option>{/each}
            <option value="undo">Not missed</option>
          </select>
        </li>
      {/each}
    </ul>
    {#if stats.recent.length > 4}
      <button class="link small" onclick={() => (showAll = !showAll)}>{showAll ? 'Show fewer' : `Show all ${stats.recent.length}`}</button>
    {/if}
  {/if}
</section>

<style>
  .misses {
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  h2 {
    margin: 0;
    font-size: 18px;
  }
  h3 {
    margin: 4px 0 0;
    font-weight: 500;
  }
  .lead {
    margin: 0;
  }
  .seg {
    display: flex;
    gap: 2px;
  }
  .seg button {
    background: none;
    border: 1px solid var(--line, #333);
    color: inherit;
    border-radius: 14px;
    padding: 3px 9px;
    font-size: 12px;
    cursor: pointer;
  }
  .seg button.on {
    background: var(--accent);
    border-color: var(--accent);
    color: #111;
  }
  .bars {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .bar-row {
    display: grid;
    grid-template-columns: 48px 1fr auto;
    align-items: center;
    gap: 10px;
  }
  .track {
    height: 10px;
    border-radius: 5px;
    background: color-mix(in srgb, currentColor 10%, transparent);
    overflow: hidden;
  }
  .fill {
    display: block;
    height: 100%;
    border-radius: 5px;
  }
  .n {
    min-width: 64px;
    text-align: right;
  }
  .recent {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .recent li {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  select.why {
    width: auto;
    min-height: 30px;
    padding: 2px 26px 2px 8px;
    font-size: 13px;
    border-radius: 15px;
    flex: none;
  }
  .grow {
    flex: 1;
  }
  .link {
    align-self: flex-start;
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    text-decoration: underline;
  }
</style>
