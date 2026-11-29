<script lang="ts">
  import { onMount } from 'svelte';
  import { activeTenantRole, tenantIdStore, userStore } from '../../lib/authStore';
  import { eventsStore } from '../../lib/services/DataStore';
  import { registerLiveRefresh } from '../../lib/crm/liveRefresh';
  import { liveScoresApi, type LiveScoreBoard, type ScoreEvent } from '../../lib/api/LiveScoresApi';
  import { findScoringEvent, scoreEventsApi, type ScoringEvent } from '../../lib/api/ScoreEventsApi';
  import ScoreEventDialog from './live-scores/ScoreEventDialog.svelte';
  import LiveScorePlacement from './live-scores/LiveScorePlacement.svelte';
  import LiveScoreSetup from './live-scores/LiveScoreSetup.svelte';
  import LiveScoreControl from './live-scores/LiveScoreControl.svelte';
  import './live-scores/live-scores.css';

  export let launch: { token: number; scope: string; event: ScoreEvent | null } | null = null;
  let boards: LiveScoreBoard[] = [];
  let selected = '';
  let placement: { board: LiveScoreBoard; start: boolean; scope: string } | null = null;
  let all = false;
  let busy = false;
  let loading = false;
  let initialLoadComplete = false;
  let blocked = false;
  let error = '';
  let setup = false;
  let editing: LiveScoreBoard | null = null;
  let linkedEvent: ScoreEvent | null = null;
  let mounted = false;
  let loadedScope = '';
  let generation = 0;
  let sequence = 0;
  let loadingSequence = 0;
  let consumedLaunch = 0;
  let eventEditor: { id?: string; division?: string; addDivision?: boolean; title: string } | null = null;
  let scoringEvents: ScoringEvent[] = [];
  let scoringEventsError = '';
  let scoringEventsRequest = 0;
  let importScores = false;
  let eventWorkspace: Promise<typeof import("./live-scores/ScoreEventsWorkspace.svelte")> | undefined;
  let undo: Record<string, { participant: number; delta: number; playerId?: string; revision: number }> = {};
  $: authorized = ['owner', 'editor', 'platform_admin'].includes($activeTenantRole || '');
  $: canManageEvents = $activeTenantRole === 'owner';
  $: teamChallenges = $tenantIdStore === 'stem-it-up-sports';
  $: scope = authorized && $userStore?.uid && $tenantIdStore ? `${$userStore.uid}:${$tenantIdStore}` : '';
  $: if (canManageEvents && scope && (eventEditor || importScores) && !eventWorkspace) {
    eventWorkspace = import('./live-scores/ScoreEventsWorkspace.svelte');
  }
  $: if (mounted && loadedScope !== scope) bindScope(scope);
  $: if (mounted && loadedScope === scope) void loadScoringEvents(scope, canManageEvents);
  $: eventOptions = $eventsStore.filter(e => e && typeof e.id === 'string' && typeof e.title === 'string').map(e => ({ id: e.id, title: e.title }));
  $: visible = all ? boards : boards.filter(b => b.id === selected);
  $: if (mounted && loadedScope === scope && scope && !loading && !error && launch && launch.scope === scope && launch.token !== consumedLaunch) consumeLaunch(launch);

  function bindScope(next: string) {
    loadedScope = next;
    eventEditor = null;
    importScores = false;
    generation++;
    sequence++;
    boards = []; selected = ''; undo = {}; placement = null; setup = false; linkedEvent = null; editing = null;
    error = ''; busy = false; loading = false; initialLoadComplete = false; blocked = false; loadingSequence = 0;
    if (next) void load();
    scoringEvents = [];
    scoringEventsError = '';
  }
  async function loadScoringEvents(requestScope: string, owner: boolean) {
    const request = ++scoringEventsRequest;
    const tenant = $tenantIdStore;
    scoringEventsError = '';
    if (requestScope !== loadedScope || !requestScope || !owner || !tenant) {
      scoringEvents = [];
      return;
    }
    try {
      const result = await scoreEventsApi.list(tenant);
      if (mounted && request === scoringEventsRequest) {
        scoringEvents = result.events.sort((a, b) => a.name.localeCompare(b.name));
      }
    } catch (cause) {
      if (mounted && request === scoringEventsRequest) {
        scoringEventsError = cause instanceof Error ? cause.message : 'Scoring events could not be loaded.';
      }
    }
  }
  function editEventStructure(eventName: string, division: string, addDivision = false) {
    const found = findScoringEvent(scoringEvents, eventName);
    eventEditor = found
      ? { id: found.id, title: 'Edit ' + found.name, division, addDivision }
      : { title: 'Edit event structure' };
  }
  function closeEventEditor() {
    eventEditor = null;
    void loadScoringEvents(scope, canManageEvents);
  }
  async function load() {
    if (!loadedScope || busy || loadingSequence) return;
    const gen = generation, request = ++sequence, tenant = $tenantIdStore;
    loadingSequence = request;
    loading = !initialLoadComplete;
    try {
      const result = await liveScoresApi.list(tenant);
      if (gen !== generation || request !== sequence) return;
      boards = result.sort((a, b) => ({ live: 0, draft: 1, final: 2 })[a.status] - ({ live: 0, draft: 1, final: 2 })[b.status]);
      if (!boards.some(b => b.id === selected)) selected = boards[0]?.id || '';
      blocked = false; error = '';
    } catch (e) {
      if (gen !== generation || request !== sequence) return;
      error = e instanceof Error ? e.message : 'Scores could not be loaded.';
      if ([401, 403].includes(Number((e as { status?: number })?.status))) { boards = []; blocked = true; }
    } finally {
      if (gen === generation && loadingSequence === request) { loading = false; initialLoadComplete = true; loadingSequence = 0; }
    }
  }
  function consumeLaunch(request: NonNullable<typeof launch>) {
    consumedLaunch = request.token;
    eventEditor = null;
    importScores = false;
    const existing = request.event ? boards.find(b => b.eventId === request.event?.id && b.status !== 'final') || boards.find(b => b.eventId === request.event?.id) : null;
    all = false;
    if (existing) selected = existing.id;
    else if (request.event) { linkedEvent = request.event; editing = null; setup = true; }
  }
  function newGame() { editing = null; linkedEvent = null; error = ''; setup = true; }
  function edit(board: LiveScoreBoard) { editing = board; linkedEvent = null; error = ''; setup = true; }
  async function mutate(values: Record<string, unknown>, board?: LiveScoreBoard, score?: { participant: number; delta: number; playerId?: string }) {
    if (!authorized || blocked || busy || !scope) return;
    const gen = generation, tenant = $tenantIdStore;
    busy = true; error = ''; sequence++;
    try {
      const saved = await liveScoresApi.save(tenant, values, board?.id);
      if (gen !== generation) return;
      boards = [saved, ...boards.filter(b => b.id !== saved.id)]; selected = saved.id;
      if (score) undo = { ...undo, [saved.id]: { ...score, revision: saved.revision } };
      else { const next = { ...undo }; delete next[saved.id]; undo = next; }
      setup = false; editing = null; linkedEvent = null;
    } catch (e) {
      if (gen === generation) {
        error = e instanceof Error ? e.message : 'The update could not be saved.';
        if ([401, 403].includes(Number((e as { status?: number })?.status))) { boards = []; blocked = true; setup = false; }
      }
    } finally { if (gen === generation) busy = false; }
  }
  function action(board: LiveScoreBoard, name: 'start' | 'finish' | 'undo') {
    if (name === 'start') { placement = { board, start: true, scope }; return; }
    if (name === 'undo') {
      const last = undo[board.id];
      if (last?.revision === board.revision) void mutate({ action: 'score', participant: last.participant, delta: -last.delta, playerId: last.playerId }, board);
    } else void mutate({ action: name }, board);
  }
  onMount(() => {
    mounted = true;
    const poll = () => { if (!document.hidden && !busy && !setup && !placement && !blocked) void load(); };
    const timer = window.setInterval(poll, 3000);
    const stopRefresh = registerLiveRefresh(load);
    return () => { mounted = false; generation++; window.clearInterval(timer); stopRefresh(); };
  });
</script>

<section class="live-scores-workspace" aria-labelledby="live-scores-title">
  <header class="score-workspace-header">
    <h2 class="crm-ui-page-title" id="live-scores-title">Live Scores</h2>
    {#if authorized}
      <div class="score-workspace-actions">
        {#if canManageEvents}
          <button type="button" class="crm-ui-button-secondary" on:click={() => importScores = true}>Import CSV</button>
        {/if}
        <button type="button" class="crm-ui-button-primary" disabled={busy || blocked} on:click={newGame}>+ New {teamChallenges ? 'challenge' : 'game'}</button>
      </div>
    {/if}
  </header>
  {#if canManageEvents && scope && (eventEditor || importScores)}
    {#key scope}
      {#await eventWorkspace}
        <div role="status" class="score-empty">Loading scoring tools…</div>
      {:then module}
        {#if module && $tenantIdStore}
          {#if importScores}
            <svelte:component this={module.default} tenantId={$tenantIdStore} {scope} showManager={false} showImport onCloseImport={(published: boolean) => { importScores = false; if (published) void loadScoringEvents(scope, canManageEvents); }} />
          {:else if eventEditor}
            <ScoreEventDialog title={eventEditor.title} wide onClose={closeEventEditor}>
              <svelte:component this={module.default} tenantId={$tenantIdStore} {scope} initialEventId={eventEditor.id ?? ''} initialDivisionName={eventEditor.division ?? ''} initialAddDivision={eventEditor.addDivision ?? false} />
            </ScoreEventDialog>
          {/if}
        {/if}
      {:catch}
        <div class="score-error" role="alert">Scoring tools could not be opened. <button type="button" class="score-text-button" on:click={() => window.location.reload()}>Reload</button></div>
      {/await}
    {/key}
  {/if}
  {#if canManageEvents && scoringEventsError}
    <div class="score-error" role="alert">{scoringEventsError} <button type="button" class="score-text-button" on:click={() => void loadScoringEvents(scope, canManageEvents)}>Retry scoring events</button></div>
  {/if}
  {#if canManageEvents && scoringEvents.length}
    <nav class="score-game-picker" aria-label="Scoring events">
      {#each scoringEvents as event (event.id)}
        <button type="button" aria-label={'Edit scoring event ' + event.name} on:click={() => eventEditor = { id: event.id, title: 'Edit ' + event.name }}><span aria-hidden="true">✎</span>{event.name}</button>
      {/each}
    </nav>
  {/if}
  {#if !authorized}<div role="status" class="score-empty">Live Scores is unavailable for this account.</div>
  {:else if loading}<div role="status" class="score-empty">Loading scores…</div>
  {:else}
    {#if error && !setup}<div class="score-error" role="alert">{error} <button type="button" class="score-text-button" on:click={() => void load()}>Retry</button></div>{/if}
    {#if boards.length}
      <nav class="score-game-picker" aria-label={teamChallenges ? 'Challenges' : 'Games'}>
        {#each boards as board (board.id)}<button type="button" class:active={selected === board.id && !all} aria-pressed={selected === board.id && !all} on:click={() => { selected = board.id; all = false; }}>{#if board.status === 'live'}<span class="score-live-dot" aria-hidden="true"></span>{/if}{board.title}{board.division ? ` · ${board.division}` : ''}</button>{/each}
        {#if boards.length > 1}<button type="button" class:active={all} aria-pressed={all} on:click={() => all = !all}>All {teamChallenges ? 'challenges' : 'games'}</button>{/if}
      </nav>
      <div class="score-controls-grid">{#each visible as board (board.id)}<LiveScoreControl {board} {busy} {teamChallenges} canEdit={authorized && !blocked} undoAvailable={undo[board.id]?.revision === board.revision} onEdit={() => edit(board)} onPlace={() => placement = { board, start: false, scope }} onScore={(participant, delta, playerId) => void mutate({ action: 'score', participant, delta, playerId }, board, { participant, delta, playerId })} onAction={name => action(board, name)} />{/each}</div>
    {:else if !blocked}<div class="score-empty"><span class="score-empty-icon" aria-hidden="true">0 : 0</span><h3>Start your first {teamChallenges ? 'challenge' : 'game'}</h3><button type="button" class="crm-ui-button-primary" on:click={newGame}>+ New {teamChallenges ? 'challenge' : 'game'}</button></div>{/if}
  {/if}
</section>
{#if setup && authorized}<LiveScoreSetup board={editing} event={linkedEvent} events={eventOptions} {scoringEvents} {teamChallenges} {busy} {error} onEditEventStructure={canManageEvents ? editEventStructure : undefined} onClose={() => { if (!busy) { setup = false; error = ''; } }} onSave={values => void mutate(values, editing || undefined)} />{/if}

{#if placement && authorized}<LiveScorePlacement tenantId={$tenantIdStore} board={placement.board} start={placement.start} onClose={() => placement = null} onDone={() => {
  const request = placement; placement = null;
  if (request?.start && request.scope === scope) void mutate({ action: 'start' }, request.board);
}} />{/if}
