<script context="module" lang="ts">
  import type { LiveScoreBoard } from '../../../lib/api/LiveScoresApi';
  import type { ScoringDivision } from '../../../lib/api/ScoreEventsApi';

  export type DivisionTeamDraft = {
    id: string;
    name: string;
    score?: number;
    primary: boolean;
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
    primaryName: string | null;
  };
  export type DivisionChallengeDraft = {
    id: string;
    name: string;
    previousName?: string;
    members: Record<string, { score?: number; players: DivisionTeamDraft['players'] }>;
  };

  const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

  export function newDivisionTeam(): DivisionTeamDraft {
    return { id: crypto.randomUUID(), name: '', primary: true, players: [] };
  }

  export function makeGameDivision(name: string, board?: LiveScoreBoard, result?: ScoringDivision): GameDivisionDraft {
    const teams: DivisionTeamDraft[] = (board?.names ?? []).map((teamName, i) => ({
      id: crypto.randomUUID(), name: teamName, primary: true, score: board?.scores[i],
      players: (board?.players?.[i] || []).map(player => ({ ...player })),
      origin: { boardId: board!.id, participant: i },
    }));
    const challenges = new Map<string, DivisionChallengeDraft>();
    for (const name of result?.emptyChallenges ?? []) {
      challenges.set(nameKey(name), { id: crypto.randomUUID(), name, previousName: name, members: {} });
    }
    for (const member of result?.teams ?? []) {
      let team = teams.find(item => nameKey(item.name) === nameKey(member.name));
      if (!team) {
        team = { ...newDivisionTeam(), name: member.name, primary: !board, score: member.score ?? undefined };
        teams.push(team);
      }
      team.resultId = member.id;
      for (const entry of member.challenges) {
        const key = nameKey(entry.name);
        let challenge = challenges.get(key);
        if (!challenge) {
          challenge = { id: crypto.randomUUID(), name: entry.name, previousName: entry.name, members: {} };
          challenges.set(key, challenge);
        }
        challenge.members[team.id] = { score: entry.score ?? undefined, players: (entry.players ?? []).map(player => ({ ...player })) };
      }
    }
    return {
      id: crypto.randomUUID(), name, board, result, teams,
      primaryName: board?.primaryChallengeName === undefined ? (challenges.has('challenge 1') ? 'Game score' : 'Challenge 1') : board.primaryChallengeName,
      challenges: [...challenges.values()],
    };
  }
</script>

<script lang="ts">
  import { scoreRow } from './scoreMotion';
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
  $: hasStandaloneScores = group.teams.some(team => team.score != null);
  $: showOverall = resultOnly
    ? !group.challenges.length || hasStandaloneScores
    : group.primaryName !== null && (Boolean(group.board) || !!group.teams.length);
  let expandedPlayers: string | null = null;

  function addPlayer(member: Pick<DivisionTeamDraft, 'players'>, field: HTMLInputElement) {
    const name = field.value.trim();
    if (name && member.players.length < 50) {
      member.players = [...member.players, { id: crypto.randomUUID(), name, points: 0 }];
      group = group;
    }
    field.value = '';
  }

  function removePlayer(member: Pick<DivisionTeamDraft, 'players'>, id: string) {
    member.players = member.players.filter(player => player.id !== id);
    group = group;
  }

  function removeTeam(team: DivisionTeamDraft, challenge?: DivisionChallengeDraft) {
    if (challenge) delete challenge.members[team.id];
    else if (resultOnly && !group.challenges.length) {
      group.teams = group.teams.filter(item => item.id !== team.id);
      return;
    } else {
      team.primary = false;
      team.score = undefined;
      team.players = [];
      team.origin = undefined;
    }
    group = group;
  }

  function removePrimary() {
    for (const team of group.teams) if (team.primary) removeTeam(team);
    group.primaryName = null;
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
  {#if !showOverall && !group.challenges.length}<p class="score-unassigned-teams">No teams assigned</p>{/if}
  {#if showOverall}
    <section class="score-challenge-section" transition:scoreRow aria-label={resultOnly ? (hasStandaloneScores ? 'Scores without a challenge' : 'Teams') : group.primaryName ?? 'Challenge 1'}>
      {#if !resultOnly && group.primaryName !== null}
        <div class="score-challenge-heading">
          {@render challengeName(group.primaryName, value => group.primaryName = value)}
          <button type="button" class="score-icon score-roster-remove" aria-label={`Remove challenge ${group.primaryName}`} disabled={busy} on:click={removePrimary}>×</button>
        </div>
      {:else if hasStandaloneScores}<h3>Scores without a challenge</h3>{/if}
      {@render roster()}
    </section>
  {/if}
  {#each group.challenges as challenge (challenge.id)}
    <section class="score-challenge-section" transition:scoreRow aria-label={challenge.name.trim() || 'New challenge'}>
      <div class="score-challenge-heading">
        {@render challengeName(challenge.name, value => { challenge.name = value; group = group; })}
        <button type="button" class="score-icon score-roster-remove" aria-label={`Remove challenge ${challenge.name}`} disabled={busy}
          on:click={() => group.challenges = group.challenges.filter(item => item.id !== challenge.id)}>×</button>
      </div>
      {@render roster(challenge)}
    </section>
  {/each}
  {#if group.teams.length >= limit}<p role="status" class="score-unassigned-teams">This division has reached its limit of {limit} teams.</p>{/if}
</section>

{#snippet challengeName(name: string, update: (value: string) => void)}
  <h3><span class="sr-only">{name || 'Challenge name'}</span><input
    class="score-inline-name score-division-title" aria-label="Challenge name" placeholder="Challenge name"
    maxlength="80" required disabled={busy} value={name} on:input={event => update(event.currentTarget.value)}
    on:keydown={event => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); event.currentTarget.blur(); }
    }} /></h3>
{/snippet}

{#snippet roster(challenge?: DivisionChallengeDraft)}
  {@const teams = group.teams.filter(team => challenge ? !!challenge.members[team.id] : team.primary)}
  {#each teams as team, i (team.id)}
    {@const member = challenge ? challenge.members[team.id] : team}
    {@const playerKey = `${challenge?.id ?? 'primary'}-${team.id}`}
    <section class="score-edit-team" transition:scoreRow aria-label={team.name.trim() || `Team ${i + 1}`}>
      <div class="score-edit-team-fields">
        <div class="score-edit-team-name">
          <h4><span class="sr-only">{team.name.trim() || 'Team name'}</span><input class="score-inline-name score-team-title" aria-label="Team name" placeholder="Team name" required maxlength={resultOnly || group.board?.importedFromCsv || group.board?.rosterFromHistory ? 160 : 40} bind:value={team.name} disabled={busy} /></h4>
          {#if showPlayers}
            <button type="button" class="score-player-toggle" aria-expanded={expandedPlayers === playerKey} aria-controls={playerKey}
              on:click={() => expandedPlayers = expandedPlayers === playerKey ? null : playerKey}>Add player <span aria-hidden="true">{expandedPlayers === playerKey ? '⌃' : '⌄'}</span></button>
          {/if}
        </div>
        <label>{scoreLabel}<input type="number" inputmode="numeric" min="0" max="999999" step="1" placeholder="—" bind:value={member.score} on:input={() => group = group} disabled={busy} /></label>
        <button type="button" class="score-icon score-roster-remove" disabled={busy} aria-label={`Remove ${team.name || `team ${i + 1}`}`} title="Remove team" on:click={() => removeTeam(team, challenge)}>×</button>
      </div>
      {#if showPlayers}
        <div id={playerKey}>
          {#if expandedPlayers === playerKey}
            <div class="score-edit-player-list" transition:scoreRow>
              {#each member.players as player, playerIndex (player.id)}
                <div class="score-edit-player" transition:scoreRow>
                  <input class="score-inline-name" aria-label={`Player ${playerIndex + 1} name`} required maxlength="40" bind:value={player.name} disabled={busy} />
                  <button type="button" class="score-icon score-roster-remove" aria-label={`Remove player ${player.name}`} disabled={busy} on:click={() => removePlayer(member, player.id)}>×</button>
                </div>
              {/each}
              {#if member.players.length < 50}
                <input class="score-inline-name score-add-player" aria-label="Add player name (optional)" placeholder="Player name" maxlength="40" disabled={busy}
                  on:change={event => addPlayer(member, event.currentTarget)}
                  on:keydown={event => { if (event.key === 'Enter') { event.preventDefault(); addPlayer(member, event.currentTarget); } }} />
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </section>
  {:else}
    <p class="score-unassigned-teams">No teams assigned</p>
  {/each}
{/snippet}
