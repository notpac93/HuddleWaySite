<script context="module" lang="ts">
  import type { LiveScoreBoard } from '../../../lib/api/LiveScoresApi';
  import type { ScoringDivision } from '../../../lib/api/ScoreEventsApi';

  export type DivisionTeamDraft = {
    id: string;
    name: string;
    score?: number;
    players: NonNullable<LiveScoreBoard['players']>[number];
    origin?: { boardId: string; participant: number };
    resultId?: string;
  };

  export type GameDivisionDraft = {
    id: string;
    name: string;
    board?: LiveScoreBoard;
    teams: DivisionTeamDraft[];
    result?: ScoringDivision;
    challenges: DivisionChallengeDraft[];
  };
  export type DivisionChallengeDraft = {
    id: string;
    name: string;
    previousName?: string;
    scores: Record<string, number | undefined>;
  };

  const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

  export function newDivisionTeam(): DivisionTeamDraft {
    return { id: crypto.randomUUID(), name: '', players: [] };
  }

  export function makeGameDivision(name: string, board?: LiveScoreBoard, result?: ScoringDivision): GameDivisionDraft {
    const teams: DivisionTeamDraft[] = (board?.names ?? []).map((teamName, i) => ({
      id: crypto.randomUUID(), name: teamName, score: board?.scores[i],
      players: (board?.players?.[i] || []).map(player => ({ ...player })),
      origin: { boardId: board!.id, participant: i },
    }));
    const challenges = new Map<string, DivisionChallengeDraft>();
    for (const member of result?.teams ?? []) {
      let team = teams.find(item => nameKey(item.name) === nameKey(member.name));
      if (!team) {
        team = { ...newDivisionTeam(), name: member.name, score: member.score ?? undefined };
        teams.push(team);
      }
      team.resultId = member.id;
      for (const entry of member.challenges) {
        const key = nameKey(entry.name);
        let challenge = challenges.get(key);
        if (!challenge) {
          challenge = { id: crypto.randomUUID(), name: entry.name, previousName: entry.name, scores: {} };
          challenges.set(key, challenge);
        }
        challenge.scores[team.id] = entry.score ?? undefined;
      }
    }
    return {
      id: crypto.randomUUID(), name, board, result, teams, challenges: [...challenges.values()],
    };
  }
</script>

<script lang="ts">
  import { scoreBoardTeamLimit } from '../../../lib/api/LiveScoresApi';

  export let group: GameDivisionDraft;
  export let index: number;
  export let busy: boolean;
  export let requiredName: boolean;
  export let scoreLabel: string;
  export let showPlayers: boolean;
  export let editDivisionName = false;
  export let resultOnly = false;
  export let onRemoveDivision: (() => void) | undefined = undefined;

  $: limit = resultOnly ? 500 : scoreBoardTeamLimit(group.board);
  $: showOverall = !group.challenges.length || group.board?.status === 'live'
    || group.board?.scores.some(score => score !== 0)
    || group.teams.some(team => Boolean(team.score) || team.players.length)
    || group.result?.teams.some(team => team.score != null);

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
  {#if editDivisionName || !group.challenges.length}
  <div class="score-division-field">
    <h3><span class="sr-only">{group.name.trim() || 'Division name'}</span><input class="score-inline-name score-division-title" aria-label="Division name" required={requiredName} maxlength="80" placeholder="Division name" bind:value={group.name} disabled={busy} on:keydown={event => {
      if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
    }} /></h3>
    {#if onRemoveDivision}<button type="button" class="score-icon" aria-label={`Remove division ${index + 1}`} disabled={busy} on:click={onRemoveDivision}>×</button>{/if}
  </div>
  {/if}
  {#if !group.teams.length}<p class="score-unassigned-teams">No teams assigned</p>{/if}
  {#if showOverall}
    <section class="score-challenge-section" aria-label="Overall scores">
      {#if group.challenges.length}<h3>Overall scores</h3>{/if}
      {@render roster()}
    </section>
  {/if}
  {#each group.challenges as challenge (challenge.id)}
    <section class="score-challenge-section" aria-label={challenge.name.trim() || 'New challenge'}>
      <h3><span class="sr-only">{challenge.name || 'Challenge name'}</span><input id={'score-challenge-' + challenge.id}
        class="score-inline-name score-division-title" aria-label="Challenge name" placeholder="Challenge name"
        maxlength="80" required disabled={busy} bind:value={challenge.name} /></h3>
      {@render roster(challenge)}
    </section>
  {/each}
  {#if group.teams.length >= limit}<p role="status" class="score-unassigned-teams">This division has reached its limit of {limit} teams.</p>{/if}
</section>

{#snippet roster(challenge?: DivisionChallengeDraft)}
  {#each group.teams as team, i (team.id)}
    <section class="score-edit-team" aria-label={team.name.trim() || `Team ${i + 1}`}>
      <div class="score-edit-team-fields">
        <h4><span class="sr-only">{team.name.trim() || 'Team name'}</span><input data-score-team={team.id} class="score-inline-name score-team-title" aria-label="Team name" placeholder="Team name" required maxlength={resultOnly || group.board?.importedFromCsv || group.board?.rosterFromHistory ? 160 : 40} bind:value={team.name} disabled={busy} /></h4>
        {#if challenge}
          <label>{scoreLabel}<input type="number" inputmode="numeric" min="0" max="999999" step="1" placeholder="—" bind:value={challenge.scores[team.id]} disabled={busy} /></label>
        {:else}
          <label>{scoreLabel}<input type="number" inputmode="numeric" min="0" max="999999" step="1" bind:value={team.score} disabled={busy} /></label>
        {/if}
        <button type="button" class="score-icon score-roster-remove" disabled={busy || (!!group.board && group.teams.length <= 1)} aria-label={`Remove ${team.name || `team ${i + 1}`}`} title="Remove team" on:click={() => group.teams = group.teams.filter(item => item.id !== team.id)}>×</button>
      </div>
      {#if showPlayers && !challenge}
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
{/snippet}
