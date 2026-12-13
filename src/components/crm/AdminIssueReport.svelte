<script lang="ts">
  import { tick } from 'svelte';
  import { backendClient } from '../../lib/api/backendClient';
  import AdminFormDialog from './ui/AdminFormDialog.svelte';

  export let tenantId: string;
  export let onClose: () => void;
  export let screenshot: string | null = null;
  export let fromShake = false;
  let screenshotRemoved = false;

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
          ...(screenshot && !screenshotRemoved && { screenshot }),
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

<svelte:head><link rel="stylesheet" href="/admin-issue-report.css" /></svelte:head>

<AdminFormDialog title={sent ? 'Report sent' : 'Report an issue'} titleId="issue-report-title" onClose={close} busy={sending} wide={Boolean(screenshot && !screenshotRemoved && !sent)} aboveWorkspace>
  {#if !sent}
    <form id="issue-report-form" class="crm-issue-report" on:submit|preventDefault={submit} aria-busy={sending}>
      <fieldset disabled={sending} class="admin-form-fields">
        <div class="report-composer" class:with-screenshot={screenshot && !screenshotRemoved}>
          <div class="admin-form-field">
            <label for="issue-report-details">Issue or suggestion</label>
            <textarea
              id="issue-report-details"
              aria-label="Issue or suggestion (required)"
              rows="5"
              maxlength="4000"
              required
              aria-invalid={issueMissing || undefined}
              aria-describedby={issueMissing ? 'issue-report-details-error' : undefined}
              bind:this={detailsField}
              bind:value={details}
              on:input={() => issueMissing = false}
            ></textarea>
            {#if issueMissing}<p id="issue-report-details-error" class="report-error" role="alert">Enter an issue or suggestion.</p>{/if}
          </div>
          {#if screenshot && !screenshotRemoved}
            <figure class="report-screenshot">
              <img src={`data:image/jpeg;base64,${screenshot}`} alt="Screenshot of the Admin workspace before this report opened" />
              <button type="button" on:click={() => { screenshotRemoved = true; detailsField.focus(); }}>Remove screenshot</button>
            </figure>
          {/if}
        </div>
        {#if fromShake && !screenshot}<p class="report-error" role="status">Screenshot unavailable.</p>{/if}
        <div class="admin-form-pair report-optionals">
          <label class="admin-form-field" for="issue-report-email">Email
            <input id="issue-report-email" aria-label="Email (optional)" type="email" maxlength="254" autocomplete="email" bind:value={email} />
          </label>
          <label class="admin-form-field" for="issue-report-organization">Program or organization
            <input id="issue-report-organization" aria-label="Program or organization (optional)" maxlength="160" autocomplete="organization" bind:value={organization} />
          </label>
        </div>
      </fieldset>
      {#if deliveryError}<p class="report-error mt-3" role="alert">{deliveryError}</p>{/if}
    </form>
  {/if}
  <svelte:fragment slot="footer">
    {#if sent}
      <button class="crm-auth-button-primary" type="button" bind:this={doneButton} on:click={close}>Done</button>
    {:else}
      <button class="crm-auth-button-secondary" type="button" disabled={sending} on:click={close}>Cancel</button>
      <button class="crm-auth-button-primary" form="issue-report-form" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send report'}</button>
    {/if}
  </svelte:fragment>
</AdminFormDialog>
