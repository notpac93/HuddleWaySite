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
  export let showImport = false;
  export let divisionView: { eventId: string; name: string; divisionId?: string } | null = null;

  let events: ScoringEvent[] = [];
  let directory: DirectoryTeam[] = [];
  let selectedEventId = '';
  let selectedDivisionId = '';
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
  $: managedEvent = divisionView ? events.find((event) => event.id === divisionView?.eventId) : undefined;
  $: managedDivision = managedEvent?.divisions.find((division) => divisionView?.divisionId
    ? division.id === divisionView.divisionId
    : division.name.toLowerCase() === divisionView?.name.replace(/\s+/g, ' ').toLowerCase());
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
    } catch (cause) {
      if (alive && loadVersion === version) error = cause instanceof Error ? cause.message : 'Event results could not be loaded.';
    } finally {
      if (alive && loadVersion === version) loading = false;
    }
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

  function manageDivision(event: ScoringEvent, division: ScoringDivision) {
    divisionView = { eventId: event.id, divisionId: division.id, name: division.name };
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
    selectedEventId = event.id;
    selectedDivisionId = division.id;
    editItem({
      kind: 'team', title: 'Add team to ' + division.name, submitLabel: 'Add team',
      command: (value) => ({ ...divisionPath(event, division), ...value, action: 'team.add' }),
    });
  }

  function teamActions(event: ScoringEvent, division: ScoringDivision, team: ScoringTeam) {
    const destinations = event.divisions.filter((item) => canMove(division, item, team));
    const path = teamPath(event, division, team);
    return [
      ...(destinations.length ? [{ label: 'Move team', run: () => editItem({
        kind: 'move', title: 'Move ' + team.name, submitLabel: 'Move team', field: 'Destination division', options: destinations,
        command: (destinationDivisionId) => ({ ...path, action: 'team.move', destinationDivisionId }),
      }) }] : []),
      ...(team.score != null ? [{ label: 'Clear team score', run: () => editItem({
        kind: 'confirm', title: 'Clear team score', submitLabel: 'Clear score',
        message: 'Withdraw the published score for “' + team.name + '”?',
        command: () => ({ ...path, action: 'team.score.clear' }),
      }) }] : []),
    ];
  }

  function canMove(source: ScoringDivision, destination: ScoringDivision, team: ScoringTeam) {
    return source.id !== destination.id && !destination.teams.some((item) =>
      item.directoryId === team.directoryId || item.name.toLowerCase() === team.name.toLowerCase());
  }

  function incomingTeams(event: ScoringEvent, destination: ScoringDivision) {
    return event.divisions.flatMap((source) => source.teams.filter((team) => canMove(source, destination, team))
      .map((team) => ({ id: team.id, name: `${team.name} · ${source.name}`, source, team })));
  }

  function moveTeamHere(event: ScoringEvent, destination: ScoringDivision, options: ReturnType<typeof incomingTeams>) {
    editItem({
      kind: 'move', title: 'Move a team to ' + destination.name, submitLabel: 'Move team', field: 'Team to move', options,
      command: (id) => {
        const { source, team } = options.find((option) => option.id === id)!;
        return { ...teamPath(event, source, team), action: 'team.move', destinationDivisionId: destination.id };
      },
    });
  }

  function editTeamScore(event: ScoringEvent, division: ScoringDivision, team: ScoringTeam) {
    editItem({
      kind: 'score', title: (team.score == null ? 'Add score for ' : 'Edit score for ') + team.name,
      score: team.score ?? null, submitLabel: 'Save final score',
      command: (score) => ({ ...teamPath(event, division, team), action: 'team.score.set', score }),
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
      if (command.action === 'division.add' && result.createdId) {
        divisionView = { eventId: result.eventId, divisionId: result.createdId, name: command.name };
        selectedDivisionId = result.createdId;
      }
      if (command.action === 'team.add') {
        selectedDivisionId = command.divisionId;
      }
      edit = null;
      notice = command.action === 'score.set' || command.action === 'team.score.set' ? 'Final score saved.' :
        command.action === 'team.move' ? 'Team moved with its scores.' : 'Event results updated.';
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

<section class="score-event-workspace" aria-labelledby="score-events-heading">
  <div class="score-event-heading score-events-heading">
    <h3 id="score-events-heading">{divisionView ? 'Manage division teams' : 'Scoring events'}</h3>
    {#if divisionView}
      <button type="button" class="crm-ui-button-secondary" on:click={() => divisionView = null}>All divisions</button>
    {:else}<button type="button" class="crm-ui-button-secondary" on:click={() => editItem({
      kind: 'event', title: 'New event', field: 'Event name', submitLabel: 'Create event',
      command: (name, divisions) => ({ action: 'event.add', name, divisions }),
    })}>+ New event</button>{/if}
  </div>
  {#if notice}<p class="score-event-notice" role="status">{notice}</p>{/if}
  {#if error}<p class="score-error" role="alert">{error} <button type="button" class="score-text-button" on:click={() => void load()}>Retry</button></p>{/if}
  {#if loading && !events.length}
    <p class="score-events-empty" role="status">Loading scoring events…</p>
  {/if}

  {#if divisionView && !loading && !managedDivision && !error}
    <p class="score-event-notice" role="status">This division is unavailable. Open All divisions to see the current list.</p>
  {/if}
  {#each (divisionView ? (managedEvent ? [managedEvent] : []) : events) as event (event.id)}
    <section class="score-event-card">
      <div class="score-event-tree-row score-event-banner">
        <h4>{event.name}</h4>
        {#if !divisionView}
          <ScoreEventActions label={'Actions for event ' + event.name} items={eventActions(event)} />
          <button type="button" class="score-icon" aria-label={'Delete event ' + event.name} on:click={() => remove('event', event, (withdrawn) => ({ ...eventPath(event), action: 'event.remove', withdrawn }))}>×</button>
        {/if}
      </div>
      <section class="score-event-divisions" aria-label={'Divisions for ' + event.name}>
        {#if !divisionView}<div class="score-event-heading">
          <h3>Divisions</h3>
          <button type="button" class="score-text-button" on:click={() => addDivision(event)}>+ Add division</button>
        </div>{/if}
        {#each (divisionView ? (managedDivision ? [managedDivision] : []) : event.divisions) as division (division.id)}
          {@const incoming = divisionView ? incomingTeams(event, division) : []}
          <div class="score-event-tree-row expanded">
            <h4>{division.name}</h4>
            {#if !divisionView}<button type="button" class="score-text-button" aria-label={'Manage teams in ' + division.name} on:click={() => manageDivision(event, division)}>Manage teams</button>{/if}
            <ScoreEventActions label={'Actions for division ' + division.name} items={divisionActions(event, division)} />
            <button type="button" class="score-icon" aria-label={'Delete division ' + division.name} on:click={() => remove('division', division, (withdrawn) => ({ ...divisionPath(event, division), action: 'division.remove', withdrawn }))}>×</button>
          </div>
          <section class="score-event-level" aria-label={'Teams in ' + division.name}>
            <div class="score-event-heading">
              <h3>Teams</h3>
              <div class="score-division-team-actions">
                {#if incoming.length}<button type="button" class="score-text-button" on:click={() => moveTeamHere(event, division, incoming)}>Move team here</button>{/if}
                <button type="button" class="score-text-button" on:click={() => addTeam(event, division)}>+ Add team</button>
              </div>
            </div>
            {#each division.teams as team (team.id)}
              {@const actions = teamActions(event, division, team)}
              <div class="score-event-tree-row">
                <h4>{team.name}</h4>
                {#if actions.length}
                  <ScoreEventActions label={'Actions for team ' + team.name} items={actions} />
                {/if}
                <button type="button" class="score-icon" aria-label={'Delete team ' + team.name} on:click={() => remove('team', team, (withdrawn) => ({ ...teamPath(event, division, team), action: 'team.remove', withdrawn }))}>×</button>
              </div>
              <div class="score-event-level">
                <div class="score-event-heading">
                  {#if team.score != null}<span>Team score <strong>{team.score}</strong></span>{/if}
                  <button type="button" class="score-text-button" aria-label={(team.score == null ? 'Add team score for ' : 'Edit team score for ') + team.name} on:click={() => editTeamScore(event, division, team)}>{team.score == null ? 'Add team score' : 'Edit team score'}</button>
                </div>
              </div>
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
            {/each}
          </section>
        {/each}
      </section>
    </section>
  {/each}

</section>
{#if edit}<ScoreEventEditor {edit} teams={availableTeams} {busy} error={editorError} onClose={closeEditor} onSave={(command) => void save(command)} />{/if}

{#if showImport}
  <ScoreEventImport {tenantId} {scope} onClose={() => {
    showImport = false;
    if (published) void load();
    published = false;
  }} onPublished={() => published = true} />
{/if}
