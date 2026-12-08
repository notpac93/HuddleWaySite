<script lang="ts">
  import type { LiveScoreBoard } from '../../../lib/api/LiveScoresApi';
  import type { ScoringChallenge, ScoringDivision, ScoringTeam } from '../../../lib/api/ScoreEventsApi';
  import CopiedDivisionResults from './CopiedDivisionResults.svelte';
  import LiveScoreControl from './LiveScoreControl.svelte';

  export let division: ScoringDivision;
  export let showOverall = true;
  export let liveBoard: LiveScoreBoard | undefined = undefined;
  export let busy = false;
  export let onScore: (teamId: string, challenge: ScoringChallenge, delta: number) => void = () => {};
  $: challenges = [...new Map([
    ...(division.emptyChallenges ?? []),
    ...division.teams.flatMap(team => team.challenges.map(challenge => challenge.name)),
  ].map(name => [key(name), name])).entries()];
  $: hasStandaloneScores = division.teams.some(team => team.score != null);
  const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

  function challengeRoster(teams: ScoringTeam[], nameKey: string) {
    return teams.flatMap(team => {
      const challenge = team.challenges.find(item => key(item.name) === nameKey);
      return challenge ? [{ team, challenge }] : [];
    });
  }
</script>

{#if liveBoard && challenges.length}
  {#each challenges as [nameKey, name] (nameKey)}
    {@const roster = challengeRoster(division.teams, nameKey)}
    <section class="score-challenge-card" aria-label={name}>
      <h3>{name}</h3>
      {#if roster.length}<LiveScoreControl board={{ ...liveBoard, players: undefined, names: roster.map(row => row.team.name),
        scores: roster.map(row => row.challenge.score ?? 0) }} unscored={roster.map(row => row.challenge.score == null)}
        teamChallenges showGameActions={false} {busy} onAction={() => {}}
        onScore={(i, delta) => onScore(roster[i].team.id, roster[i].challenge, delta)} />
      {:else}<p class="score-no-teams">No teams assigned</p>{/if}
      {#each roster as {team} (team.id)}
        {#each team.copiedScores?.filter(score => score.challenge && key(score.title) === nameKey) ?? [] as score (score.id)}
          <p class="score-history-value">{team.name} · {score.sourceName} <strong>{score.score}</strong></p>
        {/each}
      {/each}
    </section>
  {/each}
{:else if division.teams.some(team => team.copiedScores?.length)}
  <CopiedDivisionResults {division} showRoster={showOverall} />
{:else}
{#if showOverall && (!challenges.length || hasStandaloneScores)}
  <section class="score-teams score-result-teams" class:score-result-section={hasStandaloneScores}
    aria-label={hasStandaloneScores ? 'Team scores' : undefined}>
    {#if hasStandaloneScores}<h4>Team scores</h4>{/if}
    {#each division.teams as team (team.id)}
      {#if !challenges.length || team.score != null}
        <div class="score-result-team">
          <div><span class="score-team-name">{team.name}</span>{#if team.score != null}<strong>{team.score}</strong>{/if}</div>
        </div>
      {/if}
    {/each}
  </section>
{/if}
{#if challenges.length}
  <div class="score-challenge-results">
    {#if showOverall && hasStandaloneScores}<h3>Challenges</h3>{/if}
    {#each challenges as [nameKey, name] (nameKey)}
      <section class="score-teams score-result-teams score-result-section" aria-label={name}>
        <h4>{name}</h4>
        {#each challengeRoster(division.teams, nameKey) as {team, challenge} (team.id)}
          <div class="score-result-team">
            <div><span class="score-team-name">{team.name}</span><strong>{challenge.score ?? '—'}</strong></div>
          </div>
        {:else}<p class="score-no-teams">No teams assigned</p>{/each}
      </section>
    {/each}
  </div>
{/if}
{/if}

<style>
  .score-result-section { padding-top: 12px; }
  .score-result-section + .score-result-section,
  .score-result-section + .score-challenge-results { border-top: 1px solid var(--crm-border, #d6e0eb); }
  .score-history-value { display: flex; justify-content: space-between; gap: 8px; margin: 8px 0; }
  h4 { margin: 0; }
</style>
