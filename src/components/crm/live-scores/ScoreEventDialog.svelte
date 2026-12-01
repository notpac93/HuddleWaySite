<script lang="ts">
  import { onMount } from 'svelte';
  import styles from './score-events.css?url';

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

<svelte:head><link rel="stylesheet" href={styles} /></svelte:head>
<dialog
  bind:this={dialog}
  class="score-event-dialog"
  class:wide
  aria-label={title}
  on:cancel|preventDefault={() => { if (!busy) onClose(); }}
>
  <header>
    <h3>{title}</h3>
    <button type="button" class="score-icon" disabled={busy} aria-label="Close dialog" on:click={onClose}>×</button>
  </header>
  <slot />
</dialog>
