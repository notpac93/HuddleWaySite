<script lang="ts">
  import { scoreModalViewport } from '../../../lib/ui/scoreModalViewport';
  import { modalFocus } from '../../../lib/ui/modalFocus';
  import type { LiveScoreBoard, ScoreEvent } from '../../../lib/api/LiveScoresApi';
  import ScoreDivisionFields from './ScoreDivisionFields.svelte';
  export let board: LiveScoreBoard | null = null;
  export let event: ScoreEvent | null = null;
  export let events: ScoreEvent[] = [];
  export let teamChallenges = false;
  export let busy = false;
  export let error = '';
  export let canManageEvents = false;
  export let onClose: () => void;
  export let onSave: (values: Record<string, unknown>) => void;
  function workspaceOverlay(node: HTMLElement) {
    // Escape the main pane's stacking context while retaining tenant tokens.
    const host = node.closest('.crm-ui-shell-root') || document.body;
    host.appendChild(node);
    return { destroy: () => node.remove() };
  }
  let title = board?.title || (teamChallenges ? '' : event?.title) || '';
  let division = board?.division || '';
  let names = board?.names.slice() || ['', ''];
  let scores = board?.scores.slice() || [0, 0];
  let players = board?.players?.map(team => team.map(p => ({ ...p }))) || names.map(() => [] as { id: string; name: string; points: number }[]);
  function addPlayer(i: number) { players[i] = [...players[i], { id: crypto.randomUUID(), name: '', points: 0 }]; players = players; }
  let display = board?.display || 'duel';
  let eventId = board?.eventId || event?.id || '';
  const originalEventId = eventId;
  const scheduleName = (id: string) => events.find(item => item.id === id)?.title || event?.title || '';
  let eventName = board?.scoringEventName || scheduleName(eventId);
  const originalName = eventName;
  let divisionRows = [division, ''];
  let validationError = '';
  const nameKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  $: locked = Boolean(board?.started || board?.status === 'live' || board?.status === 'final');
  $: isFinal = board?.status === 'final';
  $: canCorrectScores = board?.status === 'live' || isFinal;
  const nameLimit = board?.importedFromCsv ? 160 : 40;
  function count(value: number) {
    names = Array.from({ length: value }, (_, i) => names[i] || '');
    players = Array.from({ length: value }, (_, i) => players[i] || []);
    if (value !== 2) display = 'bars';
  }
  function submit() {
    if (busy) return;
    if (canManageEvents) division = divisionRows[0];
    const additionalDivisions = divisionRows.slice(1).map(name => name.trim()).filter(Boolean);
    const divisionNames = [division.trim(), ...additionalDivisions].filter(Boolean);
    const normalizedName = nameKey(eventName);
    validationError = '';
    if (canManageEvents && new Set(divisionNames.map(nameKey)).size !== divisionNames.length) {
      validationError = 'Enter a different name for each division.';
      return;
    }
    if (canManageEvents && additionalDivisions.length && (!normalizedName || !division.trim())) {
      validationError = 'Enter an event name and a game division to add more divisions.';
      return;
    }
    const nameChanged = normalizedName !== nameKey(originalName);
    const structureChanged = nameChanged || additionalDivisions.length ||
      (normalizedName && nameKey(division) !== nameKey(board?.division ?? ''));
    const matchingEvents = events.filter(item => normalizedName && nameKey(item.title) === normalizedName);
    const linkedId = nameChanged ? (matchingEvents.length === 1 ? matchingEvents[0].id : null) : originalEventId || null;
    onSave({ title: title.trim(), names: names.map(n => n.trim()), display,
      eventId: canManageEvents ? linkedId : eventId || null,
      ...(canManageEvents && structureChanged ? {
        scoringEvent: normalizedName ? { name: eventName.trim(), additionalDivisions } : null,
      } : {}),
      division: division.trim() || null,
      ...(!teamChallenges ? { players: players.map(team => team.map(p => ({ ...p, name: p.name.trim() }))) } : {}),
      ...(canCorrectScores ? { scores } : {}),
      ...(board ? { action: 'edit', revision: board.revision } : {}) });
  }
</script>
<div class="score-modal-backdrop" use:scoreModalViewport use:workspaceOverlay>
  <div class="score-modal" role="dialog" tabindex="-1" aria-modal="true" aria-labelledby="score-setup-title" use:modalFocus={{ onEscape: () => { if (!busy) onClose(); }, initialFocusSelector: 'input' }}>
    <form on:submit|preventDefault={submit}>
      <header><h2 id="score-setup-title">{isFinal ? 'Final score' : board ? (teamChallenges ? 'Challenge details' : 'Game details') : (teamChallenges ? 'New challenge' : 'New game')}</h2><button type="button" class="score-icon" aria-label={teamChallenges ? 'Close challenge setup' : 'Close game setup'} disabled={busy} on:click={onClose}>×</button></header>
      <label>{teamChallenges ? 'Challenge' : 'Game'}<input required maxlength="80" bind:value={title} placeholder={teamChallenges ? 'Challenge name' : 'Game name'} /></label>
      <div class="score-setup-grid">
        {#if !locked}<label>Participants<select aria-label="Participants" value={names.length} on:change={e => count(Number(e.currentTarget.value))}>{#each Array.from({ length: 7 }, (_, i) => i + 2) as n}<option value={n}>{n}</option>{/each}</select></label>{/if}
        {#if !canManageEvents}
          <label>Event<select bind:value={eventId}><option value="">Standalone</option>{#each events as item (item.id)}<option value={item.id}>{item.title}</option>{/each}{#if eventId && !events.some(e => e.id === eventId)}<option value={eventId}>{event?.title || 'Linked event'}</option>{/if}</select></label>
          <label>Division<input maxlength="80" bind:value={division} placeholder="e.g. Elementary" /></label>
        {/if}
      </div>
      {#if canManageEvents}
        <label>Event name<input maxlength="80" bind:value={eventName} placeholder="Type an event name or leave blank" /></label>
        <ScoreDivisionFields firstLabel="Game division" bind:names={divisionRows} {busy} />
      {/if}
      <div class="score-name-grid">{#each names as name, i}<label>Team {i + 1}<input aria-label={`Team ${i + 1}`} required maxlength={nameLimit} bind:value={names[i]} placeholder={`Team ${i + 1}`} /></label>{#if canCorrectScores}<label>Score<input aria-label={`${isFinal ? 'Final' : 'Live'} score for team ${i + 1}`} type="number" inputmode="numeric" min="0" max="999999" step="1" required bind:value={scores[i]} /></label>{/if}{/each}</div>
      {#if !teamChallenges}<div class="score-roster-setup">{#each names as name, i}<section><h3>{name || `Team ${i + 1}`}</h3>{#each players[i] || [] as player, j (player.id)}<label>Public player name<input required maxlength="40" bind:value={players[i][j].name} /></label>{/each}<button type="button" class="score-text-button" disabled={busy || (players[i]?.length || 0) >= 50} on:click={() => addPlayer(i)}>+ Player</button></section>{/each}</div>{/if}
      {#if !locked}<fieldset><legend>Display</legend><div class="score-display-options"><button type="button" aria-pressed={display === 'duel'} disabled={names.length !== 2} on:click={() => display = 'duel'}><span aria-hidden="true">▯ ▯</span>1v1</button><button type="button" aria-pressed={display === 'bars'} on:click={() => display = 'bars'}><span aria-hidden="true">▂ ▆ ▃</span>Bars</button></div></fieldset>{/if}
      {#if validationError || error}<p role="alert" class="score-error">{validationError || error}</p>{/if}
      <footer><button type="button" class="crm-ui-button-secondary" disabled={busy} on:click={onClose}>Cancel</button><button class="crm-ui-button-primary" disabled={busy}>{busy ? 'Saving…' : isFinal ? 'Save final' : board ? 'Save' : (teamChallenges ? 'Create challenge' : 'Create game')}</button></footer>
    </form>
  </div>
</div>
