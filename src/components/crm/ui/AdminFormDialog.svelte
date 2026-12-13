<script lang="ts">
  import { modalFocus } from '../../../lib/ui/modalFocus';
  import Icon from './Icon.svelte';
  import './admin-form-dialog.css';

  export let title: string;
  export let titleId: string;
  export let onClose: () => void;
  export let onBack: (() => void) | undefined = undefined;
  export let busy = false;
  export let wide = false;
  export let aboveWorkspace = false;
  export let branded = false;
  export let step: number | undefined = undefined;

  function scrollToTopOnStep(node: HTMLElement, _step: number | undefined) {
    return { update() { node.scrollTop = 0; } };
  }

  function fitViewport(node: HTMLElement) {
    const viewport = window.visualViewport;
    function update() {
      if (!viewport) return;
      const resized = viewport.height < window.innerHeight - 1;
      node.style.setProperty('--form-viewport-height', `${viewport.height}px`);
      node.style.setProperty('--form-viewport-top', `${resized || viewport.scale > 1 ? viewport.offsetTop : 0}px`);
    }
    update();
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return { destroy() {
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    } };
  }
</script>

<div class="crm-ui-modal-root admin-form-dialog crm-theme-default-host" class:above-workspace={aboveWorkspace} role="dialog" aria-modal="true" aria-labelledby={titleId} use:fitViewport>
  <button type="button" class="crm-ui-backdrop" aria-label={`Dismiss ${title}`} tabindex="-1" disabled={busy} on:click={onClose}></button>
  <section class="admin-form-panel" class:wide class:branded tabindex="-1" use:modalFocus={{ onEscape: onClose, initialFocusSelector: '.admin-form-title' }}>
    <header class="admin-form-header">
      {#if onBack}
        <button type="button" class="admin-form-icon admin-form-back" aria-label="Back" disabled={busy} on:click={onBack}><Icon name="chevronRight" size={20} /></button>
      {/if}
      <h2 class="admin-form-title" id={titleId} tabindex="-1">{title}</h2>
      <button type="button" class="admin-form-icon" aria-label="Close" disabled={busy} on:click={onClose}><Icon name="close" size={20} /></button>
    </header>
    <div class="admin-form-body" use:scrollToTopOnStep={step}><slot /></div>
    {#if $$slots.footer}<footer class="admin-form-footer"><slot name="footer" /></footer>{/if}
  </section>
</div>
