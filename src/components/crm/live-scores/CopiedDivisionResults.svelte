<script lang="ts">
  import type { CopiedScore, ScoringDivision, ScoringTeam } from '../../../lib/api/ScoreEventsApi';
  export let division: ScoringDivision;

  function challengeScores(teams: ScoringTeam[]) {
    const challenges = new Map<string, { title: string; rows: { team: ScoringTeam; score: CopiedScore }[] }>();
    for (const team of teams) {
      for (const score of team.copiedScores ?? []) {
        if (!score.challenge) continue;
        const key = score.title.trim().replace(/\s+/g, ' ').toLowerCase();
        if (!challenges.has(key)) challenges.set(key, { title: score.title, rows: [] });
        challenges.get(key)?.rows.push({ team, score });
      }
    }
    return [...challenges.values()];
  }
  $: challenges = challengeScores(division.teams);
</script>

<div class="score-teams score-result-teams">
  {#each division.teams as team (team.id)}
    {@const direct = (team.copiedScores ?? []).filter(score => !score.challenge)}
    <div class="score-result-team">
      <div>
        <span class="score-team-name">{team.name}</span>
        {#if direct.length > 1}
          <div class="source-scores">
            {#each direct as score (score.id)}
              <span>{score.sourceName}<strong>{score.score}</strong></span>
            {/each}
          </div>
        {:else}
          <strong>{direct[0]?.score ?? team.score ?? '—'}</strong>
        {/if}
      </div>
    </div>
  {/each}
</div>

{#each challenges as challenge (challenge.title)}
  <section class="score-teams score-result-teams" aria-label={challenge.title}>
    <h4>{challenge.title}</h4>
    {#each challenge.rows as {team, score} (team.id + ':' + score.id)}
      <div class="score-result-team">
        <div>
          <span class="score-team-name">{team.name}<small>{score.sourceName}</small></span>
          <strong>{score.score}</strong>
        </div>
      </div>
    {/each}
  </section>
{/each}

<style>
  h4 { margin: 0; }
  .source-scores { display: grid; text-align: end; gap: 5px; }
  .source-scores > span { font-size: .8125rem; }
  .source-scores strong, small { display: block; }
  small { font-weight: 400; }
</style>
