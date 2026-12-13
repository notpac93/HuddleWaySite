<script lang="ts">
  import { createEventDispatcher, onDestroy } from 'svelte';
  import { tenantIdStore } from '../../../lib/authStore';
  import { backendClient } from '../../../lib/api/backendClient';
  import { BackendApiError, createIdempotencyKey } from '../../../lib/api/BackendApi';
  import { RegistrationService } from '../../../lib/services/RegistrationService';
  import CreateRegistrationForm from '../registration/CreateRegistrationForm.svelte';
  import StatusButton from '../ui/StatusButton.svelte';
  import AdminFormDialog from '../ui/AdminFormDialog.svelte';
  import { refreshOperationalCollections } from '../../../lib/services/DataStore';

  export let activeTeam: any = null;

  const dispatch = createEventDispatcher();
  const supportedStatuses = ['active', 'upcoming', 'completed', 'archived'];

  let name = '';
  let startDate = '';
  let endDate = '';
  let status = 'active';
  let registrationForms: any[] = [];
  let selectedFormId = '';
  let showCreateForm = false;
  let registrationFormsLoading = false;
  let registrationFormsError = '';
  let loadedRegistrationTenant = '';
  let unsubscribeRegistrationForms = () => {};
  let submitState: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  let errorMessage = '';
  const auditReason = 'Season created from CRM.';
  let operationKey = createIdempotencyKey('season-create');
  let payloadSignature = '';
  let operationGeneration = 0;

  $: if (($tenantIdStore || '') !== loadedRegistrationTenant) {
    loadedRegistrationTenant = $tenantIdStore || '';
    unsubscribeRegistrationForms();
    unsubscribeRegistrationForms = () => {};
    registrationForms = [];
    selectedFormId = '';
    registrationFormsError = '';
    registrationFormsLoading = Boolean(loadedRegistrationTenant);
    if (loadedRegistrationTenant) {
      const subscribedTenant = loadedRegistrationTenant;
      unsubscribeRegistrationForms = RegistrationService.subscribeToForms(
        subscribedTenant,
        (forms) => {
          if (loadedRegistrationTenant !== subscribedTenant) return;
          registrationForms = forms
            .map((form) => ({
              ...form,
              id: String(form?.id || '').trim(),
              title: String(form?.title || form?.name || 'Form name unavailable'),
            }))
            .filter((form) => Boolean(form.id));
          registrationFormsLoading = false;
        },
        () => {
          if (loadedRegistrationTenant !== subscribedTenant) return;
          console.error('Registration forms could not be loaded.');
          registrationFormsLoading = false;
          registrationFormsError = 'Registration forms could not be loaded.';
        },
      );
    }
  }

  function handleFormSelectionChange() {
    if (selectedFormId === 'CREATE_NEW') {
      selectedFormId = '';
      showCreateForm = true;
    }
  }

  function handleRegistrationCreated(event: CustomEvent) {
    if (event.detail?.id) {
      registrationForms = [...registrationForms, event.detail];
      selectedFormId = event.detail.id;
    }
    showCreateForm = false;
  }

  function buildPayloadSignature() {
    return JSON.stringify({
      tenantId: $tenantIdStore,
      teamId: String(activeTeam?.id || '').trim() || null,
      name: name.trim(),
      startDate,
      endDate,
      status,
      registrationFormId: selectedFormId || null,
      auditReason: auditReason.trim(),
    });
  }

  $: {
    $tenantIdStore;
    activeTeam;
    name;
    startDate;
    endDate;
    status;
    selectedFormId;
    const signature = buildPayloadSignature();
    if (signature !== payloadSignature && submitState !== 'loading') {
      payloadSignature = signature;
      operationKey = createIdempotencyKey('season-create');
      if (submitState === 'error') submitState = 'idle';
      errorMessage = '';
    } else if (signature !== payloadSignature && submitState === 'loading') {
      payloadSignature = signature;
      operationKey = createIdempotencyKey('season-create');
      operationGeneration += 1;
      submitState = 'error';
      errorMessage =
        'The organization or season details changed while saving. Review the form and try again.';
    }
  }

  async function handleCreate() {
    if (
      submitState === 'loading'
      || submitState === 'success'
      || !name.trim()
    ) return;
    const tenantId = $tenantIdStore;
    if (!tenantId) {
      errorMessage = 'Select an organization before creating a season.';
      return;
    }
    if (!startDate || !endDate) {
      errorMessage = 'Choose a start date and an end date.';
      return;
    }
    if (endDate < startDate) {
      errorMessage = 'Season end date cannot be before its start date.';
      return;
    }
    if (!supportedStatuses.includes(status)) {
      errorMessage = 'Select a supported season status.';
      return;
    }
    const generation = ++operationGeneration;
    const submittedSignature = buildPayloadSignature();
    if (submittedSignature !== payloadSignature) {
      payloadSignature = submittedSignature;
      operationKey = createIdempotencyKey('season-create');
    }
    const idempotencyKey = operationKey;
    submitState = 'loading';
    errorMessage = '';

    try {
      const response = await backendClient.createSeason(
        tenantId,
        {
          teamId: String(activeTeam?.id || '').trim() || null,
          name: name.trim(),
          startDate,
          endDate,
          status,
          registrationFormId: selectedFormId || null,
        },
        auditReason.trim(),
        idempotencyKey,
      );
      if (
        generation !== operationGeneration
        || $tenantIdStore !== tenantId
        || payloadSignature !== submittedSignature
      ) return;
      refreshOperationalCollections('seasons');
      submitState = 'success';
      dispatch('success', { id: response.id, name: name.trim() });
      dispatch('close');
    } catch (error) {
      if (
        generation !== operationGeneration
        || $tenantIdStore !== tenantId
        || payloadSignature !== submittedSignature
      ) return;
      const supportId =
        error instanceof BackendApiError ? error.requestId : null;
      console.error('Season creation failed.', {
        requestId: supportId || 'unavailable',
      });
      errorMessage = 'The season could not be created.';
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
    unsubscribeRegistrationForms();
  });

</script>

<AdminFormDialog title="Create Season" titleId="modal-title" onClose={handleClose} busy={submitState === 'loading'}>
  <fieldset disabled={submitState === 'loading'} class="admin-form-fields">
    <label class="admin-form-field" for="season-create-name">Season Name
      <input id="season-create-name" type="text" bind:value={name} maxlength="160" required />
    </label>
    <div class="admin-form-pair">
      <label class="admin-form-field" for="season-create-start">Start Date
        <input id="season-create-start" type="date" bind:value={startDate} required />
      </label>
      <label class="admin-form-field" for="season-create-end">End Date
        <input id="season-create-end" type="date" bind:value={endDate} min={startDate || undefined} required />
      </label>
    </div>
    <label class="admin-form-field" for="season-create-status">Initial Status
      <select id="season-create-status" bind:value={status}>
        <option value="upcoming">Upcoming</option>
        <option value="active">Active</option>
        <option value="completed">Completed</option>
        <option value="archived">Archived</option>
      </select>
    </label>
    {#if activeTeam?.id && (activeTeam.name || activeTeam.title)}
      <div class="admin-form-field">Team <span class="font-normal">{activeTeam.name || activeTeam.title}</span></div>
    {/if}
    <label class="admin-form-field" for="season-create-registration-form">Registration Form
      <select id="season-create-registration-form" bind:value={selectedFormId} on:change={handleFormSelectionChange}>
        <option value="">No registration form</option>
        {#each registrationForms as form (form.id)}
          <option value={form.id}>{form.title} · {form.status || 'status unavailable'}</option>
        {/each}
        <option value="CREATE_NEW">Create registration form</option>
      </select>
    </label>
    {#if registrationFormsLoading}
      <p class="text-sm" role="status">Loading registration forms…</p>
    {:else if registrationFormsError}
      <p class="text-sm text-red-700" role="alert">{registrationFormsError}</p>
    {/if}
    {#if startDate && endDate && endDate < startDate}
      <p class="text-sm text-red-700" role="alert">End date must be on or after the start date.</p>
    {/if}
    {#if errorMessage}<p class="text-sm text-red-700" role="alert">{errorMessage}</p>{/if}
  </fieldset>
  <svelte:fragment slot="footer">
    <button type="button" class="crm-auth-button-secondary" disabled={submitState === 'loading'} on:click={handleClose}>Cancel</button>
    <StatusButton
      type="button"
      state={submitState}
      on:click={handleCreate}
      disabled={!name.trim() || !startDate || !endDate || endDate < startDate || submitState === 'loading'}
      idleText="Create Season"
      loadingText="Creating…"
      successText="Created"
      class="crm-auth-button-primary"
    />
  </svelte:fragment>
</AdminFormDialog>

{#if showCreateForm}
  <CreateRegistrationForm
    on:success={handleRegistrationCreated}
    on:cancel={() => showCreateForm = false}
  />
{/if}
