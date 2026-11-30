<script lang="ts">
  import type { LiveScoreBoard } from '../../../lib/api/LiveScoresApi';
  export let board: LiveScoreBoard;
  export let teamChallenges = false;
  export let eventName = '';
  export let publicLink = '';
  export let busy = false;
  export let canEdit = true;
  export let undoAvailable = false;
  export let onScore: (participant: number, delta: number, playerId?: string) => void;
  export let onAction: (action: 'start' | 'finish' | 'undo') => void;
  export let onEdit: () => void;
  export let onRemoveTeam: (() => void) | undefined = undefined;
  let selected = 0;
  let expanded: number | null = null;
  let playerId: string | undefined;
  let rosterRevision = board.rosterRevision;
  $: if (rosterRevision !== board.rosterRevision) {
    rosterRevision = board.rosterRevision;
    selected = 0;
    expanded = null;
    playerId = undefined;
  }
  $: roster = board.players?.[selected] || [];
  $: selectedPlayer = roster.find(p => p.id === playerId);
  $: bucket = selectedPlayer ? selectedPlayer.points : board.scores[selected] - roster.reduce((sum, p) => sum + p.points, 0);
  let confirmingFinish = false;
  let copiedLink = '';
  let fallbackLink = '';

  async function copyPublicLink() {
    const link = publicLink;
    try {
      await navigator.clipboard.writeText(link);
      copiedLink = link;
      fallbackLink = '';
    } catch {
      fallbackLink = link;
      copiedLink = '';
    }
  }
  $: if (selected >= board.names.length) selected = 0;
  $: live = board.status === 'live';
  $: boardLabel = board.division ? `${board.title} · ${board.division}` : board.title;
</script>
<article class="score-control" aria-label={boardLabel}>
  <header>
    <div>
      <span class:score-is-live={live} class="score-status">{live ? '● Live' : board.status === 'draft' ? 'Ready' : 'Final'}</span>
      <dl class="score-board-path">
        <div><dt>Division</dt><dd>{board.division || 'Unassigned'}</dd></div>
      </dl>
      <h2>{eventName || board.title}</h2>
    </div>
    <button class="score-icon" type="button" aria-label={`Edit ${boardLabel}`} disabled={busy || !canEdit} on:click={onEdit}>✎</button>
  </header>
  {#if canEdit}
    {#if publicLink}
      <button type="button" class="score-text-button" on:click={copyPublicLink}>Copy public link</button>
      {#if copiedLink === publicLink}<span class="score-text-button" role="status">Link copied</span>{/if}
      {#if fallbackLink === publicLink}
        <input aria-label="Public score link" class="crm-ui-input" readonly value={publicLink} on:focus={(event) => event.currentTarget.select()}>
      {/if}
    {/if}
  {/if}
  <div class="score-team-heading">
    <h3>Teams and scores</h3>
    {#if canEdit && onRemoveTeam && board.names.length > 1}
      <button type="button" class="score-text-button" disabled={busy} on:click={onRemoveTeam}>Remove team</button>
    {/if}
  </div>
  <div class="score-teams" role="group" aria-label="Scoring team">
    {#each board.names as name, i}
      <button type="button" class:selected={selected === i && board.status !== 'final'} aria-pressed={board.status === 'final' ? undefined : selected === i} aria-label={board.status === 'final' ? `${name}, ${board.scores[i]} points` : `Select ${name}`} disabled={busy || !canEdit || board.status === 'final'} aria-expanded={teamChallenges ? undefined : expanded === i} on:click={() => { selected = i; playerId = undefined; if (!teamChallenges) expanded = expanded === i ? null : i; }}>
        <span class="score-badge" aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span><span class="score-team-name">{name}</span><strong>{board.scores[i]}</strong>
      </button>
      {#if !teamChallenges && expanded === i}
        <div class="score-player-list">
          {#each board.players?.[i] || [] as player (player.id)}
            <button type="button" class:selected={playerId === player.id} aria-pressed={playerId === player.id} disabled={busy || !canEdit || !live} on:click={() => { selected = i; playerId = player.id; }}><span class="score-team-name">{player.name}</span><strong>{player.points}</strong></button>
          {/each}
        </div>
      {/if}
    {/each}
  </div>
  {#if canEdit}
    {#if live}
      <div class="score-additions" role="group" aria-label={`Add points to ${board.names[selected]}`}>
        <button type="button" class="score-minus" aria-label="Subtract 1 point" disabled={busy || bucket <= 0} on:click={() => onScore(selected, -1, playerId)}>−</button>
        <button type="button" class="score-plus-one" aria-label="Add 1 point" disabled={busy} on:click={() => onScore(selected, 1, playerId)}>+1</button>
        <button type="button" class="score-plus-two" aria-label="Add 2 points" disabled={busy} on:click={() => onScore(selected, 2, playerId)}>+2</button>
        <button type="button" class="score-plus-three" aria-label="Add 3 points" disabled={busy} on:click={() => onScore(selected, 3, playerId)}>+3</button>
      </div>
      <footer><button type="button" class="score-text-button" disabled={busy || !undoAvailable} on:click={() => onAction('undo')}>↶ Undo</button><button type="button" class="score-text-button" disabled={busy} on:click={() => confirmingFinish = !confirmingFinish}>Finish</button></footer>
      {#if confirmingFinish}<div class="score-finish"><strong>End game?</strong><button type="button" class="crm-ui-button-secondary" disabled={busy} on:click={() => confirmingFinish = false}>Keep live</button><button type="button" class="crm-ui-button-primary" disabled={busy} on:click={() => onAction('finish')}>End game</button></div>{/if}
    {:else if board.status === 'draft'}
      <button type="button" class="crm-ui-button-primary score-start" disabled={busy} on:click={() => onAction('start')}>● Start live</button>
    {/if}
  {/if}
</article>
