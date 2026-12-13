<script lang="ts">
  import { createEventDispatcher, onDestroy } from 'svelte';
  import { tenantIdStore } from '../../../lib/authStore';
  import { backendClient } from '../../../lib/api/backendClient';
  import { BackendApiError, createIdempotencyKey } from '../../../lib/api/BackendApi';
  import StatusButton from '../ui/StatusButton.svelte';
  import AdminFormDialog from '../ui/AdminFormDialog.svelte';
  import { refreshOperationalCollections } from '../../../lib/services/DataStore';
  import { dateOnlyKey, formatDateOnly } from '../../../lib/ui/dateOnly';

  export let season: any = null;

  const dispatch = createEventDispatcher();
  const supportedStatuses = ['active', 'upcoming', 'completed', 'archived'];

  let name = season ? season.name || season.title || '' : '';
  let status = supportedStatuses.includes(
    String(season?.status || '').trim().toLowerCase(),
  )
    ? String(season.status).trim().toLowerCase()
    : '';
  let imageUrl = season ? season.imageUrl || '' : '';
  let description = season ? season.description || '' : '';

  let startDate = dateOnlyKey(season?.startDate);
  let endDate = dateOnlyKey(season?.endDate);

  let submitState: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  let errorMessage = '';
  const auditReason = 'Season updated from CRM.';
  let operationKey = createIdempotencyKey('season-update');
  let payloadSignature = '';
  let operationGeneration = 0;
  let reviewing = false;
  let reviewedSignature = '';

  function buildPayloadSignature() {
    return JSON.stringify({
      tenantId: $tenantIdStore,
      seasonId: String(season?.id || '').trim(),
      name: name.trim(),
      status,
      imageUrl: imageUrl.trim(),
      description: description.trim(),
      startDate,
      endDate,
      auditReason: auditReason.trim(),
    });
  }

  $: {
    $tenantIdStore;
    season;
    name;
    status;
    imageUrl;
    description;
    startDate;
    endDate;
    const signature = buildPayloadSignature();
    if (reviewing && signature !== reviewedSignature) reviewing = false;
    if (signature !== payloadSignature && submitState !== 'loading') {
      payloadSignature = signature;
      operationKey = createIdempotencyKey('season-update');
      if (submitState === 'error') submitState = 'idle';
      errorMessage = '';
    } else if (signature !== payloadSignature && submitState === 'loading') {
      payloadSignature = signature;
      operationKey = createIdempotencyKey('season-update');
      operationGeneration += 1;
      submitState = 'error';
      errorMessage =
        'The organization or season details changed while saving. Review the form and try again.';
    }
  }

  async function handleSave() {
    if (
      submitState === 'loading'
      || submitState === 'success'
      || !name.trim()
    ) return;
    const seasonId = String(season?.id || '').trim();
    if (!seasonId) {
      errorMessage =
        'This season record is missing its identifier and cannot be updated.';
      return;
    }
    const tenantId = $tenantIdStore;
    if (!tenantId) {
      errorMessage = 'Select an organization before updating a season.';
      return;
    }
    if (!supportedStatuses.includes(status)) {
      errorMessage = 'Select a supported season status.';
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      errorMessage = 'Season end date cannot be before its start date.';
      return;
    }
    const generation = ++operationGeneration;
    const submittedSignature = buildPayloadSignature();
    if (submittedSignature !== payloadSignature) {
      payloadSignature = submittedSignature;
      operationKey = createIdempotencyKey('season-update');
    }
    const idempotencyKey = operationKey;

    submitState = 'loading';
    errorMessage = '';

    try {
      await backendClient.updateSeason(tenantId, seasonId, {
        name: name.trim(),
        status,
        description: description.trim(),
        startDate: startDate || null,
        endDate: endDate || null,
      }, auditReason.trim(), idempotencyKey);
      if (
        generation !== operationGeneration
        || $tenantIdStore !== tenantId
        || payloadSignature !== submittedSignature
      ) return;
      refreshOperationalCollections('seasons');
      submitState = 'success';
      dispatch('success');
      dispatch('close');
    } catch (error) {
      if (
        generation !== operationGeneration
        || $tenantIdStore !== tenantId
        || payloadSignature !== submittedSignature
      ) return;
      const supportId =
        error instanceof BackendApiError ? error.requestId : null;
      console.error('Season update failed.', {
        requestId: supportId || 'unavailable',
      });
      errorMessage = 'The season could not be updated.';
      submitState = 'error';
    }
  }

  function handleClose() {
    if (submitState === 'loading') return;
    operationGeneration += 1;
    dispatch('close');
  }

  onDestroy(() => {
    operationGeneration += 1;
  });

  function startReview() {
    reviewedSignature = buildPayloadSignature();
    reviewing = true;
  }

</script>

<AdminFormDialog title="Edit Season" titleId="modal-title" onClose={handleClose} busy={submitState === 'loading'}>
  <fieldset disabled={submitState === 'loading'} class="admin-form-fields">
    <label class="admin-form-field" for="season-edit-name">Season Name
      <input id="season-edit-name" type="text" bind:value={name} maxlength="160" required />
    </label>
    <div class="admin-form-pair">
      <label class="admin-form-field" for="season-edit-start">Start Date
        <input id="season-edit-start" type="date" bind:value={startDate} />
      </label>
      <label class="admin-form-field" for="season-edit-end">End Date
        <input id="season-edit-end" type="date" bind:value={endDate} min={startDate || undefined} />
      </label>
    </div>
    <label class="admin-form-field" for="season-edit-status">Status
      <select id="season-edit-status" bind:value={status} required>
        <option value="">Select status</option>
        <option value="active">Active</option>
        <option value="upcoming">Upcoming</option>
        <option value="completed">Completed</option>
        <option value="archived">Archived</option>
      </select>
    </label>
    <label class="admin-form-field" for="season-edit-description">Description / Notes
      <textarea id="season-edit-description" bind:value={description} maxlength="3000" rows="2"></textarea>
    </label>
    {#if reviewing}
      <section class="space-y-1 rounded-lg bg-[var(--crm-brand-surface)] p-4 text-sm text-[var(--crm-on-brand-surface)]" aria-label="Season change review">
        <h3 class="font-semibold">Review season changes</h3>
        <p><strong>Status</strong> {season?.status || 'Unavailable'} → {status}</p>
        <p><strong>Dates</strong> {formatDateOnly(season?.startDate)} – {formatDateOnly(season?.endDate)} → {formatDateOnly(startDate)} – {formatDateOnly(endDate)}</p>
        <p>Changes can affect registration, scheduling, and payments.</p>
      </section>
    {/if}
    {#if startDate && endDate && endDate < startDate}
      <p class="text-sm text-red-700" role="alert">End date must be on or after the start date.</p>
    {/if}
    {#if errorMessage}<p class="text-sm text-red-700" role="alert">{errorMessage}</p>{/if}
  </fieldset>
  <svelte:fragment slot="footer">
    <button type="button" disabled={submitState === 'loading'} on:click={handleClose} class="crm-auth-button-secondary">Cancel</button>
    <StatusButton
      type="button"
      state={submitState}
      on:click={() => reviewing ? handleSave() : startReview()}
      disabled={!name.trim() || !status || (startDate && endDate && endDate < startDate) || submitState === 'loading'}
      idleText={reviewing ? 'Confirm Changes' : 'Review Changes'}
      loadingText="Saving…"
      successText="Saved"
      errorText="Retry Season Update"
      class="crm-auth-button-primary"
    />
  </svelte:fragment>
</AdminFormDialog>
