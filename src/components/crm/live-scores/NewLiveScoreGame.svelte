<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { scoreFade, scoreRow } from './scoreMotion';
  import { BackendApiError } from '../../../lib/api/BackendApi';
  import { scoreEventsApi, type GameCopyPreview, type PastGame } from '../../../lib/api/ScoreEventsApi';
  import type { LiveScorePlayer, ScoreEvent } from '../../../lib/api/LiveScoresApi';
  import ScoreTeamPlayers from './ScoreTeamPlayers.svelte';
  import CopiedDivisionResults from './CopiedDivisionResults.svelte';
  import './game-division-editor.css';

  export let tenantId: string;
  export let event: ScoreEvent | null = null;
  export let events: ScoreEvent[] = [];
  export let canManageEvents = false;
  export let teamChallenges = false;
  export let busy = false;
  export let error = '';
  export let onClose: () => void;
  export let onSave: (payload: Record<string, unknown>) => Promise<void>;
  export let onCopied: (id: string) => void;

  const draftTeam = () => ({ id: crypto.randomUUID(), name: '', players: [] as LiveScorePlayer[] });
  const division = (teams = [draftTeam(), draftTeam()]) => ({ id: crypto.randomUUID(), name: '', teams });
  let divisions = [division()];
  let divisionIndex = 0;
  let title = event?.title ?? '';
  let step: 'details' | 'games' | 'scores' | 'preview' = 'details';
  let selected: string[] = [];
  let applied: string[] = [];
  let includeScores: boolean | null = null;
  let removedTeamIds: string[] = [];
  let games: PastGame[] = [];
  let next: number | null = null;
  let loaded = false;
  let working = false;
  let localError = '';
  let review: GameCopyPreview | null = null;
  let resultDivision = '';
  let menu: HTMLDetailsElement;
  let retry: { key: string; id: string } | undefined;
  let nameInput: HTMLInputElement;
  let divisionInput: HTMLInputElement;
  let roster: HTMLDivElement;
  let heading: HTMLHeadingElement;
  let backButton: HTMLButtonElement;
  let active = true;
  onDestroy(() => { active = false; });
  const nameKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  $: current = divisions[divisionIndex];
  $: visibleDivisions = (review?.event.divisions ?? []).map(group => ({
    ...group, teams: group.teams.filter(team => !removedTeamIds.includes(team.id)),
  }));
  $: result = visibleDivisions.find(item => item.id === resultDivision) ?? visibleDivisions[0];
  $: remainingTeams = visibleDivisions.reduce((count, division) => count + division.teams.length, 0);
  $: locked = busy || working;

  async function go(nextStep: typeof step) {
    step = nextStep;
    await tick();
    if (nextStep === 'details') nameInput?.focus();
    else heading?.focus();
  }

  function back() {
    localError = '';
    switch (step) {
      case 'preview':
        selected = [...applied];
        void go('scores');
        break;
      case 'scores': void go('games'); break;
      case 'games': void go('details'); break;
      case 'details': onClose(); break;
    }
  }

  async function loadGames(offset = 0) {
    working = true;
    localError = '';
    try {
      const page = await scoreEventsApi.pastGames(tenantId, offset);
      games = offset ? [...games, ...page.games.filter(game => !games.some(previous => previous.id === game.id))] : page.games;
      next = page.nextOffset;
      loaded = true;
    } catch (cause) {
      localError = cause instanceof Error ? cause.message : 'Past games could not be loaded.';
    } finally {
      working = false;
    }
  }

  async function openGames() {
    localError = '';
    selected = [...applied];
    await go('games');
    if (!loaded) await loadGames();
  }

  async function preview(withScores: boolean, sources = selected) {
    if (!sources.length || working) return;
    working = true;
    localError = '';
    try {
      const refreshed = await scoreEventsApi.previewCopy(tenantId, sources, withScores);
      const teamIds = new Set(refreshed.event.divisions.flatMap(group => group.teams.map(team => team.id)));
      const keptExclusions = removedTeamIds.filter(id => teamIds.has(id));
      removedTeamIds = keptExclusions.length < teamIds.size ? keptExclusions : [];
      includeScores = withScores;
      review = refreshed;
      applied = [...sources];
      await go('preview');
    } catch (cause) {
      localError = cause instanceof Error ? cause.message : 'Scores could not be previewed.';
    } finally {
      working = false;
    }
  }

  async function save() {
    if (locked || !title.trim()) {
      if (!locked) { localError = 'Enter a game name.'; nameInput?.focus(); }
      return;
    }
    localError = '';
    if (step === 'preview' && review && includeScores !== null) {
      const withScores = includeScores;
      working = true;
      let refresh = false;
      try {
        const input = { name: title.trim(), sources: applied, includeScores: withScores, removedTeamIds,
          fingerprint: review.fingerprint, scheduleEventId: event?.id ?? null };
        const key = JSON.stringify(input);
        if (retry?.key !== key) retry = { key, id: crypto.randomUUID() };
        const saved = await scoreEventsApi.applyCopy(tenantId, { ...input, operationId: retry.id });
        if (active) onCopied(saved.eventId);
      } catch (cause) {
        refresh = cause instanceof BackendApiError && cause.code === 'stale_score_event';
        localError = cause instanceof Error ? cause.message : 'The game could not be created.';
      } finally {
        working = false;
      }
      if (refresh) {
        await preview(withScores, applied);
        if (!localError) localError = 'Past games changed. Review the updated preview before creating the game.';
      }
      return;
    }
    const names = divisions.map(group => nameKey(group.name));
    if (divisions.length > 1 && (names.some(name => !name) || new Set(names).size !== names.length)) {
      localError = 'Enter a different name for each division.';
      return;
    }
    const groups = divisions.map(group => ({ name: group.name.trim(),
      teams: group.teams.filter(team => team.name.trim()).map(team => ({ name: team.name.trim(),
        ...(team.players.length ? { players: team.players.map(player => ({ ...player, name: player.name.trim() })) } : {}),
      })),
    }));
    const invalid = groups.findIndex((group, index) => (index === 0 && group.teams.length < (canManageEvents ? 1 : 2)) ||
      new Set(group.teams.map(team => nameKey(team.name))).size !== group.teams.length ||
      divisions[index].teams.some(team => team.players.length && (!team.name.trim() || team.players.some(player => !player.name.trim()))));
    if (invalid !== -1) {
      divisionIndex = invalid;
      localError = 'Enter a different name for each team.';
      return;
    }
    const matches = events.filter(item => nameKey(item.title) === nameKey(title));
    const values = { title: title.trim(), eventId: event?.id ?? (matches.length === 1 ? matches[0].id : null),
      display: groups[0].teams.length === 2 ? 'duel' : 'bars' };
    await onSave(canManageEvents
      ? { ...values, scoringEvent: { unifiedName: true, inlineDivisions: groups } }
      : { ...values, division: groups[0].name, names: groups[0].teams.map(team => team.name),
        ...(groups[0].teams.some(team => team.players?.length) ? { players: groups[0].teams.map(team => team.players ?? []) } : {}),
      });
  }

  async function add(kind: 'team' | 'division') {
    menu.open = false;
    if (kind === 'team') {
      current.teams = [...current.teams, draftTeam()];
      divisions = divisions;
      await tick();
      roster?.querySelector<HTMLInputElement>('.editable-team:last-child input')?.focus();
    } else {
      divisions = [...divisions, division([])];
      divisionIndex = divisions.length - 1;
      await tick();
      divisionInput?.focus();
    }
  }

  function selectGame(id: string, checked: boolean) {
    selected = checked ? [...selected, id] : selected.filter(value => value !== id);
  }

  async function removeDraftTeam(index: number) {
    current.teams = current.teams.filter((_, position) => position !== index);
    divisions = divisions;
    await tick();
    const fields = roster?.querySelectorAll<HTMLInputElement>('.editable-team:not([inert]) input');
    (fields?.[Math.min(index, fields.length - 1)] ?? menu?.querySelector('summary'))?.focus();
  }

  async function removePreviewTeam(id: string) {
    if (locked || remainingTeams <= 1 || removedTeamIds.includes(id)) return;
    removedTeamIds = [...removedTeamIds, id];
    await tick();
    (roster?.querySelector('button:not(:disabled):not([inert] *)') ?? backButton)?.focus();
  }
</script>

<div class="new-score-game">
  <header class="new-game-heading">
    <button type="button" class="score-text-button" bind:this={backButton} disabled={locked} on:click={back}><span aria-hidden="true">‹</span> Back</button>
    <h2 id="live-scores-title" class="crm-ui-page-title">New game</h2>
  </header>

  {#if step === 'games'}
    <section class="score-control copy-picker" in:scoreFade>
      <h3 tabindex="-1" bind:this={heading}>Select past games</h3>
      {#if loaded && !games.length}<p class="score-no-teams">No past games yet.</p>{/if}
      <div class="copy-games">
        {#each games as game (game.id)}
          <label>
            <input type="checkbox" checked={selected.includes(game.id)} disabled={locked || (selected.length >= 25 && !selected.includes(game.id))}
              on:change={e => selectGame(game.id, e.currentTarget.checked)} />
            {game.name}
          </label>
        {/each}
      </div>
      {#if localError}<p class="score-error" role="alert">{localError}</p>{/if}
      <footer>
        {#if next !== null || (!loaded && localError)}
          <button type="button" class="crm-ui-button-secondary" disabled={locked} on:click={() => void loadGames(next ?? 0)}>{loaded ? 'More games' : 'Retry'}</button>
        {/if}
        <button type="button" class="crm-ui-button-primary" disabled={locked || !selected.length} on:click={() => void go('scores')}>
          {working ? 'Loading…' : 'Continue'}
        </button>
      </footer>
    </section>
  {:else if step === 'scores'}
    <section class="score-control copy-picker" in:scoreFade>
      <div class="copy-choice">
        <h3 id="include-scores" tabindex="-1" bind:this={heading}>Include scores?</h3>
        <div role="group" aria-labelledby="include-scores">
          <button type="button" class="crm-ui-button-secondary" aria-pressed={includeScores === true} disabled={locked} on:click={() => void preview(true)}>Yes</button>
          <button type="button" class="crm-ui-button-secondary" aria-pressed={includeScores === false} disabled={locked} on:click={() => void preview(false)}>No</button>
        </div>
      </div>
      {#if localError}<p class="score-error" role="alert">{localError}</p>{/if}
    </section>
  {:else}
    <form on:submit|preventDefault={() => void save()}>
      <section class="score-control new-game-form" in:scoreFade>
        {#if step === 'details' && canManageEvents}
          <div class="copy-choice">
            <h3>Use History?</h3>
            <div role="group" aria-label="Use History?">
              <button type="button" class="crm-ui-button-secondary" disabled={locked} on:click={() => void openGames()}>Yes</button>
              <button type="button" class="crm-ui-button-primary" aria-pressed="true" disabled={locked} on:click={() => {
                applied = [];
                includeScores = null;
                removedTeamIds = [];
                nameInput?.focus();
              }}>No</button>
            </div>
          </div>
        {/if}
        <label class="game-name">Game name
          <input bind:this={nameInput} bind:value={title} required maxlength="80" disabled={locked} />
        </label>
        {#if step === 'preview'}
          <div class="copy-choice">
            <h3 tabindex="-1" bind:this={heading}>Preview</h3>
            {#if includeScores === false}<span>No scores</span>{/if}
          </div>
          <div class="score-card-toolbar">
            <div class="score-card-divisions" role="group" aria-label="Divisions">
              {#each visibleDivisions as group (group.id)}
                <button type="button" aria-pressed={result?.id === group.id} on:click={() => resultDivision = group.id}>{group.name}</button>
              {/each}
            </div>
          </div>
          <h3>Teams</h3>
          <div bind:this={roster}>
            {#if result?.teams.length}
              <CopiedDivisionResults division={result} onRemoveTeam={id => void removePreviewTeam(id)} removalDisabled={locked || remainingTeams <= 1} />
            {:else}
              <p class="score-no-teams">No teams yet.</p>
            {/if}
          </div>
        {:else}
          <div class="score-card-toolbar">
            <div class="score-card-divisions" role="group" aria-label="Divisions">
              {#each divisions as group, index (group.id)}
                {#if index === divisionIndex}
                  <input class="division-name" bind:this={divisionInput} bind:value={group.name} aria-label="Division name"
                    placeholder={'Division ' + (index + 1)} maxlength="80" disabled={locked} />
                {:else}
                  <button type="button" aria-pressed="false" disabled={locked} on:click={() => divisionIndex = index}>{group.name || 'Division ' + (index + 1)}</button>
                {/if}
              {/each}
            </div>
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape closes the native disclosure.) -->
            <details class="score-add-menu" bind:this={menu} on:focusout={e => {
              if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false;
            }} on:keydown={e => {
              if (e.key === 'Escape' && menu.open) {
                e.preventDefault();
                menu.open = false;
                menu.querySelector('summary')?.focus();
              }
            }}>
              <summary class="crm-ui-button-secondary">+ Add <span aria-hidden="true">⌄</span></summary>
              <div role="group" aria-label="Add to game">
                <button type="button" disabled={locked || current.teams.length >= (canManageEvents ? 50 : 8)} on:click={() => void add('team')}>Add team</button>
                {#if canManageEvents}
                  <button type="button" disabled={locked || divisions.length >= 50} on:click={() => void add('division')}>Add division</button>
                {/if}
              </div>
            </details>
          </div>
          <h3>Teams</h3>
          <div class="score-teams" bind:this={roster}>
            {#each current.teams as team, index (team.id)}
              <div class="score-result-team" transition:scoreRow>
                <div class="editable-team">
                <input aria-label={'Team ' + (index + 1)} placeholder={'Team ' + (index + 1)}
                  bind:value={team.name} maxlength="40" disabled={locked} />
                <button type="button" class="score-icon" disabled={locked}
                  aria-label={'Remove ' + (team.name.trim() || 'Team ' + (index + 1))} on:click={() => void removeDraftTeam(index)}>×</button>
                </div>
                {#if !teamChallenges}<ScoreTeamPlayers players={team.players} team={team.name}
                  gamePlayers={current.teams.flatMap(item => item.players)} disabled={locked}
                  onChange={players => { team.players = players; divisions = divisions; }} />{/if}
              </div>
            {:else}
              <p class="score-no-teams">No teams yet.</p>
            {/each}
          </div>
        {/if}
        {#if localError || error}<p class="score-error" role="alert">{localError || error}</p>{/if}
      </section>
      <footer class="new-game-footer"><button class="crm-ui-button-primary" disabled={locked}>{locked ? 'Saving…' : 'Create game'}</button></footer>
    </form>
  {/if}
</div>

<style>
  .new-score-game, .new-game-heading, .new-game-form { display: grid; gap: 12px; }
  .new-game-heading { justify-items: start; gap: 5px; }
  .new-game-heading :is(.score-text-button, .crm-ui-page-title) { color: var(--crm-on-sidebar, #fff); }
  .new-score-game h3 { margin: 0; }
  .copy-choice { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
  .copy-choice > div, .copy-games { display: flex; flex-wrap: wrap; gap: 8px; }
  .new-score-game :is(.crm-ui-button-primary, .crm-ui-button-secondary) { width: auto; }
  .new-game-form :is(.game-name, input) { min-width: 0; }
  .game-name { display: grid; gap: 4px; font-weight: 650; }
  .game-name input, .division-name, .editable-team input { min-height: 44px; padding: 6px 10px; font: inherit; color: inherit; }
  .game-name input { border: 1px solid var(--crm-border, #d6e0eb); border-radius: 8px; background: var(--crm-surface, #fff); }
  .division-name { width: 9.5rem; max-width: 100%; border: 1px solid var(--crm-border, #d6e0eb); border-radius: var(--crm-button-radius, 0.6rem); background: var(--crm-brand-control, #003366); color: var(--crm-on-primary, #fff); font-weight: 700; }
  .division-name::placeholder { color: inherit; opacity: 1; }
  .editable-team { display: flex; align-items: center; min-height: 48px; padding-block: 2px; }
  .editable-team input { width: 100%; background: transparent; padding-inline: 0; border: 0; font-weight: 700; }
  .editable-team .score-icon { flex: none; width: 44px; min-height: 44px; padding: 0; justify-content: center; }
  .editable-team input::placeholder { color: var(--crm-on-brand-surface, #172536); opacity: 1; }
  .new-game-form .score-teams { margin-bottom: 0; }
  .copy-picker { display: grid; gap: 12px; }
  .copy-games label { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 12px; border-radius: var(--crm-button-radius, 0.6rem); background: var(--crm-brand-surface, #edf3fa); color: var(--crm-on-brand-surface, #172536); font-weight: 650; }
  .copy-games label:has(:checked) { background: var(--crm-brand-control, #003366); color: var(--crm-on-primary, #fff); }
  .copy-games input { margin: 0; }
  .new-game-footer, .copy-picker footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 12px; }
  @media (pointer: coarse) {
    .new-game-form input { font-size: 16px; }
  }
</style>
