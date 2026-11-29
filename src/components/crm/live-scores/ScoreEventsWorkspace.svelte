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
  export let showManager = true;
  export let initialEventId = '';
  export let initialDivisionName = '';
  export let initialAddDivision = false;
  export let showImport = false;
  export let onCloseImport: (published: boolean) => void = () => {};

  let events: ScoringEvent[] = [];
  let directory: DirectoryTeam[] = [];
  let selectedEventId = initialEventId;
  let preferredDivision = initialDivisionName.trim().toLowerCase();
  let openAddDivision = initialAddDivision;
  let selectedDivisionId = '';
  let selectedTeamId = '';
  let loading = true;
  let busy = false;
  let error = '';
  let editorError = '';
  let edit: ScoreEventEdit | null = null;
  let published = false;
  let alive = false;
  let loadVersion = 0;
  let operationId = '';
  let lastCommand = '';
  let notice = '';

  $: selectedEvent = events.find((event) => event.id === selectedEventId);
  $: selectedDivision = selectedEvent?.divisions.find((division) => division.id === selectedDivisionId);
  $: selectedTeam = selectedDivision?.teams.find((team) => team.id === selectedTeamId);
  $: availableTeams = directory.filter((team) => !selectedDivision?.teams.some((member) => member.directoryId === team.id));

  onMount(() => {
    alive = true;
    if (showManager) void load();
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
      const event = events.find((row) => row.id === selectedEventId) ?? events[0];
      const division = event?.divisions.find((row) => row.id === selectedDivisionId)
        ?? (preferredDivision ? event?.divisions.find((row) => row.name.trim().toLowerCase() === preferredDivision) : undefined)
        ?? event?.divisions[0];
      preferredDivision = '';
      const team = division?.teams.find((row) => row.id === selectedTeamId) ?? division?.teams[0];
      selectedEventId = event?.id ?? '';
      selectedDivisionId = division?.id ?? '';
      selectedTeamId = team?.id ?? '';
      if (openAddDivision && event?.id === initialEventId) addDivision(event);
      openAddDivision = false;
    } catch (cause) {
      if (alive && loadVersion === version) error = cause instanceof Error ? cause.message : 'Event results could not be loaded.';
    } finally {
      if (alive && loadVersion === version) loading = false;
    }
  }

  function selectEvent(event: ScoringEvent) {
    if (selectedEventId === event.id) {
      selectedEventId = selectedDivisionId = selectedTeamId = '';
      return;
    }
    selectedEventId = event.id;
    selectedDivisionId = event.divisions[0]?.id ?? '';
    selectedTeamId = event.divisions[0]?.teams[0]?.id ?? '';
  }

  function selectDivision(division: ScoringDivision) {
    if (selectedDivisionId === division.id) {
      selectedDivisionId = selectedTeamId = '';
      return;
    }
    selectedDivisionId = division.id;
    selectedTeamId = division.teams[0]?.id ?? '';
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

{#if showManager}
<div class="score-event-workspace" aria-label="Manage scoring events">
  <div class="score-event-toolbar">
    <button type="button" class="crm-ui-button-primary" on:click={() => editName('New event', 'Event name', (name) => ({ action: 'event.add', name }))}>+ New event</button>
  </div>

  {#if notice}<p class="score-event-notice" role="status">{notice}</p>{/if}
  {#if error}<p class="score-error" role="alert">{error} <button type="button" class="score-text-button" on:click={() => void load()}>Retry</button></p>{/if}
  {#if loading && !events.length}
    <p class="score-empty" role="status">Loading event results…</p>
  {:else if events.length}
    <div class="score-event-layout">
      <nav class="score-event-panel" aria-label="Events and divisions">
        <ul class="score-event-tree">
          {#each events as event (event.id)}
            <li>
              <div class="score-event-tree-row">
                <button type="button" aria-expanded={selectedEventId === event.id} on:click={() => selectEvent(event)}>
                  <span class="score-event-chevron" aria-hidden="true">{selectedEventId === event.id ? '▾' : '▸'}</span>{event.name}
                </button>
                <ScoreEventActions label={'Actions for event ' + event.name} items={eventActions(event)} />
                <span><button type="button" class="score-icon" aria-label={'Delete event ' + event.name} on:click={() => remove('event', event, (withdrawn) => ({ ...eventPath(event), action: 'event.remove', withdrawn }))}>×</button></span>
              </div>
              {#if selectedEventId === event.id}
                <ul>
                  {#each event.divisions as division (division.id)}
                    <li>
                      <div class="score-event-tree-row">
                        <button type="button" aria-expanded={selectedDivisionId === division.id} on:click={() => selectDivision(division)}>
                          <span class="score-event-chevron" aria-hidden="true">{selectedDivisionId === division.id ? '▾' : '▸'}</span>{division.name}
                        </button>
                        <ScoreEventActions label={'Actions for division ' + division.name} items={divisionActions(event, division)} />
                        <span><button type="button" class="score-icon" aria-label={'Delete division ' + division.name} on:click={() => remove('division', division, (withdrawn) => ({ ...divisionPath(event, division), action: 'division.remove', withdrawn }))}>×</button></span>
                      </div>
                      {#if selectedDivisionId === division.id}
                        <ul>
                          {#each division.teams as team (team.id)}
                            <li class="score-event-tree-row">
                              <button type="button" aria-pressed={selectedTeamId === team.id} on:click={() => selectedTeamId = team.id}>{team.name}</button>
                              <span><button type="button" class="score-icon" aria-label={'Delete team ' + team.name} on:click={() => remove('team', team, (withdrawn) => ({ ...teamPath(event, division, team), action: 'team.remove', withdrawn }))}>×</button></span>
                            </li>
                          {/each}
                          <li><button type="button" class="score-text-button" on:click={() => addTeam(event, division)}>+ Add team</button></li>
                        </ul>
                      {/if}
                    </li>
                  {/each}
                  <li><button type="button" class="score-text-button" on:click={() => addDivision(event)}>+ Add division</button></li>
                </ul>
              {/if}
            </li>
          {/each}
        </ul>
      </nav>

      {#if selectedEvent && selectedDivision && selectedTeam}
        {@const event = selectedEvent}
        {@const division = selectedDivision}
        {@const team = selectedTeam}
        <section class="score-event-panel" aria-label="Team scores">
          <div class="score-event-heading">
            <div><p>{event.name} / {division.name}</p><h3>{team.name}</h3></div>
            <button type="button" class="crm-ui-button-secondary" on:click={() => editName('Add challenge', 'Challenge name', (name) => ({ ...teamPath(event, division, team), action: 'challenge.add', name }))}>+ Add challenge</button>
          </div>
          {#if team.challenges.length}
            <table class="score-event-table">
              <thead><tr><th scope="col">Challenge</th><th scope="col">Score</th><th scope="col">Actions</th></tr></thead>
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
          {:else}<p>Add a challenge to enter this team’s scores.</p>{/if}
        </section>
      {/if}
    </div>
  {/if}

  {#if edit}<ScoreEventEditor {edit} teams={availableTeams} {busy} error={editorError} onClose={closeEditor} onSave={(command) => void save(command)} />{/if}
</div>
{/if}
{#if showImport}
  <ScoreEventImport {tenantId} {scope} onClose={() => {
    onCloseImport(published);
    if (published) void load();
    published = false;
  }} onPublished={() => published = true} />
{/if}
