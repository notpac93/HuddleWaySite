<script lang="ts">
  import { onMount } from 'svelte';
  import { activeTenantRole, tenantIdStore, userStore } from '../../lib/authStore';
  import { eventsStore } from '../../lib/services/DataStore';
  import { registerLiveRefresh } from '../../lib/crm/liveRefresh';
  import { liveScoresApi, type LiveScoreBoard, type ScoreEvent } from '../../lib/api/LiveScoresApi';
  import { liveScoreRosterApi } from '../../lib/api/LiveScoreRosterApi';
  import { BackendApiError } from '../../lib/api/BackendApi';
  import { scoreEventsApi, type DivisionScores, type ScoringChallenge, type ScoringDivision, type ScoringEvent } from '../../lib/api/ScoreEventsApi';
  import { scoreFade } from './live-scores/scoreMotion';
  import { groupScoreEvents } from './live-scores/scoreEventGroups';
  import LiveScoreControl from './live-scores/LiveScoreControl.svelte';
  import DivisionChallengeResults from './live-scores/DivisionChallengeResults.svelte';
  import './live-scores/live-scores.css';

  export let launch: { token: number; scope: string; event: ScoreEvent | null } | null = null;
  let boards: LiveScoreBoard[] = [];
  let selectedEvent = '';
  let selectedDivision = '';
  let results: ScoringEvent[] = [];
  let resultsError = '';
  let busy = false;
  let loading = false;
  let initialLoadComplete = false;
  let blocked = false;
  let error = '';
  let setup = false;
  let creating = false;
  let editing: LiveScoreBoard | null = null;
  let editingDivisions: LiveScoreBoard[] = [];
  let loadingLinks = false;
  let editingScoreEvent: ScoringEvent | undefined;
  let linkedEvent: ScoreEvent | null = null;
  let editDivisionBoardId = '';
  let editDivisionName: string | undefined;
  let removingParticipant: number | undefined;
  let resultEditEventId = '';
  let resultEditDivisionName: string | undefined;
  let resultSave: { input: string; id: string } | undefined;
  let showImport = false;
  let mounted = false;
  let loadedScope = '';
  let loadedCanManage = false;
  let generation = 0;
  let sequence = 0;
  let loadingSequence = 0;
  let consumedLaunch = 0;
  let undo: Record<string, { participant: number; delta: number; playerId?: string; revision: number }> = {};
  let finishingBoardId = '';
  $: authorized = ['owner', 'editor', 'platform_admin'].includes($activeTenantRole || '');
  $: canManageEvents = $activeTenantRole === 'owner';
  $: teamChallenges = $tenantIdStore === 'stem-it-up-sports';
  $: scope = authorized && $userStore?.uid && $tenantIdStore ? `${$userStore.uid}:${$tenantIdStore}` : '';
  $: if (mounted && (loadedScope !== scope || loadedCanManage !== canManageEvents)) bindScope(scope, canManageEvents);
  $: eventOptions = $eventsStore.filter(e => e && typeof e.id === 'string' && typeof e.title === 'string').map(e => ({ id: e.id, title: e.title }));
  $: groups = groupScoreEvents(boards, canManageEvents ? results : [], eventOptions);
  $: activeEvent = groups.find(group => group.key === selectedEvent) ?? groups[0];
  $: activeDivision = activeEvent?.divisions.find(division => division.key === selectedDivision) ?? activeEvent?.divisions[0];
  $: activeLiveBoards = activeDivision?.boards.filter(board => board.status === 'live') ?? [];
  $: liveChallengeBoard = activeLiveBoards[0];
  $: if (finishingBoardId && !activeLiveBoards.some(board => board.id === finishingBoardId)) finishingBoardId = '';
  $: challengeNames = [...(activeDivision?.results?.emptyChallenges ?? []), ...(activeDivision?.results?.teams.flatMap(team => team.challenges.map(challenge => challenge.name)) ?? [])].map(name => name.trim().replace(/\s+/g, ' ').toLowerCase());
  $: legacyScoreLabel = challengeNames.length ? (challengeNames.includes('challenge 1') ? 'Game score' : 'Challenge 1') : 'Teams';
  $: editingResult = results.find(event => event.id === resultEditEventId);
  $: if (mounted && loadedScope === scope && scope && !loading && !error && launch && launch.scope === scope && launch.token !== consumedLaunch) consumeLaunch(launch);

  function bindScope(next: string, manageEvents: boolean) {
    loadedScope = next;
    loadedCanManage = manageEvents;
    generation++;
    sequence++;
    boards = []; results = []; selectedEvent = ''; selectedDivision = ''; undo = {};
    setup = false; creating = false; linkedEvent = null; editing = null; editingDivisions = []; loadingLinks = false; removingParticipant = undefined; resultEditEventId = ''; showImport = false; resultsError = '';
    error = ''; busy = false; loading = false; initialLoadComplete = false; blocked = false; loadingSequence = 0;
    if (next) {
      void load();
      if (manageEvents) void loadResults();
    }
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
      blocked = false; error = '';
    } catch (e) {
      if (gen !== generation || request !== sequence) return;
      error = e instanceof Error ? e.message : 'Scores could not be loaded.';
      if ([401, 403].includes(Number((e as { status?: number })?.status))) { boards = []; results = []; blocked = true; }
    } finally {
      if (gen === generation && loadingSequence === request) { loading = false; initialLoadComplete = true; loadingSequence = 0; }
    }
  }
  let resultsSequence = 0;
  async function loadResults() {
    const gen = generation, request = ++resultsSequence;
    try {
      const reply = await scoreEventsApi.list($tenantIdStore);
      if (gen !== generation || request !== resultsSequence) return;
      results = reply.events;
      resultsError = '';
    } catch (cause) {
      if (gen === generation && request === resultsSequence) {
        resultsError = cause instanceof Error ? cause.message : 'Event results could not be loaded.';
      }
    }
  }
  function selectBoard(boardId: string) {
    for (const group of groupScoreEvents(boards, canManageEvents ? results : [], eventOptions)) {
      const division = group.divisions.find(item => item.boards.some(board => board.id === boardId));
      if (division) {
        selectedEvent = group.key;
        selectedDivision = division.key;
        return;
      }
    }
  }
  function consumeLaunch(request: NonNullable<typeof launch>) {
    consumedLaunch = request.token;
    const existing = request.event ? boards.find(b => b.eventId === request.event?.id && b.status !== 'final') || boards.find(b => b.eventId === request.event?.id) : null;
    if (existing) selectBoard(existing.id);
    else if (request.event) { newGame(); linkedEvent = request.event; }
  }
  function newGame() {
    editing = null; editingScoreEvent = undefined; linkedEvent = null; editDivisionBoardId = ''; editDivisionName = undefined; error = '';
    creating = true;
    setup = false;
  }
  async function copied(eventId: string) {
    selectedEvent = 'event:' + eventId;
    selectedDivision = '';
    creating = false;
    linkedEvent = null;
    await Promise.all([loadResults(), load()]);
  }
  async function editSelected() {
    if (loadingLinks) return;
    const board = activeDivision?.boards[0] ?? (!(activeDivision?.results?.teams.length || activeDivision?.results?.emptyChallenges?.length) ? activeEvent?.divisions.flatMap(division => division.boards)[0] : undefined);
    if (board) {
      const root = canManageEvents && board.divisionParentBoardId ? boards.find(item => item.id === board.divisionParentBoardId) : board;
      if (!root) { error = 'The parent game could not be loaded. Refresh and try again.'; return; }
      const gen = generation;
      const tenantId = $tenantIdStore;
      const division = activeDivision;
      const event = activeEvent;
      const children = boards.filter(item => root.divisionBoardIds?.includes(item.id));
      loadingLinks = true;
      try {
        const [main, ...divisions] = await Promise.all([root, ...children].map(item =>
          item.hasRosterLinks ? liveScoreRosterApi.board(tenantId, item) : Promise.resolve(item)));
        if (gen !== generation || tenantId !== $tenantIdStore || creating) return;
        editing = main;
        editingDivisions = divisions;
        editingScoreEvent = event?.results;
        editDivisionBoardId = division?.boards.length ? board.id : '';
        editDivisionName = division?.name;
        linkedEvent = null; error = ''; setup = true;
      } catch {
        if (gen === generation) error = 'Player links could not be loaded.';
      } finally { if (gen === generation) loadingLinks = false; }
    } else if (canManageEvents && activeEvent?.results) {
      resultEditEventId = activeEvent.results.id;
      resultEditDivisionName = activeDivision?.results?.name;
      resultSave = undefined;
      error = '';
    }
  }
  async function saveResults(event: ScoringEvent, name: string, divisions: DivisionScores[]) {
    if (busy || !canManageEvents) return;
    const gen = generation;
    busy = true;
    error = '';
    try {
      const command = { action: 'event.save_divisions' as const, eventId: event.id, revision: event.revision, name, divisions };
      const input = JSON.stringify(command);
      if (resultSave?.input !== input) resultSave = { input, id: crypto.randomUUID() };
      await scoreEventsApi.mutate($tenantIdStore, resultSave.id, command);
      if (gen !== generation) return;
      resultEditEventId = '';
      await loadResults();
    } catch (cause) {
      if (gen === generation) {
        error = cause instanceof Error ? cause.message : 'Scores could not be saved.';
        if (cause instanceof BackendApiError && cause.code === 'stale_score_event') {
          resultEditEventId = '';
          await loadResults();
        }
      }
    } finally {
      if (gen === generation) busy = false;
    }
  }
  function scoreValues(board: LiveScoreBoard, participant: number, delta: number, playerId?: string) {
    return { action: 'score', participant, delta, playerId, ...(board.rosterRevision ? { rosterRevision: board.rosterRevision } : {}) };
  }
  async function adjustChallenge(event: ScoringEvent, division: ScoringDivision, teamId: string, challenge: ScoringChallenge, delta: number) {
    if (!canManageEvents || !liveChallengeBoard || busy || blocked) return;
    const score = (challenge.score ?? 0) + delta;
    if (score < 0 || score > 999999) return;
    const gen = generation;
    busy = true;
    error = '';
    try {
      await scoreEventsApi.mutate($tenantIdStore, crypto.randomUUID(), {
        action: 'score.set', eventId: event.id, revision: event.revision, divisionId: division.id,
        teamId, challengeId: challenge.id, score,
      });
      if (gen === generation) await loadResults();
    } catch (cause) {
      if (gen !== generation) return;
      error = cause instanceof Error ? cause.message : 'The challenge score could not be saved.';
      if (cause instanceof BackendApiError && cause.code === 'stale_score_event') await loadResults();
    } finally {
      if (gen === generation) busy = false;
    }
  }
  async function mutate(values: Record<string, unknown>, board?: LiveScoreBoard, score?: { participant: number; delta: number; playerId?: string }) {
    if (!authorized || blocked || busy || !scope) return;
    const gen = generation, tenant = $tenantIdStore;
    busy = true; error = ''; sequence++;
    let reloadBoards = false;
    try {
      const saved = await liveScoresApi.save(tenant, values, board?.id);
      if (gen !== generation) return;
      boards = boards.some(b => b.id === saved.id) ? boards.map(b => b.id === saved.id ? saved : b) : [saved, ...boards];
      selectBoard(editDivisionBoardId && setup && boards.some(b => b.id === editDivisionBoardId) ? editDivisionBoardId : saved.id);
      if (score) undo = { ...undo, [saved.id]: { ...score, revision: saved.revision } };
      else { const next = { ...undo }; delete next[saved.id]; undo = next; }
      if (Object.hasOwn(values, 'scoringEvent')) {
        if (canManageEvents) void loadResults();
        reloadBoards = Boolean(saved.divisionBoardIds?.length);
      }
      setup = false; creating = false; editing = null; linkedEvent = null; removingParticipant = undefined;
    } catch (e) {
      if (gen === generation) {
        error = e instanceof Error ? e.message : 'The update could not be saved.';
        if (e instanceof BackendApiError && e.code === 'stale_score_event') {
          setup = false;
          await loadResults();
        }
        const status = Number((e as { status?: number })?.status);
        if ([401, 403].includes(status)) { boards = []; results = []; blocked = true; setup = false; creating = false; removingParticipant = undefined; }
      }
    } finally {
      if (gen === generation) {
        busy = false;
        if (reloadBoards) void load();
      }
    }
  }
  function action(board: LiveScoreBoard, name: 'start' | 'finish' | 'undo') {
    if (name === 'undo') {
      const last = undo[board.id];
      if (last?.revision === board.revision) void mutate(scoreValues(board, last.participant, -last.delta, last.playerId), board);
    } else void mutate({ action: name }, board);
  }
  onMount(() => {
    mounted = true;
    const poll = () => {
      if (document.hidden || busy || setup || editingResult || creating || blocked) return;
      void load();
      if (liveChallengeBoard && challengeNames.length && canManageEvents) void loadResults();
    };
    const timer = window.setInterval(poll, 3000);
    const stopRefresh = registerLiveRefresh(load);
    return () => { mounted = false; generation++; window.clearInterval(timer); stopRefresh(); };
  });
</script>

<section class="live-scores-workspace" class:has-live-footer={authorized && !blocked && !creating && !loading && activeLiveBoards.length > 0} aria-labelledby="live-scores-title">
  {#if creating && authorized && !blocked}
    {#key scope}
      {#await import('./live-scores/NewLiveScoreGame.svelte') then module}
        <svelte:component this={module.default} tenantId={$tenantIdStore}
          event={linkedEvent ? eventOptions.find(item => item.id === linkedEvent?.id) ?? linkedEvent : null}
          events={eventOptions} {canManageEvents} {teamChallenges} {busy} {error}
          onClose={() => { creating = false; linkedEvent = null; error = ''; }}
          onSave={(values) => mutate(values)} onCopied={(eventId) => void copied(eventId)} />
      {:catch}
        {@render dialogLoadError()}
      {/await}
    {/key}
  {:else}
  <div class="score-workspace-content">
  <header class="score-workspace-header">
    <h2 class="crm-ui-page-title" id="live-scores-title">Live Scores</h2>
    {#if authorized}
      <div class="score-workspace-actions">
        {#if canManageEvents}<button type="button" class="crm-ui-button-secondary" disabled={blocked || !scope} on:click={() => showImport = true}>Import CSV</button>{/if}
        <button type="button" class="crm-ui-button-primary" disabled={busy || blocked || !scope} on:click={newGame}>+ New game</button>
      </div>
    {/if}
  </header>
  {#if !authorized}
    <div role="status" class="score-empty">Live Scores is unavailable for this account.</div>
  {:else if loading}
    <div role="status" class="score-empty">Loading scores…</div>
  {:else}
    {#if error && !setup}<div class="score-error" role="alert">{error} <button type="button" class="score-text-button" on:click={() => void load()}>Retry</button></div>{/if}
    {#if resultsError && !blocked}<div class="score-error" role="alert">{resultsError} <button type="button" class="score-text-button" on:click={() => void loadResults()}>Retry</button></div>{/if}
    {#if activeEvent && !blocked}
      <nav class="score-game-picker" aria-label="Events">
        {#each groups as group (group.key)}
          <button type="button" aria-pressed={activeEvent.key === group.key} on:click={() => {
            if (activeEvent?.key !== group.key) { selectedEvent = group.key; selectedDivision = ''; }
          }}>{group.name}</button>
        {/each}
      </nav>
      <article class="score-control" aria-label={activeEvent.name}>
        <div class="score-card-toolbar">
          {#if activeEvent.divisions.some(division => division.name) || activeEvent.divisions.length > 1}
            <div class="score-card-divisions" role="group" aria-label="Divisions">
              {#each activeEvent.divisions as division (division.key)}
                <button type="button" aria-pressed={activeDivision?.key === division.key} on:click={() => selectedDivision = division.key}>{division.name || 'Unassigned'}</button>
              {/each}
            </div>
          {/if}
          <button class="score-icon" type="button" aria-label={'Edit ' + activeEvent.name} disabled={busy} on:click={editSelected}>✎</button>
        </div>
        {#key activeEvent.key + ":" + (activeDivision?.key ?? "")}
          <div in:scoreFade>
            {#if !activeDivision?.boards.length && !challengeNames.length &&
                !activeDivision?.results?.teams.some(team => team.score != null)}
              <h3>Teams</h3>
            {/if}
            {#each activeDivision?.boards ?? [] as board (board.id)}
              {#if board.primaryChallengeName !== null}<h3>{board.primaryChallengeName ?? legacyScoreLabel}</h3>{/if}
              <LiveScoreControl {board} {busy} {teamChallenges} canEdit={!blocked}
                undoAvailable={undo[board.id]?.revision === board.revision}
                onScore={(participant, delta, playerId) => void mutate(scoreValues(board, participant, delta, playerId), board, { participant, delta, playerId })}
                onAction={name => action(board, name)} />
            {/each}
            {#if activeDivision?.results && (activeDivision.results.teams.length || activeDivision.results.emptyChallenges?.length)}
              {#key activeDivision.results.id}
                {@const division = activeDivision.results}
                <DivisionChallengeResults {division} showOverall={!activeDivision.boards.length || !challengeNames.length && !activeDivision.boards.some(board => board.rosterFromHistory)}
                  liveBoard={liveChallengeBoard} {busy}
                  onScore={(teamId, challenge, delta) => activeEvent?.results && void adjustChallenge(activeEvent.results, division, teamId, challenge, delta)} />
              {/key}
            {:else if !activeDivision?.boards.length}
              <p class="score-no-teams">No teams yet.</p>
            {/if}
          </div>
        {/key}
      </article>
    {:else if !blocked}
      <div class="score-empty"><h3>Start your first {teamChallenges ? 'challenge' : 'game'}</h3></div>
    {/if}
  {/if}
  </div>
  {#if authorized && !blocked && !loading && activeLiveBoards.length}
    <footer class="score-live-footer" aria-label="Live game actions">
      {#each activeLiveBoards as board (board.id)}
        {#if finishingBoardId === board.id}
          <div class="score-finish" in:scoreFade><strong>End game?</strong><button type="button" class="crm-ui-button-secondary" disabled={busy} on:click={() => finishingBoardId = ''}>Keep live</button><button type="button" class="crm-ui-button-primary" disabled={busy} on:click={() => action(board, 'finish')}>End game</button></div>
        {:else}
          <button type="button" class="score-text-button" aria-label={activeLiveBoards.length === 1 ? 'Finish' : 'Finish ' + board.title}
            disabled={busy} on:click={() => finishingBoardId = board.id}>Finish</button>
        {/if}
      {/each}
    </footer>
  {/if}
  {/if}
</section>
{#if setup && authorized}
  {#await import('./live-scores/LiveScoreSetup.svelte') then module}
    <svelte:component this={module.default} board={editing} event={linkedEvent} events={eventOptions} {teamChallenges} {busy} {error}
      scoringResult={editingScoreEvent}
      divisionBoards={editingDivisions}
      initialDivisionBoardId={editDivisionBoardId}
      initialDivisionName={editDivisionName}
      {canManageEvents}
      onClose={() => { if (!busy && removingParticipant === undefined) { setup = false; error = ''; } }}
      onRemoveTeam={(participant) => { removingParticipant = participant; error = ''; }}
      onSave={(values) => void mutate(values, editing || undefined)} />
  {:catch}
    {@render dialogLoadError()}
  {/await}
{/if}
{#if editing && removingParticipant !== undefined && !blocked}
  {#await import('./live-scores/RemoveScoreTeam.svelte') then module}
    <svelte:component this={module.default} board={editing} participant={removingParticipant} {busy} {error}
      onClose={() => { removingParticipant = undefined; error = ''; }}
      onRemove={(participant) => {
        if (editing) void mutate({ action: 'removeTeam', participant, revision: editing.revision }, editing);
      }} />
  {:catch}
    {@render dialogLoadError()}
  {/await}
{/if}
{#if showImport && canManageEvents && !blocked}
  {#key scope}
    {#await import('./live-scores/ScoreEventImport.svelte') then module}
      <svelte:component this={module.default} tenantId={$tenantIdStore} {scope} onClose={() => showImport = false} onPublished={() => void loadResults()} />
    {:catch}
      {@render dialogLoadError()}
    {/await}
  {/key}
{/if}
{#if editingResult && canManageEvents && !blocked}
  {#await import('./live-scores/LiveScoreSetup.svelte') then module}
    <svelte:component this={module.default} scoringResult={editingResult} initialDivisionName={resultEditDivisionName} {busy} {error}
      canManageEvents resultOnly {teamChallenges} onSave={() => {}}
      onClose={() => { resultEditEventId = ''; error = ''; }}
      onSaveResults={(name, divisions) => void saveResults(editingResult, name, divisions)} />
  {:catch}
    {@render dialogLoadError()}
  {/await}
{/if}
{#snippet dialogLoadError()}
  <div class="score-error" role="alert">Live Scores tools could not be opened. <button type="button" class="score-text-button" on:click={() => window.location.reload()}>Reload</button></div>
{/snippet}
