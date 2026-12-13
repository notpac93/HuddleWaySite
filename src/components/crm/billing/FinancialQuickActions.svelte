<script lang="ts">
  export let canExport: boolean;
  export let onExport: () => void;
  export let onReviewOverdue: () => void;
  export let onPaymentSetup: () => void;

  $: actions = [
    { label: 'Exports', path: 'M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4', run: onExport, primary: true, disabled: !canExport },
    { label: 'Review overdue', path: 'M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', run: onReviewOverdue },
    { label: 'Payment setup', path: 'M3 6h7m4 0h7M3 12h13m4 0h1M3 18h3m4 0h11M10 4v4m6 2v4m-10 2v4', run: onPaymentSetup },
  ];
</script>

<section class="finance-actions crm-branded-panel crm-branded-panel--flush" aria-labelledby="finance-actions-title">
  <h3 id="finance-actions-title" class="crm-ui-modal-title">Quick actions</h3>
  <div class="action-grid">
    {#each actions as action (action.label)}
      <button type="button" class={action.primary ? 'crm-auth-button-primary' : 'crm-auth-button-secondary'}
        disabled={action.disabled} on:click={action.run}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={action.path} /></svg>
        <span>{action.label}</span>
      </button>
    {/each}
  </div>
</section>

<style>
  .finance-actions { background: #f8f9fd; border: 1px solid #dce2e9; border-radius: 1.125rem; }
  h3 { border-bottom: 1px solid #dce2e9; padding: .875rem clamp(.625rem, 2vw, 1.25rem); }
  .action-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(.375rem, 1vw, .75rem); padding: clamp(.625rem, 2vw, 1.25rem); }
  .action-grid button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .5rem; min-height: 100px; min-width: 0; margin: 0; padding: .5rem .25rem; text-align: center; line-height: 1.25; }
  .action-grid span { font-size: .875rem; font-weight: 650; overflow-wrap: anywhere; }
  .action-grid svg { flex: none; }
</style>
