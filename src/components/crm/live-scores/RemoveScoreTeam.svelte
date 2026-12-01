<script lang="ts">
  import type { LiveScoreBoard } from '../../../lib/api/LiveScoresApi';
  import ScoreEventDialog from './ScoreEventDialog.svelte';

  export let board: LiveScoreBoard;
  export let participant: number;
  export let busy: boolean;
  export let error: string;
  export let onClose: () => void;
  export let onRemove: (participant: number) => void;

</script>

<ScoreEventDialog title="Remove team from game" {busy} {onClose}>
  <form on:submit|preventDefault={() => { if (!busy) onRemove(participant); }}>
    <p>This removes {board.names[participant]} and its score of {board.scores[participant]} from {board.title}. The team stays in the program’s Teams directory.</p>
    {#if error}<p class="score-error" role="alert">{error}</p>{/if}
    <footer>
      <button type="button" class="crm-ui-button-secondary" disabled={busy} on:click={onClose}>Cancel</button>
      <button type="submit" class="crm-ui-button-primary" disabled={busy}>{busy ? 'Removing…' : 'Remove team'}</button>
    </footer>
  </form>
</ScoreEventDialog>
