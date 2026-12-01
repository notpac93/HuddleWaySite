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
  export let group: GameDivisionDraft;
  export let index: number;
  export let busy: boolean;
  export let requiredName: boolean;
  export let scoreLabel: string;
  export let showPlayers: boolean;
  export let incoming: { teamId: string; sourceId: string; label: string }[];
  export let onMove: (teamId: string, sourceId: string) => void;
  export let onRemoveDivision: (() => void) | undefined = undefined;

  $: limit = group.board?.importedFromCsv ? 500 : 8;
  $: heading = `Teams in ${group.name.trim() || 'this division'}`;
  let removal = '';
  let choosingTeam = false;

  function addTeam() {
    group.teams = [...group.teams, newDivisionTeam()];
  }

  function addPlayer(team: DivisionTeamDraft) {
    team.players.push({ id: crypto.randomUUID(), name: '', points: 0 });
    group = group;
  }
</script>

<section class="score-edit-division" aria-labelledby={'roster-' + group.id}>
  <div class="score-division-field">
    <label>Division {index + 1}<input required={requiredName} maxlength="80" placeholder="Division name" bind:value={group.name} disabled={busy} /></label>
    {#if onRemoveDivision}<button type="button" class="score-icon" aria-label={`Remove division ${index + 1}`} disabled={busy} on:click={onRemoveDivision}>×</button>{/if}
  </div>
  <h3 id={'roster-' + group.id}>{heading}</h3>
  {#if !group.teams.length}<p class="score-unassigned-teams">No teams assigned</p>{/if}
  {#each group.teams as team, i (team.id)}
    <div class="score-edit-team">
      <div class="score-name-grid">
        <label>Team {i + 1}<input required maxlength={limit === 500 ? 160 : 40} bind:value={team.name} disabled={busy} /></label>
        <label>{scoreLabel}<input type="number" inputmode="numeric" min="0" max="999999" step="1" bind:value={team.score} disabled={busy} /></label>
      </div>
      {#if showPlayers}
        {#each team.players as player (player.id)}<label>Public player name<input required maxlength="40" bind:value={player.name} disabled={busy} /></label>{/each}
      {/if}
      <div class="score-edit-team-actions">
        {#if showPlayers}<button type="button" class="score-text-button" disabled={busy || team.players.length >= 50} on:click={() => addPlayer(team)}>+ Player</button>{/if}
        <button type="button" class="score-text-button" disabled={busy || (!!group.board && group.teams.length <= 1)} aria-label={`Remove ${team.name || `team ${i + 1}`}`} on:click={() => removal = team.id}>Remove</button>
      </div>
      {#if removal === team.id}
        <div class="score-finish"><strong>Remove {team.name || 'this team'} and its score?</strong>
          <button type="button" class="crm-ui-button-secondary" disabled={busy} on:click={() => removal = ''}>Keep team</button>
          <button type="button" class="crm-ui-button-primary" disabled={busy} on:click={() => { group.teams = group.teams.filter(item => item.id !== team.id); removal = ''; }}>Remove team</button>
        </div>
      {/if}
    </div>
  {/each}
  <div class="score-edit-team-actions">
    <button type="button" class="crm-ui-button-secondary" disabled={busy || group.teams.length >= limit} on:click={addTeam}>+ Add team</button>
    {#if incoming.length > 0}<button type="button" class="score-text-button" aria-expanded={choosingTeam} disabled={busy || group.teams.length >= limit} on:click={() => choosingTeam = !choosingTeam}>Move team here</button>{/if}
  </div>
  {#if choosingTeam && incoming.length > 0}
    <label>Team to move<select value="" disabled={busy} on:change={event => {
      const choice = incoming.find(item => item.teamId === event.currentTarget.value);
      if (choice) { onMove(choice.teamId, choice.sourceId); choosingTeam = false; }
    }}>
      <option value="">Choose a team</option>
      {#each incoming as option (option.teamId)}<option value={option.teamId}>{option.label}</option>{/each}
    </select></label>
  {/if}
</section>
