<script lang="ts">
  import { onMount } from 'svelte';
  import { BackendApiError } from '../../../lib/api/BackendApi';
  import {
    publishedScoreCount, scoreEventsApi, type DirectoryTeam, type ScoreEventCommand, type ScoringChallenge,
    type ScoringDivision, type ScoringEvent, type ScoringTeam,
  } from '../../../lib/api/ScoreEventsApi';
  import ScoreEventActions from './ScoreEventActions.svelte';
  import ScoreEventEditor, { type ScoreEventEdit } from './ScoreEventEditor.svelte';
  import ScoreEventDialog from './ScoreEventDialog.svelte';

  export let tenantId: string;
  export let event: ScoringEvent;
  export let initialDivisionId = '';
  export let directory: DirectoryTeam[];
  export let onClose: () => void;
  export let onUpdated: () => Promise<void>;

  let selectedDivisionId = initialDivisionId;
  let busy = false;
  let editorError = '';
  let edit: ScoreEventEdit | null = null;
  let alive = false;
  let operationId = '';
  let lastCommand = '';
  let notice = '';
  $: division = event.divisions.find(item => item.id === selectedDivisionId) ?? event.divisions[0];
  $: availableTeams = directory.filter(team => !division?.teams.some(member => member.directoryId === team.id));

  onMount(() => {
    alive = true;
    return () => { alive = false; };
  });

  function editItem(spec: ScoreEventEdit) {
    editorError = notice = lastCommand = '';
    edit = spec;
  }

  function closeEditor() {
    if (!busy) edit = null;
  }

  function editName(title: string, field: string, command: (name: string) => ScoreEventCommand, name?: string) {
    editItem({ kind: 'name', title, field, name, command, submitLabel: 'Save' });
  }

  function remove(
    level: string,
    item: ScoringEvent | ScoringDivision | ScoringTeam | ScoringChallenge,
    command: (withdrawn: number) => ScoreEventCommand,
  ) {
    const count = publishedScoreCount(item);
    const affected = count === 1 ? '1 published score' : count + ' published scores';
    editItem({
      kind: 'confirm', title: 'Delete ' + level, submitLabel: 'Delete ' + level,
      message: 'Delete “' + item.name + '” and its connected scoring records? This withdraws ' + affected + '.' +
        (level === 'team' ? ' The team stays in the program’s Teams directory.' : ''),
      command: () => command(count),
    });
  }

  const eventPath = (event: ScoringEvent) => ({ eventId: event.id, revision: event.revision });
  const divisionPath = (event: ScoringEvent, division: ScoringDivision) => ({ ...eventPath(event), divisionId: division.id });
  const teamPath = (event: ScoringEvent, division: ScoringDivision, team: ScoringTeam) =>
    ({ ...divisionPath(event, division), teamId: team.id });

  function addDivision(event: ScoringEvent) {
    editName('Add division', 'Division name', (name) => ({ ...eventPath(event), action: 'division.add', name }));
  }

  function addTeam(event: ScoringEvent, division: ScoringDivision) {
    selectedDivisionId = division.id;
    editItem({
      kind: 'team', title: 'Add team to ' + division.name, submitLabel: 'Add team',
      command: (value) => ({ ...divisionPath(event, division), ...value, action: 'team.add' }),
    });
  }

  function challengeActions(event: ScoringEvent, division: ScoringDivision, team: ScoringTeam, challenge: ScoringChallenge) {
    const path = { ...teamPath(event, division, team), challengeId: challenge.id };
    return [
      { label: 'Rename challenge', run: () => editName('Rename challenge', 'Challenge name', (name) => ({ ...path, action: 'challenge.rename', name }), challenge.name) },
      ...(challenge.score !== null ? [{
        label: 'Clear score',
        run: () => editItem({
          kind: 'confirm', title: 'Clear score', submitLabel: 'Clear score',
          message: 'Withdraw the published score for “' + challenge.name + '”? You can add a new score later.',
          command: () => ({ ...path, action: 'score.clear' }),
        }),
      }] : []),
      { label: 'Delete challenge', run: () => remove('challenge', challenge, (withdrawn) => ({ ...path, action: 'challenge.remove', withdrawn })) },
    ];
  }

  function editScore(event: ScoringEvent, division: ScoringDivision, team: ScoringTeam, challenge?: ScoringChallenge) {
    const path = teamPath(event, division, team);
    const item = challenge ?? team;
    editItem({
      kind: 'score', title: (item.score == null ? 'Add score for ' : 'Edit score for ') + item.name,
      score: item.score ?? null, submitLabel: 'Save final score',
      command: (score) => challenge ? { ...path, action: 'score.set', challengeId: challenge.id, score }
        : { ...path, action: 'team.score.set', score },
    });
  }

  async function save(command: ScoreEventCommand) {
    if (busy) return;
    const contents = JSON.stringify(command);
    if (contents !== lastCommand) {
      lastCommand = contents;
      operationId = crypto.randomUUID();
    }
    editorError = '';
    busy = true;
    try {
      const result = await scoreEventsApi.mutate(tenantId, operationId, command);
      if (!alive) return;
      if (command.action === 'division.add' && result.createdId) {
        selectedDivisionId = result.createdId;
      }
      if (command.action === 'team.add') {
        selectedDivisionId = command.divisionId;
      }
      edit = null;
      notice = command.action === 'score.set' || command.action === 'team.score.set' ? 'Final score saved.' :
        'Event results updated.';
      await onUpdated();
    } catch (cause) {
      if (!alive) return;
      if (cause instanceof BackendApiError && cause.code === 'stale_score_event') {
        edit = null;
        notice = 'Event results changed. Review the refreshed results before trying again.';
        await onUpdated();
      } else {
        editorError = cause instanceof Error ? cause.message : 'The scoring change could not be saved.';
      }
    } finally {
      if (alive) busy = false;
    }
  }
</script>

{#if edit}
  <ScoreEventEditor {edit} teams={availableTeams} {busy} error={editorError} onClose={closeEditor} onSave={(command) => void save(command)} />
{:else}
  <ScoreEventDialog title="Edit final results" {busy} wide {onClose}>
    <div class="score-final-editor">
      <button type="button" class="score-text-button score-final-title" on:click={() => editName('Rename event', 'Event name', name => ({ ...eventPath(event), action: 'event.rename', name }), event.name)}>{event.name}</button>
      <div class="score-division-toolbar">
        <div class="score-card-divisions" role="group" aria-label="Divisions">
          {#each event.divisions as item (item.id)}
            <button type="button" aria-pressed={division?.id === item.id} on:click={() => selectedDivisionId = item.id}>{item.name}</button>
          {/each}
        </div>
        <button type="button" class="crm-ui-button-secondary" on:click={() => addDivision(event)}>+ Add division</button>
      </div>
      {#if notice}<p role="status">{notice}</p>{/if}
      {#if division}
        <button type="button" class="score-text-button score-final-title" on:click={() => editName('Rename division', 'Division name', name => ({ ...divisionPath(event, division), action: 'division.rename', name }), division.name)}>{division.name}</button>
        {#each division.teams as team (team.id)}
          <section class="score-result-team" aria-label={team.name}>
            <div>
              <span class="score-team-name">{team.name}</span>
              <button type="button" class="score-text-button" aria-label={'Edit score for ' + team.name} on:click={() => editScore(event, division, team)}>{team.score ?? 'Add score'}</button>
              <button type="button" class="score-icon" aria-label={'Remove ' + team.name} on:click={() => remove('team', team, withdrawn => ({ ...teamPath(event, division, team), action: 'team.remove', withdrawn }))}>×</button>
            </div>
            {#each team.challenges as challenge (challenge.id)}
              <div class="score-result-challenge">
                <span>{challenge.name}</span>
                <button type="button" class="score-text-button" aria-label={'Edit score for ' + challenge.name} on:click={() => editScore(event, division, team, challenge)}>{challenge.score ?? 'Add score'}</button>
                <ScoreEventActions label={'Actions for challenge ' + challenge.name} items={challengeActions(event, division, team, challenge)} />
              </div>
            {/each}
          </section>
        {/each}
        <button type="button" class="crm-ui-button-secondary" on:click={() => addTeam(event, division)}>+ Add team</button>
      {/if}
    </div>
  </ScoreEventDialog>
{/if}
