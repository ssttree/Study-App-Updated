<script lang="ts">
  // Why a session was missed: tap one or more reasons, or write your own.
  // Reasons you wrote before come up as buttons and as you type, so you can
  // pick the same ones again and they add up in the stats.
  import { cleanReasons, MISS_REASONS, reasonLabel } from '../lib/planner/missed';
  import type { MissReason } from '../lib/types';
  import { missColour } from '../lib/colours.svelte';

  let {
    selected = [],
    past = [],
    busy = false,
    saveLabel = 'Save',
    onsave,
  }: {
    /** Reasons already picked. */
    selected?: MissReason[];
    /** Your own reasons from before, most used first. */
    past?: MissReason[];
    busy?: boolean;
    saveLabel?: string;
    onsave: (reasons: MissReason[]) => void;
  } = $props();

  /** How many of your own reasons get a button; the rest come up as you type. */
  const QUICK = 6;
  // svelte-ignore state_referenced_locally
  let picked = $state<MissReason[]>([...selected]);
  let typed = $state('');
  const listId = `reasons-${Math.random().toString(36).slice(2, 8)}`;

  const isOn = (r: MissReason) => picked.some((x) => x.toLowerCase() === r.toLowerCase());
  /** Buttons: busy, tired, lazy, your usual ones, and anything you just wrote. */
  const buttons = $derived(cleanReasons([...MISS_REASONS.map((r) => r.id), ...past.slice(0, QUICK), ...picked]));
  /** Suggestions as you type: your past reasons not picked yet. */
  const own = $derived(past.filter((x) => !MISS_REASONS.some((m) => m.id === x)));
  const colourOf = (r: MissReason) => missColour(r, own.indexOf(r));
  const suggest = $derived(past.filter((r) => !isOn(r)));

  function toggle(r: MissReason) {
    picked = isOn(r) ? picked.filter((x) => x.toLowerCase() !== r.toLowerCase()) : [...picked, r];
  }
  function addTyped() {
    const t = typed.trim();
    if (!t) return;
    // Typed the same as a past reason in another case: use the one you wrote before.
    const match = past.find((p) => p.toLowerCase() === t.toLowerCase()) ?? t;
    if (!isOn(match)) picked = [...picked, match];
    typed = '';
  }
  const hint = (r: MissReason) => MISS_REASONS.find((x) => x.id === r)?.hint ?? 'One of your own reasons';
</script>

<div class="picker">
  <div class="chips" role="group" aria-label="Reasons">
    {#each buttons as r (r)}
      <button type="button" class="btn small reason" style:--rc={colourOf(r)} class:on={isOn(r)} aria-pressed={isOn(r)} title={hint(r)} disabled={busy} onclick={() => toggle(r)}>
        {reasonLabel(r)}
      </button>
    {/each}
  </div>
  <div class="own">
    <input
      type="text"
      list={listId}
      placeholder="Another reason, e.g. sick, forgot, soccer ran late"
      aria-label="Your own reason"
      bind:value={typed}
      disabled={busy}
      onkeydown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addTyped();
        }
      }}
      onchange={() => {
        // Picking one from the list adds it straight away.
        if (past.some((p) => p === typed)) addTyped();
      }}
    />
    <datalist id={listId}>{#each suggest as r (r)}<option value={r}></option>{/each}</datalist>
    <button type="button" class="btn small" disabled={busy || !typed.trim()} onclick={addTyped}>Add</button>
    <button type="button" class="btn small primary" disabled={busy || (!picked.length && !typed.trim())} onclick={() => {
      addTyped();
      onsave(cleanReasons(picked));
    }}>{saveLabel}</button>
  </div>
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .chips,
  .own {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .own input {
    flex: 1 1 220px;
    min-height: 32px;
    padding: 4px 10px;
    font-size: 13px;
  }
  .reason.on {
    background: color-mix(in srgb, var(--rc, var(--accent)) 22%, transparent);
    border-color: var(--rc, var(--accent));
    color: var(--text);
  }
  .reason {
    border-color: var(--rc);
  }
</style>
