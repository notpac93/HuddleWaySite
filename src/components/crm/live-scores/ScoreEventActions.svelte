<script lang="ts">
  export let label: string;
  export let items: { label: string; run: () => void }[];
  let menu: HTMLDetailsElement;
</script>

<details class="score-event-actions" bind:this={menu}>
  <summary aria-label={label} title={label}>⋯</summary>
  <div>
    {#each items as item (item.label)}
      <button type="button" on:click={() => { menu.open = false; item.run(); }}>{item.label}</button>
    {/each}
  </div>
</details>
