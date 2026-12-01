<script lang="ts">
  // Why sessions get missed: how often each reason was picked.
  import { builtIn, markMissed, missStats, pastReasons, reasonLabel, reasonsOf, reasonsText } from '../lib/planner/missed';
  import ReasonPicker from './ReasonPicker.svelte';
  import { addDays, dayLabel } from '../lib/planner/dates';
  import type { DayPlan, MissReason } from '../lib/types';

  let {
    plans,
    today,
    title,
    onchanged,
    onreset,
    resetOn,
  }: {
    plans: DayPlan[];
    today: string;
    /** What a missed item is called. */
    title: (date: string, itemId: string) => string;
    /** A reason was changed or taken back. */
    onchanged?: () => void;
    /** Clears every reason so the tally starts from zero (asks first). */
    onreset?: () => void;
    /** The date the reasons were last reset, if ever. */
    resetOn?: string;
  } = $props();
  /** Any reason saved at all, whatever the time range shown. */
  const anyReasons = $derived(plans.some((p) => p.items.some((it) => reasonsOf(it).length > 0)));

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
  /** Busy, tired and lazy always, then your own reasons once used, most picked first. */
  const order = $derived(Object.keys(stats.counts).sort((a, b) => stats.counts[b] - stats.counts[a] || Number(builtIn(b)) - Number(builtIn(a))));
  const past = $derived(pastReasons(plans));
  const BUILT_COLOUR: Record<string, string> = { busy: '#7cb7ff', tired: '#c3a6ff', lazy: '#f28b82' };
  /** Your own reasons take the next colour along, in the order they show. */
  const OWN_COLOURS = ['#f6c177', '#8bd3a8', '#f5a3c7', '#9ccfd8', '#e0c080', '#b4b8ff'];
  const colour = (r: MissReason) => BUILT_COLOUR[r] ?? OWN_COLOURS[order.filter((x) => !builtIn(x)).indexOf(r) % OWN_COLOURS.length];
  const WHY: Record<string, string> = { busy: 'being busy', tired: 'being tired', lazy: 'feeling lazy' };
  const why = (r: MissReason) => WHY[r] ?? `"${r}"`;
  let showAll = $state(false);
  const recent = $derived(showAll ? stats.recent.slice(0, 30) : stats.recent.slice(0, 4));
  /** The recent session whose reasons are open to change. */
  let editing = $state<string | null>(null);

  async function change(date: string, itemId: string, reasons: MissReason[] | null) {
    await markMissed(date, itemId, reasons);
    editing = null;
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
      asks why: busy, tired, lazy or your own reason.
    </p>
    {#if resetOn && !anyReasons}<p class="muted small">Reasons reset: {dayLabel(resetOn, today)}.</p>{/if}
  {:else}
    <p class="lead">
      {#if stats.top}
        Most often <strong style:color={colour(stats.top)}>{builtIn(stats.top) ? reasonLabel(stats.top).toLowerCase() : stats.top}</strong>:
        {stats.counts[stats.top]} of {stats.total} missed {stats.total === 1 ? 'session' : 'sessions'}
        {stats.counts[stats.top] === 1 ? 'was' : 'were'} from {why(stats.top)}.
      {:else}
        {stats.total} missed {stats.total === 1 ? 'session' : 'sessions'}, with no one reason ahead.
      {/if}
    </p>
    <div class="bars">
      {#each order as r (r)}
        {@const n = stats.counts[r]}
        <div class="bar-row">
          <span class="name" title={reasonLabel(r)}>{reasonLabel(r)}</span>
          <span class="track"><span class="fill" style:width="{(n / stats.total) * 100}%" style:background={colour(r)}></span></span>
          <span class="mono small n">{n} · {Math.round((n / stats.total) * 100)}%</span>
        </div>
      {/each}
    </div>
    <h3 class="small muted">Recent</h3>
    <ul class="recent">
      {#each recent as m (m.date + m.item.id)}
        <li>
          <span class="grow small">{title(m.date, m.item.id)} <span class="muted">· {dayLabel(m.date, today)}</span></span>
          <span class="small reasons">{reasonsText(m.item)}</span>
          <button class="link small" onclick={() => (editing = editing === m.date + m.item.id ? null : m.date + m.item.id)}>
            {editing === m.date + m.item.id ? 'Close' : 'Change'}
          </button>
          {#if editing === m.date + m.item.id}
            <div class="edit">
              <ReasonPicker selected={reasonsOf(m.item)} {past} onsave={(rs) => change(m.date, m.item.id, rs)} />
              <button class="link small" onclick={() => change(m.date, m.item.id, null)}>Not missed after all</button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    {#if stats.recent.length > 4}
      <button class="link small" onclick={() => (showAll = !showAll)}>{showAll ? 'Show fewer' : `Show all ${stats.recent.length}`}</button>
    {/if}
  {/if}
  {#if onreset && anyReasons}
    <button class="link small reset" onclick={onreset}>Reset reasons and start fresh</button>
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
    grid-template-columns: minmax(48px, 120px) 1fr auto;
    align-items: center;
    gap: 10px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .reasons {
    color: var(--warn);
  }
  .edit {
    flex: 1 1 100%;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--warn) 7%, transparent);
  }
  .reset {
    color: var(--muted, #999);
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
