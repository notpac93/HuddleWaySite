<script lang="ts">
  import { tick } from 'svelte';
  import { backendClient } from '../../lib/api/backendClient';
  import { modalFocus } from '../../lib/ui/modalFocus';

  export let tenantId: string;
  export let onClose: () => void;

  let details = '';
  let email = '';
  let organization = '';
  let sending = false;
  let sent = false;
  let issueMissing = false;
  let deliveryError = '';
  let detailsField: HTMLTextAreaElement;
  let doneButton: HTMLButtonElement;

  function close() {
    if (!sending) onClose();
  }

  async function submit() {
    if (sending || sent) return;
    deliveryError = '';
    const message = details.trim();
    issueMissing = !message;
    if (issueMissing) {
      detailsField.focus();
      return;
    }
    sending = true;
    try {
      const result = await backendClient.request<{ success: boolean }>('/admin/issue-reports', {
        method: 'POST',
        body: {
          tenantId,
          details: message,
          ...(email.trim() && { email: email.trim() }),
          ...(organization.trim() && { organization: organization.trim() }),
        },
      });
      if (result?.success !== true) throw new Error('Delivery was not confirmed.');
      sent = true;
      await tick();
      doneButton?.focus();
    } catch {
      deliveryError = 'Could not send the report. Try again.';
    } finally {
      sending = false;
    }
  }
</script>

<div class="crm-ui-modal-root report-root" role="dialog" aria-modal="true" aria-labelledby="issue-report-title">
  <button type="button" class="crm-ui-backdrop" aria-label="Close report" tabindex="-1" disabled={sending} on:click={close}></button>
  <div class="report-panel" tabindex="-1" use:modalFocus={{ onEscape: close, initialFocusSelector: '#issue-report-title' }}>
    <h2 id="issue-report-title" tabindex="-1">{sent ? 'Report sent' : 'Report an issue or suggest an improvement'}</h2>
    {#if sent}
      <div class="report-actions">
        <button class="crm-ui-button-primary" type="button" bind:this={doneButton} on:click={close}>Done</button>
      </div>
    {:else}
      <form on:submit|preventDefault={submit} aria-busy={sending}>
        <fieldset disabled={sending}>
          <label for="issue-report-details">Issue or suggestion <span>(required)</span></label>
          <textarea
            id="issue-report-details"
            class="crm-ui-input"
            rows="4"
            maxlength="4000"
            required
            aria-invalid={issueMissing || undefined}
            aria-describedby={issueMissing ? 'issue-report-details-error' : undefined}
            bind:this={detailsField}
            bind:value={details}
            on:input={() => issueMissing = false}
          ></textarea>
          {#if issueMissing}<p id="issue-report-details-error" class="report-error" role="alert">Enter an issue or suggestion.</p>{/if}
          <div class="report-optionals">
            <div>
              <label for="issue-report-email">Email <span>(optional)</span></label>
              <input id="issue-report-email" class="crm-ui-input" type="email" maxlength="254" autocomplete="email" bind:value={email} />
            </div>
            <div>
              <label for="issue-report-organization">Program or organization <span>(optional)</span></label>
              <input id="issue-report-organization" class="crm-ui-input" maxlength="160" autocomplete="organization" bind:value={organization} />
            </div>
          </div>
        </fieldset>
        {#if deliveryError}<p class="report-error" role="alert">{deliveryError}</p>{/if}
        <div class="report-actions">
          <button class="crm-ui-button-secondary" type="button" disabled={sending} on:click={close}>Cancel</button>
          <button class="crm-ui-button-primary" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send report'}</button>
        </div>
      </form>
    {/if}
  </div>
</div>

<style>
  .report-root { display: grid; place-items: center; padding: 16px; }
  .report-panel {
    position: relative;
    width: min(100%, 32rem);
    padding: 24px;
    background: white;
    color: #172536;
    border-radius: 16px;
    box-shadow: var(--portal-shadow-raised, 0 16px 40px #14274833);
  }
  h2 { margin: 0 0 16px; font-size: 1.25rem; font-weight: 700; line-height: 1.25; }
  label { font-size: .875rem; font-weight: 600; }
  label span { color: #536179; font-weight: 400; }
  fieldset { min-width: 0; }
  textarea { resize: vertical; }
  textarea, input { font-size: 1rem; }
  .report-optionals { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
  .report-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin-top: 18px; }
  .report-error { margin-top: 8px; color: #a12a26; font-size: .875rem; }
  @media (max-width: 640px) {
    .report-root { align-items: end; padding: 0; }
    .report-panel { width: 100%; border-radius: 16px 16px 0 0; padding: 20px 16px max(20px, env(safe-area-inset-bottom)); }
    .report-optionals { grid-template-columns: minmax(0, 1fr); }
    .report-actions .crm-ui-button-primary { flex: 1; }
  }
</style>
