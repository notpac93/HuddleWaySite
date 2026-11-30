<script lang="ts">
  import type { LiveScoreBoard } from '../../../lib/api/LiveScoresApi';
  import ScoreEventDialog from './ScoreEventDialog.svelte';
  import styles from './score-events.css?url';

  export let board: LiveScoreBoard;
  export let busy: boolean;
  export let error: string;
  export let onClose: () => void;
  export let onRemove: (participant: number) => void;

  let participant: number | undefined;
</script>

<svelte:head><link rel="stylesheet" href={styles} /></svelte:head>

<ScoreEventDialog title="Remove team from game" {busy} {onClose}>
  <form on:submit|preventDefault={() => { if (!busy && participant !== undefined) onRemove(participant); }}>
    <label>Team to remove
      <select bind:value={participant} disabled={busy} required>
        <option value={undefined} disabled>Select a team</option>
        {#each board.names as name, i}
          <option value={i}>{name}</option>
        {/each}
      </select>
    </label>
    {#if participant !== undefined}
      <p>This removes {board.names[participant]} and its score of {board.scores[participant]} from {board.title}. The team stays in the program’s Teams directory.</p>
    {/if}
    {#if error}<p class="score-error" role="alert">{error}</p>{/if}
    <footer>
      <button type="button" class="crm-ui-button-secondary" disabled={busy} on:click={onClose}>Cancel</button>
      <button type="submit" class="crm-ui-button-primary" disabled={busy || participant === undefined}>{busy ? 'Removing…' : 'Remove team'}</button>
    </footer>
  </form>
</ScoreEventDialog>
