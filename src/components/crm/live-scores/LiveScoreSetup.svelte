<script lang="ts">
  import { flushSync } from 'svelte';
  import { scoreModalScroll } from '../../../lib/ui/scoreModalScroll';
  import { scoreModalViewport } from '../../../lib/ui/scoreModalViewport';
  import { modalFocus } from '../../../lib/ui/modalFocus';
  import { scoreBoardTeamLimit, type LiveScoreBoard, type ScoreEvent } from '../../../lib/api/LiveScoresApi';
  import type { DivisionScores, ScoringEvent } from '../../../lib/api/ScoreEventsApi';
  import GameDivisionRoster, { makeGameDivision, newDivisionTeam } from './GameDivisionRoster.svelte';
  import divisionEditorStyles from './game-division-editor.css?url';
  export let board: LiveScoreBoard | null = null;
  export let divisionBoards: LiveScoreBoard[] = [];
  export let initialDivisionBoardId = '';
  export let initialDivisionName: string | undefined = undefined;
  export let event: ScoreEvent | null = null;
  export let scoringResult: ScoringEvent | undefined = undefined;
  export let resultOnly = false;
  export let events: ScoreEvent[] = [];
  export let teamChallenges = false;
  export let busy = false;
  export let error = '';
  export let canManageEvents = false;
  export let onClose: () => void;
  export let onSave: (values: Record<string, unknown>) => void;
  export let onSaveResults: ((name: string, divisions: DivisionScores[]) => void) | undefined = undefined;
  export let onRemoveTeam: ((participant: number) => void) | undefined = undefined;
  function workspaceOverlay(node: HTMLElement) {
    // Escape the main pane's stacking context while retaining tenant tokens.
    const host = node.closest('.crm-ui-shell-root') || document.body;
    host.appendChild(node);
    host.classList.add('score-editor-open');
    return { destroy() {
      node.remove();
      if (!host.querySelector(':scope > .score-modal-backdrop')) host.classList.remove('score-editor-open');
    } };
  }
  let title = scoringResult?.name || board?.scoringEventName || board?.title || events.find(item => item.id === event?.id)?.title || event?.title || '';
  let division = board?.division || '';
  let names = board?.names.slice() || ['', ''];
  let scores = board?.scores.slice() || [0, 0];
  let players = board?.players?.map(team => team.map(p => ({ ...p }))) || names.map(() => [] as { id: string; name: string; points: number }[]);
  function addPlayer(i: number) { players[i] = [...players[i], { id: crypto.randomUUID(), name: '', points: 0 }]; players = players; }
  let display = board?.display || 'duel';
  let eventId = board?.eventId || event?.id || '';
  const originalEventId = eventId;
  const nameKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const findResult = (name: string, source?: LiveScoreBoard) => scoringResult?.divisions.find(item =>
    item.id === source?.scoringDivisionId || nameKey(item.name) === nameKey(name));
  function makeDivision(name: string, source?: LiveScoreBoard) {
    return makeGameDivision(name, source, findResult(name, source));
  }
  const primary = makeDivision(division, board ?? undefined);
  if (!board && !resultOnly) primary.teams = [newDivisionTeam(), newDivisionTeam()];
  const savedNames = board?.inlineDivisionNames?.slice(1) ?? [];
  let divisionGroups = resultOnly && scoringResult?.divisions.length
    ? scoringResult.divisions.map(result => makeGameDivision(result.name, undefined, result))
    : [primary, ...savedNames.map(name => makeDivision(name || '', divisionBoards.find(child => child.division === name))),
      ...divisionBoards.filter(child => !savedNames.includes(child.division ?? null)).map(child => makeDivision(child.division || '', child))];
  let selectedDivisionId = divisionGroups.find(group => initialDivisionBoardId
    ? group.board?.id === initialDivisionBoardId
    : group.name === initialDivisionName)?.id ?? divisionGroups[0].id;
  let divisionPicker: HTMLElement;
  let divisionEditor: HTMLElement;
  let addMenu: HTMLDetailsElement;
  let editingDivisionName = false;
  let validationError = '';
  $: locked = resultOnly || Boolean(board?.started || board?.status === 'live' || board?.status === 'final');
  $: isFinal = resultOnly || board?.status === 'final';
  $: selectedGroup = divisionGroups.find(group => group.id === selectedDivisionId);
  $: canCorrectScores = board?.status === 'live' || isFinal;
  $: teamCount = canManageEvents ? divisionGroups[0].teams.length : names.length;
  $: if (teamCount !== 2 && display === 'duel') display = 'bars';
  const nameLimit = board?.importedFromCsv || board?.rosterFromHistory ? 160 : 40;
  function count(value: number) {
    names = Array.from({ length: value }, (_, i) => names[i] || '');
    players = Array.from({ length: value }, (_, i) => players[i] || []);
    if (value !== 2) display = 'bars';
  }
  function selectDivision(id: string, focusName = false) {
    flushSync(() => {
      editingDivisionName = focusName;
      selectedDivisionId = id;
    });
    divisionPicker?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (focusName) divisionEditor?.querySelector<HTMLInputElement>('.score-division-field input')?.focus();
  }
  function addDivision() {
    const group = makeGameDivision('');
    divisionGroups = [...divisionGroups, group];
    selectDivision(group.id, true);
  }
  function addTeam() {
    const group = selectedGroup;
    if (!group) return;
    const team = newDivisionTeam();
    flushSync(() => {
      group.teams = [...group.teams, team];
      divisionGroups = divisionGroups;
    });
    divisionEditor.querySelector<HTMLInputElement>(`[data-score-team="${team.id}"]`)?.focus();
  }
  function addChallenge() {
    const group = selectedGroup;
    if (!group) return;
    const challenge = { id: crypto.randomUUID(), name: '', scores: {} };
    flushSync(() => {
      group.challenges = [...group.challenges, challenge];
      if (!group.name.trim()) editingDivisionName = true;
      divisionGroups = divisionGroups;
    });
    divisionEditor.querySelector<HTMLInputElement>(`#score-challenge-${challenge.id}`)?.focus();
  }
  function runAdd(action: () => void) {
    addMenu.open = false;
    action();
  }
  function removeDivision(index: number) {
    const next = divisionGroups[index - 1];
    divisionGroups = divisionGroups.filter((_, i) => i !== index);
    selectDivision(next.id);
  }
  function validateDivisions() {
    const names = new Set<string>();
    for (const group of divisionGroups) {
      const name = nameKey(group.name);
      let message = '';
      if (!name && (resultOnly || divisionGroups.length > 1 || group.challenges.length)) message = 'Enter a name for this division.';
      else if (names.has(name)) message = 'Enter a different name for each division.';
      else if ((group === divisionGroups[0] || group.board) && !group.teams.length) message = 'Add at least one team to this division.';
      else if (group.teams.some(team => !team.name.trim())) message = 'Enter a name for each team.';
      else if (group.challenges.some(challenge => !nameKey(challenge.name))) message = 'Enter a name for each challenge.';
      else if (new Set(group.challenges.map(challenge => nameKey(challenge.name))).size !== group.challenges.length) {
        message = 'Enter a different name for each challenge.';
      }
      else if (!teamChallenges && group.teams.some(team => team.players.some(player => !player.name.trim()))) message = 'Enter a name for each player.';
      else if (group.teams.some(team => team.score !== undefined && (!Number.isInteger(team.score) || team.score < 0 || team.score > 999999))) {
        message = 'Enter a whole-number score from 0 to 999999.';
      }
      if (message) {
        validationError = message;
        selectDivision(group.id);
        return false;
      }
      names.add(name);
    }
    return true;
  }
  const challengeValues = (group: typeof primary) => group.challenges.map(challenge => ({
    name: challenge.name.trim(), previousName: challenge.previousName,
    scores: group.teams.map(team => challenge.scores[team.id] ?? null),
  }));
  function submit() {
    if (busy) return;
    const normalizedName = nameKey(title);
    validationError = '';
    const matchingEvents = events.filter(item => normalizedName && nameKey(item.title) === normalizedName);
    const linkedId = originalEventId || (matchingEvents.length === 1 ? matchingEvents[0].id : null);
    if (canManageEvents) {
      if (board?.divisionBoardIds?.some(id => !divisionBoards.some(child => child.id === id))) {
        validationError = 'Some divisions could not be loaded. Reopen the game and try again.';
        return;
      }
      if (!validateDivisions()) return;
      if (resultOnly) {
        onSaveResults?.(title.trim(), divisionGroups.map(group => ({
          ...(group.result ? { id: group.result.id } : {}),
          name: group.name.trim(),
          teams: group.teams.map(team => ({ id: team.resultId, name: team.name.trim(), score: team.score ?? null })),
          challenges: challengeValues(group),
        })));
        return;
      }
      onSave({ title: title.trim(), eventId: linkedId, display,
        ...(board ? { action: 'edit', revision: board.revision } : {}),
        scoringEvent: { unifiedName: true,
          ...(board?.scoringEventId && board.scoringEventName ? { expectedEventName: board.scoringEventName } : {}),
          ...(divisionGroups.some(group => group.challenges.length) ? { expectedRevision: scoringResult?.revision ?? null } : {}),
          inlineDivisions: divisionGroups.map(group => ({ name: group.name.trim(),
            ...(group.board ? { boardId: group.board.id, revision: group.board.revision } : {}),
            ...(group.challenges.length ? { challenges: challengeValues(group), resultDivisionId: group.result?.id } : {}),
            teams: group.teams.map(team => ({ name: team.name.trim(), origin: team.origin, score: team.score,
              ...(group.challenges.length && team.resultId ? { resultId: team.resultId } : {}),
              ...(!teamChallenges ? { players: team.players } : {}) })),
          })),
        },
      });
      return;
    }
    onSave({ title: title.trim(), names: names.map(n => n.trim()), display,
      eventId: eventId || null,
      division: division.trim() || null,
      ...(!teamChallenges ? { players: players.map(team => team.map(p => ({ ...p, name: p.name.trim() }))) } : {}),
      ...(canCorrectScores ? { scores } : {}),
      ...(board ? { action: 'edit', revision: board.revision } : {}) });
  }
</script>
<svelte:head><link rel="stylesheet" href={divisionEditorStyles} /></svelte:head>
<div class="score-modal-backdrop" use:scoreModalViewport use:scoreModalScroll use:workspaceOverlay>
  <div class="score-modal score-game-editor" role="dialog" tabindex="-1" aria-modal="true" aria-labelledby="score-setup-title" use:modalFocus={{ onEscape: () => { if (!busy) onClose(); }, initialFocusSelector: board ? 'header button' : 'input' }}>
    <form on:submit|preventDefault={submit}>
      <header><h2 id="score-setup-title">{resultOnly ? 'Edit final results' : isFinal ? 'Final score' : board ? (teamChallenges ? 'Challenge details' : 'Game details') : 'New game'}</h2><button type="button" class="score-icon" aria-label={teamChallenges && board ? 'Close challenge setup' : 'Close game setup'} disabled={busy} on:click={onClose}>×</button></header>
      <label>Event name<input required maxlength="80" bind:value={title} readonly={!canManageEvents && Boolean(board?.scoringEventId)} /></label>
      {#if !canManageEvents}<div class="score-setup-grid">
        {#if !locked}<label>Participants<select aria-label="Participants" value={names.length} on:change={e => count(Number(e.currentTarget.value))}>{#if board?.names.length === 1}<option value={1}>1</option>{/if}{#each Array.from({ length: 7 }, (_, i) => i + 2) as n}<option value={n}>{n}</option>{/each}{#if board && board.names.length > 8}<option value={board.names.length}>{board.names.length}</option>{/if}</select></label>{/if}
          <label>Schedule link<select bind:value={eventId}><option value="">Standalone</option>{#each events as item (item.id)}<option value={item.id}>{item.title}</option>{/each}{#if eventId && !events.some(e => e.id === eventId)}<option value={eventId}>{event?.title || 'Linked event'}</option>{/if}</select></label>
          <label>Division<input maxlength="80" bind:value={division} placeholder="e.g. Elementary" /></label>
      </div>{/if}
      {#if canManageEvents}
        <div class="score-edit-divisions" bind:this={divisionEditor}>
          <div class="score-division-toolbar">
            <div class="score-division-picker" role="group" aria-label="Divisions" bind:this={divisionPicker}>
              {#each divisionGroups as group, i (group.id)}
                <button type="button" class="score-division-pill" aria-pressed={selectedDivisionId === group.id}
                  title={group.id === selectedDivisionId && group.challenges.length ? 'Edit division name' : group.name.trim()}
                  disabled={busy} on:click={() => selectDivision(group.id, group.id === selectedDivisionId && !!group.challenges.length)}>{group.name.trim() || `Division ${i + 1}`}</button>
              {/each}
            </div>
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Handle Escape from the native disclosure's controls.) -->
            <details class="score-add-menu" bind:this={addMenu} on:focusout={event => {
              if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) event.currentTarget.open = false;
            }} on:keydown={event => {
              if (event.key === 'Escape' && addMenu.open) {
                event.preventDefault();
                event.stopPropagation();
                addMenu.open = false;
                addMenu.querySelector('summary')?.focus();
              }
            }}>
              <summary class="crm-ui-button-secondary">+ Add <span aria-hidden="true">⌄</span></summary>
              <div role="group" aria-label="Add to Live Scores">
                <button type="button" disabled={busy || divisionGroups.length >= 50} on:click={() => runAdd(addDivision)}>Add division</button>
                <button type="button" disabled={busy || !selectedGroup || selectedGroup.teams.length >= (resultOnly ? 500 : scoreBoardTeamLimit(selectedGroup.board))} on:click={() => runAdd(addTeam)}>Add team</button>
                <button type="button" disabled={busy || !selectedGroup || selectedGroup.challenges.length >= 100} on:click={() => runAdd(addChallenge)}>Add challenge</button>
              </div>
            </details>
          </div>
          {#each divisionGroups as group, i (group.id)}
            {#if group.id === selectedDivisionId}
            <GameDivisionRoster bind:group={divisionGroups[i]} index={i} {busy} requiredName={divisionGroups.length > 1}
              scoreLabel={isFinal ? 'Final score' : 'Score'} showPlayers={!teamChallenges && !resultOnly}
              editDivisionName={editingDivisionName} {resultOnly}
              onRemoveDivision={i > 0 && !group.board && !group.teams.length ? () => removeDivision(i) : undefined} />
            {/if}
          {/each}
        </div>
      {:else}
      {#each names as name, i}
        <div class="score-legacy-team-fields">
          <label>Team {i + 1}<input aria-label={`Team ${i + 1}`} required maxlength={nameLimit} bind:value={names[i]} placeholder={`Team ${i + 1}`} /></label>
          {#if canCorrectScores}<label>Score<input aria-label={`${isFinal ? 'Final' : 'Live'} score for team ${i + 1}`} type="number" inputmode="numeric" min="0" max="999999" step="1" required bind:value={scores[i]} /></label>{/if}
          {#if onRemoveTeam && board && board.names.length > 1 && i < board.names.length}
            <button type="button" class="score-icon score-roster-remove" aria-label={`Remove ${board.names[i]}`} disabled={busy} on:click={() => onRemoveTeam?.(i)}>×</button>
          {/if}
        </div>
      {/each}
      {#if !teamChallenges}<div class="score-roster-setup">{#each names as name, i}<section><h3>{name || `Team ${i + 1}`}</h3>{#each players[i] || [] as player, j (player.id)}<label>Public player name<input required maxlength="40" bind:value={players[i][j].name} /></label>{/each}<button type="button" class="score-text-button" disabled={busy || (players[i]?.length || 0) >= 50} on:click={() => addPlayer(i)}>+ Player</button></section>{/each}</div>{/if}
      {/if}
      {#if !locked}<fieldset><legend>Display</legend><div class="score-display-options"><button type="button" aria-pressed={display === 'duel'} disabled={teamCount !== 2} on:click={() => display = 'duel'}><span aria-hidden="true">▯ ▯</span>1v1</button><button type="button" aria-pressed={display === 'bars'} on:click={() => display = 'bars'}><span aria-hidden="true">▂ ▆ ▃</span>Bars</button></div></fieldset>{/if}
      {#if validationError || error}<p role="alert" class="score-error">{validationError || error}</p>{/if}
      <footer><button type="button" class="crm-ui-button-secondary" disabled={busy} on:click={onClose}>Cancel</button><button class="crm-ui-button-primary" disabled={busy}>{busy ? 'Saving…' : isFinal ? 'Save final' : board ? 'Save' : 'Create game'}</button></footer>
    </form>
  </div>
</div>
