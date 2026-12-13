<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { modalFocus } from '../../../lib/ui/modalFocus';
  import { scoreModalViewport } from '../../../lib/ui/scoreModalViewport';
  import { liveScoreRosterApi, rankRoster, rosterLinkKey, type ScoreRosterCandidate } from '../../../lib/api/LiveScoreRosterApi';
  import Icon from '../ui/Icon.svelte';

  export let tenantId: string;
  export let team: string;
  export let excluded: Set<string>;
  export let rosterOnly = false;
  export let onSelect: (player: ScoreRosterCandidate) => void;
  export let onGuest: (name: string) => void;
  export let onClose: () => void;

  let search: HTMLInputElement;
  let results: HTMLDivElement;
  let query = '';
  let players: ScoreRosterCandidate[] = [];
  let loading = true;
  let error = false;
  let guest = false;
  let limit = 70;
  let active = true;
  let next: string | undefined;
  let loadingSuggestions = Boolean(team.trim());
  const visited = new Set<string>();

  export function focusSearch() { search?.focus({ preventScroll: true }); }

  function include(found: ScoreRosterCandidate[]) {
    players = [...new Map([...players, ...found].map(player => [rosterLinkKey(player), player])).values()];
  }

  async function loadSuggestions() {
    if (!loadingSuggestions) return;
    try {
      const suggestions = await liveScoreRosterApi.page(tenantId, undefined, { teamName: team });
      if (active) include(suggestions.players);
    } catch { /* The full roster supplies matches if the team lookup is unavailable. */ }
    finally { if (active) loadingSuggestions = false; }
  }

  async function load() {
    loading = true;
    error = false;
    try {
      do {
        const page = await liveScoreRosterApi.page(tenantId, next);
        if (!active) return;
        include(page.players);
        next = page.next ?? undefined;
        if (next && visited.has(next)) throw new Error('Roster unavailable');
        if (next) visited.add(next);
      } while (next && active);
    } catch { if (active) error = true; }
    finally { if (active) loading = false; }
  }

  function lift(node: HTMLElement) {
    const host = node.closest('.crm-ui-shell-root') || document.body;
    const editor = node.closest<HTMLElement>('.score-game-editor');
    const wasInert = editor?.inert ?? false;
    host.append(node);
    if (editor) editor.inert = true;
    return {
      destroy() {
        node.remove();
        if (editor) editor.inert = wasInert;
      },
    };
  }

  function editQuery() {
    limit = 70;
    if (results) results.scrollTop = 0;
  }

  function addGuest() {
    const name = query.trim();
    if (name && name.length <= 40) onGuest(name);
  }

  $: ranked = rankRoster(players, team, query, excluded);
  onMount(() => { void loadSuggestions(); void load(); });
  onDestroy(() => { active = false; });
</script>

<div class="picker-overlay crm-modal-scrim" role="presentation" use:lift use:scoreModalViewport on:click|self={onClose}>
  <div class="picker" role="dialog" aria-modal="true" aria-label={guest ? 'Guest player' : 'Link player'} tabindex="-1"
    use:modalFocus={{ onEscape: onClose, initialFocusSelector: 'input' }}>
    <div class="picker-header">
      <header><h3>{guest ? 'Guest player' : 'Link player'}</h3><button class="score-icon" type="button" aria-label="Close player picker" on:click={onClose}><Icon name="close" size={20} /></button></header>
      <div class="picker-input">
        {#if !guest}<Icon name="search" size={20} />{/if}
        <input bind:this={search} bind:value={query} type={guest ? 'text' : 'search'} enterkeyhint={guest ? 'done' : 'search'}
          aria-label={guest ? 'Public player name' : 'Search roster'} placeholder={guest ? 'Public player name' : 'Search roster'}
          maxlength={guest ? 40 : 120} on:input={editQuery}
          on:keydown={event => {
            if (event.key !== 'Enter' || event.isComposing) return;
            event.preventDefault();
            if (guest) addGuest();
          }} />
      </div>
    </div>
    {#if guest}
      <footer><button type="button" class="crm-ui-button-secondary" on:click={() => { guest = false; focusSearch(); }}>Roster</button><button type="button" class="crm-ui-button-primary" disabled={!query.trim() || query.trim().length > 40} on:click={addGuest}>Add guest</button></footer>
    {:else}
      <div class="picker-results" bind:this={results}>
        {#if ranked.suggested.length}
          <h4>Suggested</h4>
          {#each ranked.suggested.slice(0, limit) as player (rosterLinkKey(player))}{@render option(player)}{/each}
        {/if}
        {#if ranked.others.length}
          <h4>{ranked.suggested.length ? 'Other players' : 'Players'}</h4>
          {#each ranked.others.slice(0, limit) as player (rosterLinkKey(player))}{@render option(player)}{/each}
        {/if}
        {#if ranked.suggested.length > limit || ranked.others.length > limit}
          <button type="button" class="more" on:click={() => limit += 70}>More players</button>
        {/if}
        {#if loading || loadingSuggestions}<p role="status">Loading players…</p>{:else if error}<button type="button" class="more" on:click={load}>Retry roster</button>{:else if !ranked.suggested.length && !ranked.others.length}<p role="status">No players found</p>{/if}
      </div>
      {#if !rosterOnly}<footer><button type="button" class="crm-ui-button-secondary" on:click={() => { guest = true; query = query.slice(0, 40); focusSearch(); }}>Guest player</button></footer>{/if}
    {/if}
  </div>
</div>

{#snippet option(player: ScoreRosterCandidate)}
  <button type="button" class="picker-player" on:click={() => onSelect(player)}>
    <span><strong>{player.name}</strong>{#if player.teamNames.length}<small>{player.teamNames.join(' · ')}</small>{/if}</span>
    <span class="link-symbol" aria-hidden="true"><Icon name="link" size={16} /></span>
  </button>
{/snippet}

<style>
  .picker-overlay { position: fixed; z-index: calc(var(--score-editor-layer, 200) + 1); inset: var(--score-modal-top, 0px) 0 auto; height: var(--score-modal-height, 100dvh); display: flex; align-items: center; justify-content: center; padding: 12px; }
  .picker { width: min(100%, 440px); max-height: min(630px, 100%); display: flex; flex-direction: column; overflow: hidden; border-radius: 18px; border: 1px solid var(--crm-border, #cbd5e1); background: var(--crm-surface, white); color: var(--crm-text, #172033); }
  .picker-header, footer { flex: 0 0 auto; padding: 10px 14px; }
  header, footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  h3 { font-weight: 700; }
  .picker-header header button { min-width: 44px; min-height: 44px; }
  .picker-input { display: flex; align-items: center; gap: 8px; padding-inline: 10px; border: 1px solid var(--crm-border, #cbd5e1); border-radius: 10px; }
  .picker-input:focus-within { outline: 2px solid var(--crm-brand-focus, #003366); }
  .picker-input input { min-width: 0; width: 100%; min-height: 44px; padding-block: 5px; outline: none; font-size: 16px; }
  .picker-results { min-height: 0; overflow: auto; overscroll-behavior: contain; }
  .picker-results h4, .picker-results p { padding: 8px 14px; color: var(--crm-muted, #52627a); font-size: 13px; }
  .picker-player, .more { min-height: 47px; padding: 7px 14px; width: 100%; display: flex; align-items: center; justify-content: space-between; text-align: start; gap: 10px; border-top: 1px solid var(--crm-border, #dbe4ef); }
  .picker-player:hover, .more:hover { background: var(--crm-brand-surface, #eef4fa); }
  .picker-player strong, .picker-player small { display: block; overflow-wrap: anywhere; }
  .picker-player small { color: var(--crm-muted, #52627a); }
  .link-symbol { color: var(--crm-brand-link, #003366); }
  footer { justify-content: flex-end; border-top: 1px solid var(--crm-border, #dbe4ef); }
  @media (max-width: 767px) { .picker-overlay { align-items: flex-start; } }
</style>
