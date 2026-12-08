<script lang="ts">
  import { scoreRow } from './scoreMotion';
  import type { ScoringDivision, ScoringTeam } from '../../../lib/api/ScoreEventsApi';
  export let division: ScoringDivision;
  export let showRoster = true;
  export let onRemoveTeam: ((id: string) => void) | undefined = undefined;
  export let removalDisabled = false;

  function challengeScores(teams: ScoringTeam[]) {
    type Row = { team: ScoringTeam; id: string; score: number | null; sourceName?: string };
    const challenges = new Map<string, { title: string; rows: Row[] }>();
    const keyOf = (title: string) => title.trim().replace(/\s+/g, ' ').toLowerCase();
    function add(title: string, row: Row) {
      const key = keyOf(title);
      const challenge = challenges.get(key) ?? { title, rows: [] };
      challenge.rows.push(row);
      challenges.set(key, challenge);
    }
    for (const team of teams) {
      const historical = new Set<string>();
      for (const score of team.copiedScores ?? []) {
        if (!score.challenge) continue;
        historical.add(keyOf(score.title));
        add(score.title, { team, ...score });
      }
      for (const challenge of team.challenges) {
        if (challenge.score != null || !historical.has(keyOf(challenge.name))) {
          add(challenge.name, { team, id: challenge.id, score: challenge.score });
        }
      }
    }
    return [...challenges.values()];
  }
  $: challenges = challengeScores(division.teams);
</script>

{#snippet removeTeamButton(team: ScoringTeam)}
  {#if onRemoveTeam}
    <button type="button" class="score-icon remove-history-team" disabled={removalDisabled}
      aria-label={'Remove ' + team.name} on:click={() => onRemoveTeam?.(team.id)}>×</button>
  {/if}
{/snippet}

{#if showRoster}
<div class="score-teams score-result-teams">
  {#each division.teams as team (team.id)}
    {@const direct = (team.copiedScores ?? []).filter(score => !score.challenge)}
    <div class="score-result-team" transition:scoreRow>
      <div>
        <span class="score-team-name">{team.name}</span>
        {#if direct.length > 1 || (direct.length && team.score != null)}
          <div class="source-scores">
            {#each direct as score (score.id)}
              <span>{score.sourceName}<strong>{score.score}</strong></span>
            {/each}
            {#if team.score != null}<span>Game score<strong>{team.score}</strong></span>{/if}
          </div>
        {:else}
          <strong>{direct[0]?.score ?? team.score ?? '—'}</strong>
        {/if}
        {@render removeTeamButton(team)}
      </div>
    </div>
  {/each}
</div>
{/if}

{#each challenges as challenge (challenge.title)}
  <section class="score-teams score-result-teams" aria-label={challenge.title}>
    <h4>{challenge.title}</h4>
    {#each challenge.rows as {team, id, score, sourceName} (team.id + ':' + id)}
      <div class="score-result-team" transition:scoreRow>
        <div>
          <span class="score-team-name">{team.name}{#if sourceName}<small>{sourceName}</small>{/if}</span>
          <strong>{score ?? '—'}</strong>
          {@render removeTeamButton(team)}
        </div>
      </div>
    {/each}
  </section>
{/each}

<style>
  h4 { margin: 0; }
  .score-result-team .remove-history-team { flex: none; width: 44px; min-height: 44px; padding: 0; justify-content: center; }
  .score-result-team strong { flex: none; white-space: nowrap; }
  .source-scores { display: grid; text-align: end; gap: 5px; }
  .source-scores > span { font-size: .8125rem; }
  .source-scores strong, small { display: block; }
  small { font-weight: 400; }
</style>
