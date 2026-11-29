<script lang="ts">
  import { onMount } from 'svelte';

  export let title: string;
  export let busy = false;
  export let wide = false;
  export let onClose: () => void;

  let dialog: HTMLDialogElement;
  onMount(() => {
    dialog.showModal();
    const element = dialog;
    return () => element.close();
  });
</script>

<dialog
  bind:this={dialog}
  class="score-event-dialog"
  class:wide
  aria-labelledby="score-event-dialog-title"
  on:cancel|preventDefault={() => { if (!busy) onClose(); }}
>
  <header>
    <h3 id="score-event-dialog-title">{title}</h3>
    <button type="button" class="score-icon" disabled={busy} aria-label="Close dialog" on:click={onClose}>×</button>
  </header>
  <slot />
</dialog>
