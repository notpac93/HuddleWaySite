<script context="module" lang="ts">
  import type { LiveScoreBoard } from '../../../lib/api/LiveScoresApi';

  export type DivisionTeamDraft = {
    id: string;
    name: string;
    score?: number;
    players: NonNullable<LiveScoreBoard['players']>[number];
    origin?: { boardId: string; participant: number };
  };

  export type GameDivisionDraft = {
    id: string;
    name: string;
    board?: LiveScoreBoard;
    teams: DivisionTeamDraft[];
  };

  export function newDivisionTeam(): DivisionTeamDraft {
    return { id: crypto.randomUUID(), name: '', players: [] };
  }

  export function makeGameDivision(name: string, board?: LiveScoreBoard): GameDivisionDraft {
    return {
      id: crypto.randomUUID(), name, board,
      teams: board?.names.map((teamName, i) => ({
        id: crypto.randomUUID(), name: teamName, score: board.scores[i],
        players: (board.players?.[i] || []).map(player => ({ ...player })),
        origin: { boardId: board.id, participant: i },
      })) || [],
    };
  }
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { scoreBoardTeamLimit } from '../../../lib/api/LiveScoresApi';

  export let group: GameDivisionDraft;
  export let index: number;
  export let busy: boolean;
  export let requiredName: boolean;
  export let scoreLabel: string;
  export let showPlayers: boolean;
  export let onRemoveDivision: (() => void) | undefined = undefined;

  $: limit = scoreBoardTeamLimit(group.board);

  async function addTeam() {
    const team = newDivisionTeam();
    group.teams = [...group.teams, team];
    await tick();
    document.getElementById(`score-team-${team.id}`)?.focus();
  }

  function addPlayer(team: DivisionTeamDraft, field: HTMLInputElement) {
    const name = field.value.trim();
    if (name && team.players.length < 50) {
      team.players = [...team.players, { id: crypto.randomUUID(), name, points: 0 }];
      group = group;
    }
    field.value = '';
  }

  function removePlayer(team: DivisionTeamDraft, id: string) {
    team.players = team.players.filter(player => player.id !== id);
    group = group;
  }
</script>

<section class="score-edit-division" aria-label={group.name.trim() || 'Division roster'}>
  <div class="score-division-field">
    <h3><span class="sr-only">{group.name.trim() || 'Division name'}</span><input class="score-inline-name score-division-title" aria-label="Division name" required={requiredName} maxlength="80" placeholder="Division name" bind:value={group.name} disabled={busy} on:keydown={event => {
      if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
    }} /></h3>
    {#if onRemoveDivision}<button type="button" class="score-icon" aria-label={`Remove division ${index + 1}`} disabled={busy} on:click={onRemoveDivision}>×</button>{/if}
  </div>
  {#if !group.teams.length}<p class="score-unassigned-teams">No teams assigned</p>{/if}
  {#each group.teams as team, i (team.id)}
    <section class="score-edit-team" aria-label={team.name.trim() || `Team ${i + 1}`}>
      <div class="score-edit-team-fields">
        <h4><span class="sr-only">{team.name.trim() || 'Team name'}</span><input id={`score-team-${team.id}`} class="score-inline-name score-team-title" aria-label="Team name" placeholder="Team name" required maxlength={group.board?.importedFromCsv ? 160 : 40} bind:value={team.name} disabled={busy} /></h4>
        <label>{scoreLabel}<input type="number" inputmode="numeric" min="0" max="999999" step="1" bind:value={team.score} disabled={busy} /></label>
        <button type="button" class="score-icon score-roster-remove" disabled={busy || (!!group.board && group.teams.length <= 1)} aria-label={`Remove ${team.name || `team ${i + 1}`}`} title="Remove team" on:click={() => group.teams = group.teams.filter(item => item.id !== team.id)}>×</button>
      </div>
      {#if showPlayers}
        {#each team.players as player, playerIndex (player.id)}
          <div class="score-edit-player">
            <input class="score-inline-name" aria-label={`Player ${playerIndex + 1} name`} required maxlength="40" bind:value={player.name} disabled={busy} />
            {#if !player.points}<button type="button" class="score-icon score-roster-remove" aria-label={`Remove player ${player.name}`} disabled={busy} on:click={() => removePlayer(team, player.id)}>×</button>{/if}
          </div>
        {/each}
        {#if team.players.length < 50}
          <input class="score-inline-name score-add-player" aria-label="Add player name (optional)" placeholder="Add player name (optional)" maxlength="40" disabled={busy}
            on:change={event => addPlayer(team, event.currentTarget)}
            on:keydown={event => { if (event.key === 'Enter') { event.preventDefault(); addPlayer(team, event.currentTarget); } }} />
        {/if}
      {/if}
    </section>
  {/each}
  <button type="button" class="crm-ui-button-secondary score-add-team" disabled={busy || group.teams.length >= limit} on:click={addTeam}>+ Add team</button>
  {#if group.teams.length >= limit}<p role="status" class="score-unassigned-teams">This division has reached its limit of {limit} teams.</p>{/if}
</section>
