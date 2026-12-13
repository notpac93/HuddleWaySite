<script lang="ts">
  import { flushSync, tick } from 'svelte';
  import { tenantIdStore } from '../../../lib/authStore';
  import { rosterLinkKey, type ScoreRosterCandidate } from '../../../lib/api/LiveScoreRosterApi';
  import type { LiveScorePlayer } from '../../../lib/api/LiveScoresApi';
  import Icon from '../ui/Icon.svelte';
  import ScoreRosterPicker from './ScoreRosterPicker.svelte';

  export let players: LiveScorePlayer[];
  export let team: string;
  export let gamePlayers: LiveScorePlayer[] = [];
  export let onChange: (players: LiveScorePlayer[]) => void;
  export let disabled = false;
  export let canRemoveScored = false;
  let choosing = false;
  let editing: LiveScorePlayer | null = null;
  let picker: { focusSearch: () => void } | undefined;
  let opener: HTMLButtonElement;
  let scope = '';

  $: excluded = new Set(gamePlayers.concat(players).filter(player => player.id !== editing?.id && player.rosterLink)
    .map(player => rosterLinkKey(player.rosterLink!)));
  $: if (choosing && scope !== $tenantIdStore) close();

  function open(event: MouseEvent, player: LiveScorePlayer | null = null) {
    opener = event.currentTarget as HTMLButtonElement;
    scope = $tenantIdStore;
    flushSync(() => { editing = player; choosing = true; });
    picker?.focusSearch();
  }

  function close() {
    choosing = false;
    editing = null;
    void tick().then(() => opener?.focus({ preventScroll: true }));
  }

  function link(player: ScoreRosterCandidate) {
    const rosterLink = { registrationId: player.registrationId, participantId: player.participantId };
    if (editing) onChange(players.map(row => row.id === editing?.id ? { ...row, rosterLink } : row));
    else onChange([...players, { id: crypto.randomUUID(), name: player.displayName, points: 0, rosterLink }]);
    close();
  }

  function guest(name: string) {
    onChange([...players, { id: crypto.randomUUID(), name, points: 0 }]);
    close();
  }
</script>

<div class="score-team-players">
  {#each players as player, index (player.id)}
    <div class="player" class:linked={Boolean(player.rosterLink)}>
      {#if player.rosterLink}<button type="button" class="score-icon link-status" aria-label={`Linked to roster. Change link for ${player.name}`} {disabled} on:click={event => open(event, player)}><Icon name="link" size={16} /></button>{/if}
      <input class="score-inline-name" aria-label={`${team || 'Team'} player ${index + 1} public name`} required maxlength="40" value={player.name} {disabled}
        on:input={event => onChange(players.map(row => row.id === player.id ? { ...row, name: event.currentTarget.value } : row))} />
      {#if !player.rosterLink}<button type="button" class="score-icon" aria-label={`Link ${player.name} to roster`} {disabled} on:click={event => open(event, player)}><Icon name="link" size={16} /></button>{/if}
      <button type="button" class="score-icon" aria-label={`Remove player ${player.name}`} disabled={disabled || (!canRemoveScored && player.points > 0)} on:click={() => onChange(players.filter(row => row.id !== player.id))}><Icon name="close" size={16} /></button>
    </div>
  {/each}
  <button type="button" class="score-player-toggle" aria-haspopup="dialog" disabled={disabled || players.length >= 50} on:click={open}><Icon name="plus" size={16} /> Add player</button>
</div>

{#if choosing}
  <ScoreRosterPicker bind:this={picker} tenantId={scope} {team} {excluded} rosterOnly={editing !== null} onSelect={link} onGuest={guest} onClose={close} />
{/if}

<style>
  .score-team-players { display: grid; gap: 6px; margin-top: 8px; }
  .player { display: flex; align-items: center; gap: 5px; border-radius: 8px; padding-inline: 7px; }
  .player input { flex: 1; min-width: 0; }
  .player button { min-width: 34px; min-height: 40px; }
  .linked { background: #e5f5eb; color: #134b30; box-shadow: inset 2px 0 #278752; }
  .link-status { display: inline-flex; color: #17613a; }
  .score-player-toggle { display: inline-flex; gap: 5px; align-items: center; justify-self: start; min-height: 40px; color: var(--crm-brand-link, #003366); }
</style>
