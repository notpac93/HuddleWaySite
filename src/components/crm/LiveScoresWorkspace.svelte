<script lang="ts">
  import { onMount } from 'svelte';
  import { activeTenantRole, tenantIdStore, userStore } from '../../lib/authStore';
  import { eventsStore } from '../../lib/services/DataStore';
  import { publicEventScoreLink } from '../../lib/crm/publicEventScoreLink';
  import { registerLiveRefresh } from '../../lib/crm/liveRefresh';
  import { liveScoresApi, type LiveScoreBoard, type ScoreEvent } from '../../lib/api/LiveScoresApi';
  import LiveScoreControl from './live-scores/LiveScoreControl.svelte';
  import './live-scores/live-scores.css';

  export let launch: { token: number; scope: string; event: ScoreEvent | null } | null = null;
  let boards: LiveScoreBoard[] = [];
  let selected = '';
  let all = false;
  let busy = false;
  let loading = false;
  let initialLoadComplete = false;
  let blocked = false;
  let error = '';
  let setup = false;
  let editing: LiveScoreBoard | null = null;
  let linkedEvent: ScoreEvent | null = null;
  let removing: LiveScoreBoard | null = null;
  let showImport = false;
  let divisionRefresh = 0;
  let mounted = false;
  let loadedScope = '';
  let generation = 0;
  let sequence = 0;
  let loadingSequence = 0;
  let consumedLaunch = 0;
  let eventWorkspace: Promise<typeof import("./live-scores/ScoreEventsWorkspace.svelte")> | undefined;
  let undo: Record<string, { participant: number; delta: number; playerId?: string; revision: number }> = {};
  $: authorized = ['owner', 'editor', 'platform_admin'].includes($activeTenantRole || '');
  $: canManageEvents = $activeTenantRole === 'owner';
  $: teamChallenges = $tenantIdStore === 'stem-it-up-sports';
  $: scope = authorized && $userStore?.uid && $tenantIdStore ? `${$userStore.uid}:${$tenantIdStore}` : '';
  $: if (canManageEvents && scope && !eventWorkspace) {
    eventWorkspace = import('./live-scores/ScoreEventsWorkspace.svelte');
  }
  $: if (mounted && loadedScope !== scope) bindScope(scope);
  $: eventOptions = $eventsStore.filter(e => e && typeof e.id === 'string' && typeof e.title === 'string').map(e => ({ id: e.id, title: e.title }));
  $: visible = all ? boards : boards.filter(b => b.id === selected);
  $: if (mounted && loadedScope === scope && scope && !loading && !error && launch && launch.scope === scope && launch.token !== consumedLaunch) consumeLaunch(launch);

  function bindScope(next: string) {
    loadedScope = next;
    generation++;
    sequence++;
    boards = []; selected = ''; undo = {}; setup = false; linkedEvent = null; editing = null; removing = null;
    showImport = false;
    error = ''; busy = false; loading = false; initialLoadComplete = false; blocked = false; loadingSequence = 0;
    if (next) void load();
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
    const existing = request.event ? boards.find(b => b.eventId === request.event?.id && b.status !== 'final') || boards.find(b => b.eventId === request.event?.id) : null;
    all = false;
    if (existing) selected = existing.id;
    else if (request.event) { linkedEvent = request.event; editing = null; setup = true; }
  }
  function newGame() { editing = null; linkedEvent = null; error = ''; setup = true; }
  function edit(board: LiveScoreBoard) {
    editing = canManageEvents && board.divisionParentBoardId ? boards.find(item => item.id === board.divisionParentBoardId) ?? null : board;
    if (!editing) { error = 'The parent game could not be loaded. Refresh and try again.'; return; }
    linkedEvent = null; error = ''; setup = true;
  }
  function removeTeam(board: LiveScoreBoard) {
    error = '';
    removing = board;
  }
  function scoreValues(board: LiveScoreBoard, participant: number, delta: number, playerId?: string) {
    return { action: 'score', participant, delta, playerId, ...(board.rosterRevision ? { rosterRevision: board.rosterRevision } : {}) };
  }
  async function mutate(values: Record<string, unknown>, board?: LiveScoreBoard, score?: { participant: number; delta: number; playerId?: string }) {
    if (!authorized || blocked || busy || !scope) return;
    const gen = generation, tenant = $tenantIdStore;
    busy = true; error = ''; sequence++;
    let reloadBoards = false;
    try {
      const saved = await liveScoresApi.save(tenant, values, board?.id);
      if (gen !== generation) return;
      boards = [saved, ...boards.filter(b => b.id !== saved.id)]; selected = saved.id;
      if (score) undo = { ...undo, [saved.id]: { ...score, revision: saved.revision } };
      else { const next = { ...undo }; delete next[saved.id]; undo = next; }
      if (Object.hasOwn(values, 'scoringEvent')) {
        divisionRefresh++;
        reloadBoards = Boolean(saved.divisionBoardIds?.length);
      }
      setup = false; editing = null; linkedEvent = null; removing = null;
    } catch (e) {
      if (gen === generation) {
        error = e instanceof Error ? e.message : 'The update could not be saved.';
        const status = Number((e as { status?: number })?.status);
        if ([401, 403].includes(status)) { boards = []; blocked = true; setup = false; removing = null; }
        else if (status === 409 && removing) {
          removing = null;
          busy = false;
          await load();
          if (gen === generation && !blocked) error = 'The board changed. Review the current teams and try again.';
        }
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
    const poll = () => { if (!document.hidden && !busy && !setup && !removing && !blocked) void load(); };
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
        {#if canManageEvents}<button type="button" class="crm-ui-button-secondary" disabled={blocked || !scope} on:click={() => showImport = true}>Import CSV</button>{/if}
        <button type="button" class="crm-ui-button-primary" disabled={busy || blocked || !scope} on:click={newGame}>+ New game</button>
      </div>
    {/if}
  </header>
  {@render liveBoards()}
  {#if canManageEvents && scope && $tenantIdStore}
    {#key scope}
      {#await eventWorkspace then module}
        {#if module}<svelte:component this={module.default} tenantId={$tenantIdStore} {scope} {divisionRefresh} bind:showImport />{/if}
      {:catch}
        <div class="score-error" role="alert">Scoring tools could not be opened. <button type="button" class="score-text-button" on:click={() => window.location.reload()}>Reload</button></div>
      {/await}
    {/key}
  {/if}
</section>
{#snippet liveBoards()}
  {#if canManageEvents}
    <div class="score-workspace-header score-boards-header">
      <h3>Live boards</h3>
    </div>
  {/if}
  {#if !authorized}<div role="status" class="score-empty">Live Scores is unavailable for this account.</div>
  {:else if loading}<div role="status" class="score-empty">Loading scores…</div>
  {:else}
    {#if error && !setup && !removing}<div class="score-error" role="alert">{error} <button type="button" class="score-text-button" on:click={() => void load()}>Retry</button></div>{/if}
    {#if boards.length}
      <nav class="score-game-picker" aria-label={teamChallenges ? 'Challenges' : 'Games'}>
        {#each boards as board (board.id)}<button type="button" class:active={selected === board.id && !all} aria-pressed={selected === board.id && !all} on:click={() => { selected = board.id; all = false; }}>{#if board.status === 'live'}<span class="score-live-dot" aria-hidden="true"></span>{/if}{board.title}{board.division ? ` · ${board.division}` : ''}</button>{/each}
        {#if boards.length > 1}<button type="button" class:active={all} aria-pressed={all} on:click={() => all = !all}>All {teamChallenges ? 'challenges' : 'games'}</button>{/if}
      </nav>
      <div class="score-controls-grid">{#each visible as board (board.id)}<LiveScoreControl {board} publicLink={publicEventScoreLink($tenantIdStore, $eventsStore.find(event => event.id === board.eventId))} eventName={board.scoringEventName || eventOptions.find(event => event.id === board.eventId)?.title} {busy} {teamChallenges} canEdit={authorized && !blocked} undoAvailable={undo[board.id]?.revision === board.revision} onEdit={() => edit(board)} onRemoveTeam={() => removeTeam(board)} onScore={(participant, delta, playerId) => void mutate(scoreValues(board, participant, delta, playerId), board, { participant, delta, playerId })} onAction={name => action(board, name)} />{/each}</div>
    {:else if !blocked}<div class="score-empty"><span class="score-empty-icon" aria-hidden="true">0 : 0</span><h3>Start your first {teamChallenges ? 'challenge' : 'game'}</h3></div>{/if}
  {/if}
{/snippet}
{#if setup && authorized}
  {#await import('./live-scores/LiveScoreSetup.svelte') then module}
    <svelte:component this={module.default} board={editing} event={linkedEvent} events={eventOptions} {teamChallenges} {busy} {error}
      divisionBoards={boards.filter(board => editing?.divisionBoardIds?.includes(board.id))}
      {canManageEvents}
      onClose={() => { if (!busy) { setup = false; error = ''; } }}
      onSave={(values) => void mutate(values, editing || undefined)} />
  {:catch}
    {@render dialogLoadError()}
  {/await}
{/if}
{#if removing && authorized}
  {#await import('./live-scores/RemoveScoreTeam.svelte') then module}
    <svelte:component this={module.default} board={removing} {busy} {error}
      onClose={() => { removing = null; error = ''; }}
      onRemove={(participant) => {
        if (removing) void mutate({ action: 'removeTeam', participant, revision: removing.revision }, removing);
      }} />
  {:catch}
    {@render dialogLoadError()}
  {/await}
{/if}
{#snippet dialogLoadError()}
  <div class="score-error" role="alert">Live Scores tools could not be opened. <button type="button" class="score-text-button" on:click={() => window.location.reload()}>Reload</button></div>
{/snippet}
