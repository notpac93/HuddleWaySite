<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { tenantIdStore } from '../../../lib/authStore';
  import { liveScoreRosterApi, type ScoreRosterCandidate, type ScoreRosterGame } from '../../../lib/api/LiveScoreRosterApi';

  export let registrationId: string;
  export let participantId: string | null;
  const tenantAtOpen = $tenantIdStore;
  let games: ScoreRosterGame[] = [];
  let selected = participantId;
  let options: ScoreRosterCandidate[] = [];
  let loading = true;
  let error = false;
  let truncated = false;
  let active = true;
  let generation = 0;
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

  function dateLabel(value: string | null) {
    const date = value && new Date(value);
    return date && !Number.isNaN(date.valueOf()) ? dateFormat.format(date) : '';
  }

  async function load() {
    if (!tenantAtOpen) return;
    const request = ++generation;
    loading = true;
    error = false;
    try {
      if (!selected) {
        const directory = await liveScoreRosterApi.page(tenantAtOpen, undefined, { registrationId });
        if (!active || request !== generation || $tenantIdStore !== tenantAtOpen) return;
        options = directory.players;
        selected = options[0]?.participantId ?? null;
      }
      if (!selected) return;
      const result = await liveScoreRosterApi.stats(tenantAtOpen, registrationId, selected);
      if (active && request === generation && $tenantIdStore === tenantAtOpen) { games = result.games; truncated = result.truncated; }
    } catch { if (active && request === generation && $tenantIdStore === tenantAtOpen) error = true; }
    finally { if (active && request === generation) loading = false; }
  }

  onMount(() => { void load(); });
  onDestroy(() => { active = false; });
</script>

{#if $tenantIdStore === tenantAtOpen}
  {#if options.length > 1}
    <label>Player <select class="crm-ui-input" bind:value={selected} on:change={load}>
      {#each options as option (option.participantId)}<option value={option.participantId}>{option.name}</option>{/each}
    </select></label>
  {/if}
  {#if loading}<p role="status">Loading stats…</p>
  {:else if error}<button type="button" class="crm-ui-link" on:click={load}>Retry stats</button>
  {:else if !selected}<p>Player identity unavailable</p>
  {:else if games.length}
    <p class="stats-summary"><strong>{games.reduce((total, game) => total + game.points, 0)}{truncated ? '+' : ''} points</strong><span>{games.length}{truncated ? '+' : ''} linked {games.length === 1 && !truncated ? 'game' : 'games'}</span></p>
    <ul class="games">{#each games as game (game.boardId)}
      <li><div><strong>{game.title}</strong><small>{[game.team, game.division, dateLabel(game.date)].filter(Boolean).join(' · ')}</small></div><strong>{game.points} pts</strong></li>
    {/each}</ul>
  {:else}<p>No linked game stats yet</p>{/if}
{/if}

<style>
  .stats-summary { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; margin: 0 0 6px; padding: 10px 12px; border-radius: 9px; background: var(--roster-tint); }
  .stats-summary strong { font-size: 20px; font-variant-numeric: tabular-nums; }
  .stats-summary span, small { color: var(--crm-muted, #52627a); font-size: 13px; }
  .games { margin: 0; padding: 0; }
  li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 0; }
  li + li { border-top: 1px solid var(--roster-line); }
  li div { min-width: 0; overflow-wrap: anywhere; }
  small { display: block; }
  li > strong { white-space: nowrap; font-size: 13px; font-variant-numeric: tabular-nums; color: var(--crm-brand-link, #003366); }
</style>
