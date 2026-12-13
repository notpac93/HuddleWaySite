<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  export let title: string;
  export let id: string;
  export let lazy = false;
  let expanded = false;
</script>

<div class="disclosure">
  <button type="button" aria-expanded={expanded} aria-controls={id} on:click={() => expanded = !expanded}>
    <span>{title}</span>
    <span class:expanded><Icon name="chevronDown" size={16} /></span>
  </button>
  <div {id} hidden={!expanded}>
    {#if !lazy || expanded}<slot />{/if}
  </div>
</div>

<style>
  .disclosure { border-top: 1px solid var(--roster-line); }
  button {
    display: flex; justify-content: space-between; align-items: center; gap: 10px;
    width: 100%; min-height: 44px; padding: 10px 13px; color: inherit;
    background: transparent; border: 0; text-align: start; font-weight: 600;
  }
  button:hover { background: var(--roster-tint); }
  button:focus-visible { outline-offset: -3px; }
  button span:last-child { color: var(--crm-brand-link); transition: transform var(--portal-motion-quick, 120ms); }
  .expanded { transform: rotate(180deg); }
  [id]:not([hidden]) { padding: 0 13px 13px; }
  @media (prefers-reduced-motion: reduce) { button span:last-child { transition: none; } }
</style>
