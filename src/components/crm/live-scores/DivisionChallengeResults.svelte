<script lang="ts">
  import type { ScoringDivision } from '../../../lib/api/ScoreEventsApi';
  import CopiedDivisionResults from './CopiedDivisionResults.svelte';

  export let division: ScoringDivision;
  let selectedTeam = '';
  $: teams = division.teams.filter(team => !selectedTeam || team.id === selectedTeam);
  $: challenges = [...new Map(division.teams.flatMap(team => team.challenges)
    .map(challenge => [key(challenge.name), challenge.name])).entries()];
  const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
</script>

{#if division.teams.some(team => team.copiedScores?.length)}
  <CopiedDivisionResults {division} />
{:else}
{#if challenges.length}
  <label class="score-result-filter">Team
    <select bind:value={selectedTeam}>
      <option value="">All teams</option>
      {#each division.teams as team (team.id)}<option value={team.id}>{team.name}</option>{/each}
    </select>
  </label>
{/if}
{#if !challenges.length || teams.some(team => team.score != null)}
  <div class="score-teams score-result-teams">
    {#if challenges.length}<h4>Overall scores</h4>{/if}
    {#each teams as team (team.id)}
      {#if !challenges.length || team.score != null}
        <div class="score-result-team">
          <div><span class="score-team-name">{team.name}</span>{#if team.score != null}<strong>{team.score}</strong>{/if}</div>
        </div>
      {/if}
    {/each}
  </div>
{/if}
{#each challenges as [nameKey, name] (nameKey)}
  <section class="score-teams score-result-teams score-result-section" aria-label={name}>
    <h4>{name}</h4>
    {#each teams as team (team.id)}
      {@const score = team.challenges.find(item => key(item.name) === nameKey)?.score}
      <div class="score-result-team">
        <div><span class="score-team-name">{team.name}</span><strong>{score ?? '—'}</strong></div>
      </div>
    {/each}
  </section>
{/each}
{/if}

<style>
  .score-result-filter { display: grid; gap: 4px; justify-items: start; font-weight: 650; }
  .score-result-filter select { min-height: 44px; min-width: min(220px, 100%); }
  .score-result-section + .score-result-section { border-top: 1px solid var(--crm-border, #d6e0eb); padding-top: 12px; }
  h4 { margin: 0; }
</style>
