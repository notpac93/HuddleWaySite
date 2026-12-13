<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { PortalIconName } from '../../../lib/ui/portalIcons';

  export let title: string;
  export let id: string;
  export let lazy = false;
  export let icon: PortalIconName | undefined = undefined;
  let expanded = false;
</script>

<div class="disclosure">
  <button type="button" aria-expanded={expanded} aria-controls={id} on:click={() => expanded = !expanded}>
    <span class="disclosure-label">{#if icon}<Icon name={icon} size={20} />{/if}{title}</span>
    <span class="disclosure-chevron" class:expanded><Icon name="chevronDown" size={20} /></span>
  </button>
  <div {id} hidden={!expanded}>
    {#if !lazy || expanded}<slot />{/if}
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
  .disclosure-label { display: inline-flex; align-items: center; gap: 10px; }
  .disclosure-label :global(svg), .disclosure-chevron { color: var(--crm-brand-link, #003366); }
  .disclosure-chevron { flex: none; transition: transform var(--portal-motion-quick, 120ms); }
  .expanded { transform: rotate(180deg); }
  [id]:not([hidden]) { padding: 0 16px 14px; }
  @media (prefers-reduced-motion: reduce) { .disclosure-chevron { transition: none; } }
</style>
