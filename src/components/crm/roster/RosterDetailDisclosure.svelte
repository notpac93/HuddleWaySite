<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  export let title: string;
  export let id: string;
  let expanded = false;
</script>

<div class="disclosure">
  <button type="button" aria-expanded={expanded} aria-controls={id} on:click={() => expanded = !expanded}>
    <span>{title}</span>
    <span class="disclosure-chevron" class:expanded><Icon name="chevronDown" size={20} /></span>
  </button>
  <div {id} hidden={!expanded}>
    <slot />
  </div>
</div>

<style>
  .disclosure { border-top: 1px solid var(--roster-line); }
  button {
    display: flex; justify-content: space-between; align-items: center; gap: 10px;
    width: 100%; min-height: 48px; padding: 10px 16px; color: inherit;
    background: transparent; border: 0; text-align: start; font-weight: 600;
  }
  button:hover { background: var(--roster-tint); }
  button:focus-visible { outline-offset: -3px; }
  .disclosure-chevron { flex: none; color: var(--crm-brand-link, #003366); transition: transform var(--portal-motion-quick, 120ms); }
  .expanded { transform: rotate(180deg); }
  [id]:not([hidden]) { padding: 0 16px 14px; }
  @media (prefers-reduced-motion: reduce) { .disclosure-chevron { transition: none; } }
</style>
