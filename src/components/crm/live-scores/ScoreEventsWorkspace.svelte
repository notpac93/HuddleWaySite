<script lang="ts">
  import { onMount } from 'svelte';
  import { BackendApiError } from '../../../lib/api/BackendApi';
  import {
    publishedScoreCount, scoreEventsApi, type DirectoryTeam, type ScoreEventCommand, type ScoringChallenge,
    type ScoringDivision, type ScoringEvent, type ScoringTeam,
  } from '../../../lib/api/ScoreEventsApi';
  import ScoreEventActions from './ScoreEventActions.svelte';
  import ScoreEventEditor, { type ScoreEventEdit } from './ScoreEventEditor.svelte';
  import ScoreEventImport from './ScoreEventImport.svelte';
  import styles from './score-events.css?url';

  export let tenantId: string;
  export let scope: string;
  export let divisionRefresh = 0;

  let events: ScoringEvent[] = [];
  let directory: DirectoryTeam[] = [];
  let selectedEventId = '';
  let selectedDivisionId = '';
  let selectedTeamId = '';
  let showImport = false;
  let published = false;
  let loading = true;
  let busy = false;
  let error = '';
  let editorError = '';
  let edit: ScoreEventEdit | null = null;
  let alive = false;
  let loadVersion = 0;
  let operationId = '';
  let lastCommand = '';
  let notice = '';
  let loadedDivisionRefresh = divisionRefresh;

  $: selectedEvent = events.find((event) => event.id === selectedEventId);
  $: selectedDivision = selectedEvent?.divisions.find((division) => division.id === selectedDivisionId);
  $: availableTeams = directory.filter((team) => !selectedDivision?.teams.some((member) => member.directoryId === team.id));
  $: if (alive && divisionRefresh !== loadedDivisionRefresh) {
    loadedDivisionRefresh = divisionRefresh;
    void load();
  }

  onMount(() => {
    alive = true;
    void load();
    return () => { alive = false; };
  });

  async function load() {
    const version = ++loadVersion;
    loading = true;
    error = '';
    try {
      const result = await scoreEventsApi.list(tenantId);
      if (!alive || loadVersion !== version) return;
      events = result.events.sort((a, b) => a.name.localeCompare(b.name));
      directory = result.teams.sort((a, b) => a.name.localeCompare(b.name));
      const event = events.find((row) => row.id === selectedEventId);
      const division = event?.divisions.find((row) => row.id === selectedDivisionId);
      if (!event) selectedEventId = '';
      if (!division) selectedDivisionId = '';
      if (!division?.teams.some((row) => row.id === selectedTeamId)) selectedTeamId = '';
    } catch (cause) {
      if (alive && loadVersion === version) error = cause instanceof Error ? cause.message : 'Event results could not be loaded.';
    } finally {
      if (alive && loadVersion === version) loading = false;
    }
  }

  function selectEvent(event: ScoringEvent) {
    selectedEventId = selectedEventId === event.id ? '' : event.id;
    selectedDivisionId = selectedTeamId = '';
  }

  function selectDivision(division: ScoringDivision) {
    selectedDivisionId = selectedDivisionId === division.id ? '' : division.id;
    selectedTeamId = '';
  }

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

  function eventActions(event: ScoringEvent) {
    const path = eventPath(event);
    return [
      { label: 'Rename event', run: () => editName('Rename event', 'Event name', (name) => ({ ...path, action: 'event.rename', name }), event.name) },
    ];
  }

  function divisionActions(event: ScoringEvent, division: ScoringDivision) {
    const path = divisionPath(event, division);
    return [
      { label: 'Rename division', run: () => editName('Rename division', 'Division name', (name) => ({ ...path, action: 'division.rename', name }), division.name) },
    ];
  }

  function addTeam(event: ScoringEvent, division: ScoringDivision) {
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

  function editScore(event: ScoringEvent, division: ScoringDivision, team: ScoringTeam, challenge: ScoringChallenge) {
    editItem({
      kind: 'score', title: (challenge.score === null ? 'Add score for ' : 'Edit score for ') + challenge.name,
      score: challenge.score, submitLabel: 'Save final score',
      command: (score) => ({ ...teamPath(event, division, team), action: 'score.set', challengeId: challenge.id, score }),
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
      selectedEventId = result.eventId;
      if (command.action === 'division.add' && result.createdId) selectedDivisionId = result.createdId;
      if (command.action === 'team.add') {
        selectedDivisionId = command.divisionId;
        if (result.createdId) selectedTeamId = result.createdId;
      }
      edit = null;
      notice = command.action === 'score.set' ? 'Final score saved.' : 'Event results updated.';
      await load();
    } catch (cause) {
      if (!alive) return;
      if (cause instanceof BackendApiError && cause.code === 'stale_score_event') {
        edit = null;
        notice = 'Event results changed. Review the refreshed results before trying again.';
        await load();
      } else {
        editorError = cause instanceof Error ? cause.message : 'The scoring change could not be saved.';
      }
    } finally {
      if (alive) busy = false;
    }
  }
</script>

<svelte:head><link rel="stylesheet" href={styles} /></svelte:head>

<header class="score-workspace-header">
  <h2 class="crm-ui-page-title" id="live-scores-title">Live Scores</h2>
  <div class="score-workspace-actions">
    <button type="button" class="crm-ui-button-secondary" on:click={() => { published = false; showImport = true; }}>Import CSV</button>
    <button type="button" class="crm-ui-button-primary" on:click={() => editName('New event', 'Event name', (name) => ({ action: 'event.add', name }))}>+ New event</button>
  </div>
</header>

<section class="score-event-workspace" aria-labelledby="score-events-heading">
  <h3 class="score-events-heading" id="score-events-heading">Scoring events</h3>
  {#if notice}<p class="score-event-notice" role="status">{notice}</p>{/if}
  {#if error}<p class="score-error" role="alert">{error} <button type="button" class="score-text-button" on:click={() => void load()}>Retry</button></p>{/if}
  {#if loading && !events.length}
    <p class="score-events-empty" role="status">Loading scoring events…</p>
  {:else if !events.length && !error}
    <p class="score-events-empty">No scoring events yet.</p>
  {/if}

  {#each events as event (event.id)}
    <section class="score-event-card">
      <div class="score-event-tree-row score-event-banner">
        <button type="button" aria-expanded={selectedEventId === event.id} on:click={() => selectEvent(event)}>
          <span class="score-event-chevron" aria-hidden="true">{selectedEventId === event.id ? '▾' : '▸'}</span>{event.name}
        </button>
        <ScoreEventActions label={'Actions for event ' + event.name} items={eventActions(event)} />
        <button type="button" class="score-icon" aria-label={'Delete event ' + event.name} on:click={() => remove('event', event, (withdrawn) => ({ ...eventPath(event), action: 'event.remove', withdrawn }))}>×</button>
      </div>
      {#if selectedEventId === event.id}
        <section class="score-event-divisions" aria-label={'Divisions for ' + event.name}>
          <div class="score-event-heading">
            <h3>Divisions</h3>
            <button type="button" class="score-text-button" on:click={() => addDivision(event)}>+ Add division</button>
          </div>
          {#each event.divisions as division (division.id)}
            <div class="score-event-tree-row" class:expanded={selectedDivisionId === division.id}>
              <button type="button" aria-expanded={selectedDivisionId === division.id} on:click={() => selectDivision(division)}>
                <span class="score-event-chevron" aria-hidden="true">{selectedDivisionId === division.id ? '▾' : '▸'}</span>{division.name}
              </button>
              <ScoreEventActions label={'Actions for division ' + division.name} items={divisionActions(event, division)} />
              <button type="button" class="score-icon" aria-label={'Delete division ' + division.name} on:click={() => remove('division', division, (withdrawn) => ({ ...divisionPath(event, division), action: 'division.remove', withdrawn }))}>×</button>
            </div>
            {#if selectedDivisionId === division.id}
              <section class="score-event-level" aria-label={'Teams in ' + division.name}>
                <div class="score-event-heading">
                  <h3>Teams</h3>
                  <button type="button" class="score-text-button" on:click={() => addTeam(event, division)}>+ Add team</button>
                </div>
                {#each division.teams as team (team.id)}
                  <div class="score-event-tree-row" class:expanded={selectedTeamId === team.id}>
                    <button type="button" aria-expanded={selectedTeamId === team.id} on:click={() => selectedTeamId = selectedTeamId === team.id ? '' : team.id}>
                      <span class="score-event-chevron" aria-hidden="true">{selectedTeamId === team.id ? '▾' : '▸'}</span>{team.name}
                    </button>
                    <button type="button" class="score-icon" aria-label={'Delete team ' + team.name} on:click={() => remove('team', team, (withdrawn) => ({ ...teamPath(event, division, team), action: 'team.remove', withdrawn }))}>×</button>
                  </div>
                  {#if selectedTeamId === team.id}
                    <section class="score-event-level" aria-label={'Challenges for ' + team.name}>
                      <div class="score-event-heading">
                        <h3>Challenges</h3>
                        <button type="button" class="score-text-button" on:click={() => editName('Add challenge', 'Challenge name', (name) => ({ ...teamPath(event, division, team), action: 'challenge.add', name }))}>+ Add challenge</button>
                      </div>
                      {#if team.challenges.length}
                        <table class="score-event-scores" aria-label={'Scores for ' + team.name}>
                          <tbody>
                            {#each team.challenges as challenge (challenge.id)}
                              <tr>
                                <th scope="row">{challenge.name}</th>
                                <td class="score-event-number">{challenge.score ?? '—'}</td>
                                <td>
                                  <div class="score-event-row-actions">
                                    <button type="button" class="score-text-button" aria-label={(challenge.score === null ? 'Add score for ' : 'Edit score for ') + challenge.name} on:click={() => editScore(event, division, team, challenge)}>{challenge.score === null ? 'Add score' : 'Edit'}</button>
                                    <ScoreEventActions label={'Actions for challenge ' + challenge.name} items={challengeActions(event, division, team, challenge)} />
                                  </div>
                                </td>
                              </tr>
                            {/each}
                          </tbody>
                        </table>
                      {/if}
                    </section>
                  {/if}
                {/each}
              </section>
            {/if}
          {/each}
        </section>
      {/if}
    </section>
  {/each}

  {#if edit}<ScoreEventEditor {edit} teams={availableTeams} {busy} error={editorError} onClose={closeEditor} onSave={(command) => void save(command)} />{/if}
</section>

{#if showImport}
  <ScoreEventImport {tenantId} {scope} onClose={() => {
    showImport = false;
    if (published) void load();
  }} onPublished={() => published = true} />
{/if}
