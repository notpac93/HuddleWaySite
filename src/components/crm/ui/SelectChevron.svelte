<script lang="ts">
  import Icon from './Icon.svelte';
</script>

<span class="select-chevron">
  <slot />
  <span class="chevron"><Icon name="chevronDown" size={16} /></span>
</span>

<style>
  .select-chevron { position:relative; display:block; min-width:0; }
  .select-chevron :global(select) { appearance:none; width:100%; padding-inline-end:34px; overflow:hidden; text-overflow:ellipsis; }
  .chevron { position:absolute; inset-inline-end:10px; top:50%; display:grid; place-items:center; transform:translateY(-50%); color:var(--crm-brand-link,#003366); pointer-events:none; }
</style>
