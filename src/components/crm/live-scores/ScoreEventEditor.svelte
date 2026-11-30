<script context="module" lang="ts">
  import type { ScoreEventCommand } from '../../../lib/api/ScoreEventsApi';

  type EditBase = { title: string; submitLabel: string };
  export type ScoreEventEdit = EditBase & (
    | { kind: 'name' | 'event'; field: string; name?: string; command: (name: string, divisions: string[]) => ScoreEventCommand }
    | { kind: 'team'; command: (value: { name: string } | { directoryId: string }) => ScoreEventCommand }
    | { kind: 'score'; score: number | null; command: (score: number) => ScoreEventCommand }
    | { kind: 'move'; field: string; options: { id: string; name: string }[]; command: (id: string) => ScoreEventCommand }
    | { kind: 'confirm'; message: string; command: () => ScoreEventCommand }
  );
</script>

<script lang="ts">
  import type { DirectoryTeam } from '../../../lib/api/ScoreEventsApi';
  import ScoreEventDialog from './ScoreEventDialog.svelte';
  import ScoreDivisionFields from './ScoreDivisionFields.svelte';

  export let edit: ScoreEventEdit;
  export let teams: DirectoryTeam[] = [];
  export let busy = false;
  export let error = '';
  export let onClose: () => void;
  export let onSave: (command: ScoreEventCommand) => void;

  let name = edit.kind === 'name' || edit.kind === 'event' ? edit.name ?? '' : '';
  let divisions = ['', ''];
  let score = edit.kind === 'score' ? edit.score ?? undefined : undefined;
  let teamId = '';
  let destinationId = '';
  let teamMode: 'existing' | 'new' = teams.length ? 'existing' : 'new';

  function submit() {
    if (busy) return;
    switch (edit.kind) {
      case 'name':
      case 'event':
        if (name.trim()) onSave(edit.command(name.trim(), divisions.map(value => value.trim()).filter(Boolean)));
        break;
      case 'team':
        if (teamMode === 'existing' && teamId) onSave(edit.command({ directoryId: teamId }));
        if (teamMode === 'new' && name.trim()) onSave(edit.command({ name: name.trim() }));
        break;
      case 'score':
        if (score !== undefined) onSave(edit.command(score));
        break;
      case 'move':
        if (destinationId) onSave(edit.command(destinationId));
        break;
      case 'confirm':
        onSave(edit.command());
        break;
    }
  }
</script>

<ScoreEventDialog title={edit.title} {busy} {onClose}>
  <form on:submit|preventDefault={submit}>
    {#if edit.kind === 'name' || edit.kind === 'event'}
      <label>{edit.field}<input bind:value={name} maxlength="80" required disabled={busy} /></label>
      {#if edit.kind === 'event'}<ScoreDivisionFields bind:names={divisions} {busy} />{/if}
    {:else if edit.kind === 'team'}
      <div class="score-event-team-choices" aria-label="Team source">
        <button type="button" class="crm-ui-button-secondary" aria-pressed={teamMode === 'existing'} disabled={busy || !teams.length} on:click={() => teamMode = 'existing'}>Choose team</button>
        <button type="button" class="crm-ui-button-secondary" aria-pressed={teamMode === 'new'} disabled={busy} on:click={() => teamMode = 'new'}>Create team</button>
      </div>
      {#if teamMode === 'existing'}
        <label>Program team
          <select bind:value={teamId} required disabled={busy}>
            <option value="">Select a team</option>
            {#each teams as team (team.id)}
              <option value={team.id}>{team.name}{teams.some((other) => other.id !== team.id && other.name.toLowerCase() === team.name.toLowerCase()) ? ' (' + team.id + ')' : ''}</option>
            {/each}
          </select>
        </label>
      {:else}
        <label>Team name<input bind:value={name} maxlength="160" required disabled={busy} /></label>
      {/if}
    {:else if edit.kind === 'score'}
      <label>Score
        <input type="number" inputmode="numeric" min="0" max="999999" step="1" bind:value={score} required disabled={busy} />
      </label>
    {:else if edit.kind === 'move'}
      <label>{edit.field}
        <select bind:value={destinationId} required disabled={busy}>
          <option value="">Choose an option</option>
          {#each edit.options as option (option.id)}<option value={option.id}>{option.name}</option>{/each}
        </select>
      </label>
      <p>The team’s scores and challenges will move with it.</p>
    {:else}
      <p>{edit.message}</p>
    {/if}

    {#if error}<p class="score-error" role="alert">{error}</p>{/if}
    <footer>
      <button type="button" class="crm-ui-button-secondary" disabled={busy} on:click={onClose}>Cancel</button>
      <button type="submit" class="crm-ui-button-primary" disabled={busy}>{busy ? 'Saving…' : edit.submitLabel}</button>
    </footer>
  </form>
</ScoreEventDialog>
