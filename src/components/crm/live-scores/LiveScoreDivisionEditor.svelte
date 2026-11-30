<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { BackendApiError } from '../../../lib/api/BackendApi';
  import { scoreEventsApi, type ScoringEvent } from '../../../lib/api/ScoreEventsApi';

  export let tenantId: string;
  export let linkedEventName = '';
  export let saving = false;
  export let onDivisionAdded: () => void;
  export let onDone: () => void;

  let events: ScoringEvent[] = [];
  let eventId = '';
  let name = '';
  let loading = true;
  let loadFailed = false;
  let alive = false;
  let error = '';
  let notice = '';
  let previousRequest = '';
  let operationId = '';
  let nameInput: HTMLInputElement;
  const nameKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

  onMount(() => {
    alive = true;
    void load();
    return () => { alive = false; };
  });

  async function load() {
    loading = true;
    loadFailed = false;
    error = '';
    try {
      const result = await scoreEventsApi.list(tenantId);
      if (!alive) return;
      events = result.events.sort((left, right) => left.name.localeCompare(right.name));
      if (!events.some(item => item.id === eventId)) {
        const matches = events.filter(item => nameKey(item.name) === nameKey(linkedEventName));
        eventId = matches.length === 1 ? matches[0].id : '';
      }
    } catch (cause) {
      if (alive) {
        loadFailed = true;
        error = cause instanceof Error ? cause.message : 'Scoring events could not be loaded.';
      }
      return false;
    } finally {
      if (alive) loading = false;
    }
    return true;
  }

  async function addDivision() {
    const event = events.find(item => item.id === eventId);
    const divisionName = name.trim().replace(/\s+/g, ' ');
    if (!event || !divisionName || loading || loadFailed || saving) return;
    const command = { action: 'division.add' as const, eventId, revision: event.revision, name: divisionName };
    const request = JSON.stringify(command);
    if (request !== previousRequest) {
      operationId = crypto.randomUUID();
      previousRequest = request;
    }
    saving = true;
    error = notice = '';
    try {
      await scoreEventsApi.mutate(tenantId, operationId, command);
      if (!alive) return;
      name = '';
      notice = divisionName + ' added to ' + event.name + '.';
      onDivisionAdded();
      await load();
    } catch (cause) {
      if (!alive) return;
      if (cause instanceof BackendApiError && cause.code === 'stale_score_event') {
        if (await load()) error = 'The event has changed. Review your selection and try again.';
      } else {
        error = cause instanceof Error ? cause.message : 'The division could not be added.';
      }
    } finally {
      if (alive) {
        saving = false;
        await tick();
        nameInput?.focus();
      }
    }
  }
</script>

<fieldset class="division-editor" disabled={saving}>
  <legend>Add division to a scoring event</legend>
  {#if events.length}
    <label>Scoring event
      <select bind:value={eventId} on:change={() => { notice = ''; if (!loadFailed) error = ''; }}>
        <option value="">Choose an event</option>
        {#each events as event (event.id)}<option value={event.id}>{event.name}</option>{/each}
      </select>
    </label>
    <label>New division name
      <input bind:this={nameInput} bind:value={name} maxlength="80" on:keydown={keyboardEvent => {
        if (keyboardEvent.key !== 'Enter' || keyboardEvent.isComposing) return;
        keyboardEvent.preventDefault();
        void addDivision();
      }} />
    </label>
  {:else if loading}
    <p role="status">Loading scoring events…</p>
  {:else if !loadFailed}
    <p>Create a scoring event using <strong>+ New event</strong> in Live Scores first.</p>
  {/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if error}<p class="score-error" role="alert">{error}</p>{/if}
  <footer>
    <button type="button" class="score-text-button" on:click={onDone}>Done</button>
    {#if loadFailed}
      <button type="button" class="crm-ui-button-secondary" on:click={() => void load()}>Retry</button>
    {:else if events.length}
      <button type="button" class="crm-ui-button-secondary" disabled={loading || !eventId || !name.trim()} on:click={addDivision}>{saving ? 'Adding…' : 'Add division'}</button>
    {/if}
  </footer>
</fieldset>

<style>
  .division-editor { padding: 12px; border: 1px solid var(--crm-border, #dce3ec); border-radius: 12px; }
  .division-editor legend { padding: 0 4px; }
  .division-editor p { margin: 0 0 8px; font-size: .875rem; }
  .division-editor footer { margin-top: 0; }
</style>
