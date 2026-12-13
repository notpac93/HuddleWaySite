<script lang="ts">
  import { programTermsStore } from '../../../lib/crm/programVocabulary';
  import { createEventDispatcher, onDestroy, tick } from 'svelte';
  import { tenantIdStore } from '../../../lib/authStore';
  import { backendClient } from '../../../lib/api/backendClient';
  import { BackendApiError, createIdempotencyKey, type CrmEventOccurrenceInput } from '../../../lib/api/BackendApi';
  import {
    seasonsStore,
    seasonsProjectionScope,
    teamsProjectionScope,
    teamsStore,
  } from '../../../lib/services/DataStore';
  import { RegistrationService } from '../../../lib/services/RegistrationService';
  import './schedule-creation.css';
  import DateTools from './RecurrenceSelector.svelte';
  import ScheduleTimeSlots from './ScheduleTimeSlots.svelte';
  import ScheduleOccurrenceEditor from './ScheduleOccurrenceEditor.svelte';
  import Icon from '../ui/Icon.svelte';
  import SelectChevron from '../ui/SelectChevron.svelte';
  import RecurrenceSelector from './EventRecurrenceEditor.svelte';
  import CreateRegistrationForm from '../registration/CreateRegistrationForm.svelte';
  import StatusButton from '../ui/StatusButton.svelte';
  import ImageFilePicker from '../ui/ImageFilePicker.svelte';
  import { validateImageFile } from '../../../lib/media/imageUpload';
  import AdminFormDialog from '../ui/AdminFormDialog.svelte';
  import { buildTeamReferenceIndex, teamReferenceMatches } from '../../../lib/ui/teamReferences';
  import EventCreationPreview from './EventCreationPreview.svelte';
  import RegistrationMethodPicker from './RegistrationMethodPicker.svelte';
  import EventPaymentTermsEditor from '../billing/EventPaymentTermsEditor.svelte';
  import type { ScheduleDateRule, ScheduleDraft } from '../../../lib/crm/scheduleDraft';

  const dispatch = createEventDispatcher();

  export let seasonId: string | null = null;
  export let teamId: string | null = null;
  export let initialDraft: ScheduleDraft | null = null;
  export let initialCover: File | null = null;
  export let onDraftChange: (draft: ScheduleDraft, cover: File | null) => void = () => {};

  const resumed = initialDraft;
  const draftId = resumed?.id ?? createIdempotencyKey('schedule-draft');
  if (resumed) seasonId = resumed.seasonId;

  // Schedule, when/where, details, registration, then published-event preview.
  let currentStep = resumed?.hasCover && !initialCover ? Math.min(resumed.step, 4) : resumed?.step ?? 1;
  const stepTitles = ['How often?', 'When?', 'Name', 'Details', 'Review schedule'];

  // Form State
  let title = resumed?.title ?? '';
  let scheduleKind: 'one_time' | 'recurring' | 'dates' | '' = resumed?.scheduleKind ?? '';

  let teams: {id: string, name: string}[] = [];
  let selectedTeamId = resumed?.teamId ?? '';
  let showTeamPicker = resumed?.showTeamPicker ?? false;
  let teamPicker: HTMLSelectElement | undefined;

  async function toggleTeamPicker() {
    showTeamPicker = !showTeamPicker;
    if (showTeamPicker) {
      await tick();
      teamPicker?.focus({ preventScroll: true });
    }
  }
  $: teams = $teamsStore.map((team) => ({
    id: String(team.id),
    name: team.name || 'Team name unavailable',
  }));
  $: if (!$teamsProjectionScope.loading && !$teamsProjectionScope.error && selectedTeamId && !teams.some((team) => team.id === selectedTeamId)) {
    selectedTeamId = '';
  }
  let preselectedTeam: string | null = resumed ? teamId : null;
  $: if (teamId && teamId !== preselectedTeam && teamReferences.get(teamId)?.documentId) {
    selectedTeamId = teamReferences.get(teamId)!.documentId;
    preselectedTeam = teamId;
    showTeamPicker = true;
  }

  let registrationForms: any[] = [];
  let selectedFormId = resumed?.selectedFormId ?? '';
  let registrationMethod: 'form' | 'easy' = resumed?.registrationMethod ?? 'form';
  let locallyCreatedForms: any[] = [];
  const activeForm = (form: any) => ['active', 'open'].includes(String(form.rawStatus || form.status || '').toLowerCase());
  function updateRegistrationForms(forms: any[]) {
    const received = new Set(forms.map(form => form.id));
    locallyCreatedForms = locallyCreatedForms.filter(form => !received.has(form.id));
    registrationForms = [...forms, ...locallyCreatedForms].filter(activeForm);
    if (selectedFormId && selectedFormId !== 'CREATE_NEW' && !registrationForms.some(form => form.id === selectedFormId)) selectedFormId = '';
    registrationFormsError = '';
  }
  let showCreateForm = false;
  let registrationFormsError = '';
  let loadedRegistrationTenant = '';
  let unsubscribeRegistrationForms = () => {};

  $: if (($tenantIdStore || '') !== loadedRegistrationTenant) {
    if (loadedRegistrationTenant) selectedFormId = '';
    loadedRegistrationTenant = $tenantIdStore || '';
    unsubscribeRegistrationForms();
    unsubscribeRegistrationForms = () => {};
    registrationForms = [];
    locallyCreatedForms = [];
    registrationFormsError = '';
    if (loadedRegistrationTenant) {
      const subscribedTenant = loadedRegistrationTenant;
      unsubscribeRegistrationForms = RegistrationService.subscribeToForms(
        subscribedTenant,
        (forms) => {
          if (loadedRegistrationTenant !== subscribedTenant) return;
          updateRegistrationForms(forms);
        },
        () => {
          if (loadedRegistrationTenant !== subscribedTenant) return;
          console.error('Registration forms could not be loaded.');
          registrationFormsError = 'Registration forms could not be loaded.';
        },
      );
    }
  }

  onDestroy(() => unsubscribeRegistrationForms());

  function handleFormSelectionChange() {
    if (selectedFormId === 'CREATE_NEW') {
      selectedFormId = '';
      showCreateForm = true;
    }
  }

  function handleRegistrationCreated(e: CustomEvent) {
    if (e.detail && e.detail.id) {
      locallyCreatedForms = [...locallyCreatedForms.filter(form => form.id !== e.detail.id), e.detail];
      registrationForms = [...registrationForms.filter(form => form.id !== e.detail.id), e.detail].filter(activeForm);
      selectedFormId = e.detail.id;
    }
    showCreateForm = false;
  }

  function formatDateKey(date: Date) {
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  let selectedDateKeys: string[] = resumed?.selectedDateKeys ?? [];
  let oneTimeDate = resumed?.oneTimeDate ?? '';
  let recurrenceStartDate = resumed?.recurrenceStartDate ?? '';
  let recurrenceEndDate = resumed?.recurrenceEndDate ?? '';
  let recurrencePattern = resumed?.recurrencePattern ?? 'weekly';
  let recurrenceDays: number[] = resumed?.recurrenceDays ?? [];
  let recurrenceSkipped: string[] = resumed?.recurrenceSkipped ?? [];
  const blankDateRule = (): ScheduleDateRule => ({ view: 'calendar', pattern: 'weekly', days: [], endDate: '', seasonId: '' });
  let dateRule = resumed?.dateRule ?? blankDateRule();
  let occurrenceOverrides: Record<string, { title?: string; location?: string; startTime?: string; endTime?: string }> = resumed?.occurrenceOverrides ?? {};
  let timeSlots = resumed?.timeSlots ?? [{ startTime: '', endTime: '' }];

  $: if (scheduleKind === 'one_time') {
    selectedDateKeys = oneTimeDate ? [oneTimeDate] : [];
  }

  let location = resumed?.location ?? '';
  let notes = resumed?.notes ?? '';
  let price = resumed?.price ?? '0';
  let paymentChoice: 'pay_in_full' | 'installments' = resumed?.paymentChoice ?? 'pay_in_full';
  let installmentCount = resumed?.installmentCount ?? 3;
  let installmentCadence: 'weekly' | 'monthly' = resumed?.installmentCadence ?? 'monthly';
  let coverPreviewUrl = '';
  let imageFile = initialCover;
  let previousCoverFile = initialCover;
  let coverRevision = resumed?.coverRevision ?? 0;
  $: if (imageFile !== previousCoverFile) {
    coverRevision += 1;
    previousCoverFile = imageFile;
  }
  $: updateCoverPreview(imageFile);
  function updateCoverPreview(imageFile: File | null) {
    if (coverPreviewUrl) URL.revokeObjectURL?.(coverPreviewUrl);
    coverPreviewUrl = imageFile && !validateImageFile(imageFile) && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(imageFile) : '';
  }
  onDestroy(() => { if (coverPreviewUrl) URL.revokeObjectURL?.(coverPreviewUrl); });
  let extraForm = resumed?.extraForm ?? false;
  $: teamReferences = buildTeamReferenceIndex($teamsStore);
  $: eligibleSeasons = $seasonsStore.filter((season) => ['active', 'upcoming'].includes(String(season.status || '').toLowerCase()) && (!season.teamId || ['all', 'program', 'general'].includes(String(season.teamId)) || teamReferenceMatches(teamReferences, season.teamId, selectedTeamId)));
  $: if (!$seasonsProjectionScope.loading && !$seasonsProjectionScope.error && !$teamsProjectionScope.loading && seasonId && !eligibleSeasons.some((season) => String(season.id) === seasonId)) seasonId = null;
  let imageValidationMessage = resumed?.hasCover && !initialCover ? 'Choose the cover photo again.' : '';

  // Publishing State
  const publishMode = 'draft' as const;

  let submitState: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  let errorMessage = '';
  const auditReason = 'Event drafts created from CRM.';
  let saveAttempt = resumed?.saveAttempt ?? null;
  let idempotencyKey = saveAttempt?.operationKey ?? createIdempotencyKey('event-series-create');
  let imageUploadKey = saveAttempt?.imageKey ?? createIdempotencyKey('event-cover-upload');
  let payloadSignature = saveAttempt?.signature ?? '';
  let currentPayloadSignature = '';
  let operationGeneration = 0;

  $: currentPayloadSignature = JSON.stringify({
    tenantId: $tenantIdStore,
    title: title.trim(),
    scheduleKind,
    selectedTeamId,
    selectedDateKeys,
    timeSlots,
    occurrenceOverrides,
    location: location.trim(),
    notes: notes.trim(),
    coverRevision,
    imageFile: imageFile
      ? { name: imageFile.name, type: imageFile.type, size: imageFile.size }
      : null,
    seasonId,
    selectedFormId,
    registrationMethod,
    price,
    paymentChoice,
    installmentCount,
    installmentCadence,
    extraForm,
    auditReason: auditReason.trim(),
  });
  $: {
    const signature = currentPayloadSignature;
    if (signature !== payloadSignature && submitState !== 'loading') {
      payloadSignature = signature;
      idempotencyKey = createIdempotencyKey('event-series-create');
      imageUploadKey = createIdempotencyKey('event-cover-upload');
      if (submitState === 'error') submitState = 'idle';
      errorMessage = '';
    } else if (signature !== payloadSignature) {
      payloadSignature = signature;
      idempotencyKey = createIdempotencyKey('event-series-create');
      operationGeneration += 1;
      submitState = 'error';
      errorMessage =
        'The organization or schedule changed while saving. Review the form and try again.';
    }
  }

  $: if (scheduleKind && submitState !== 'success') {
    onDraftChange({
      id: draftId, step: currentStep, title, scheduleKind, teamId: selectedTeamId, showTeamPicker,
      selectedFormId, registrationMethod, selectedDateKeys, oneTimeDate, recurrenceStartDate,
      recurrenceEndDate, recurrencePattern, recurrenceDays, recurrenceSkipped, dateRule, occurrenceOverrides,
      timeSlots, location, notes, price, paymentChoice, installmentCount, installmentCadence,
      seasonId, extraForm, coverRevision, hasCover: Boolean(imageFile), saveAttempt,
    }, imageFile);
  }

  onDestroy(() => {
    operationGeneration += 1;
  });

  function occurrenceInput(dateKey: string, startTime: string, endTime: string): CrmEventOccurrenceInput {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!timeZone) throw new Error('Your browser time zone could not be determined.');
    const startAt = new Date(`${dateKey}T${startTime}:00`);
    const endAt = new Date(`${dateKey}T${endTime}:00`);
    if (
      Number.isNaN(startAt.getTime())
      || Number.isNaN(endAt.getTime())
      || formatDateKey(startAt) !== dateKey
      || formatDateKey(endAt) !== dateKey
      || startAt.toTimeString().slice(0, 5) !== startTime
      || endAt.toTimeString().slice(0, 5) !== endTime
    ) {
      throw new Error('Enter valid dates and times.');
    }
    return {
      dateKey,
      startTime,
      endTime,
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
      timeZone,
    };
  }

  function handleNext() {
    errorMessage = '';
    if (currentStep === 1 && !scheduleKind) { errorMessage = 'Choose how often to add to your schedule.'; return; }
    if (currentStep === 2 && (!selectedDateKeys.length || !hasValidTimeSlots() || !hasUniqueTimeSlots() || hasOverlappingTimeSlots() || selectedDateKeys.length * timeSlots.length > 200)) { errorMessage = 'Choose dates and valid, non-overlapping times for up to 200 sessions.'; return; }
    if (currentStep === 3 && !title.trim()) { errorMessage = 'Enter an activity name.'; return; }
    if (currentStep === 4) {
      if (registrationMethod === 'form' && selectedFormId && (!seasonId || extraForm) && !registrationForms.some(form => form.id === selectedFormId && activeForm(form))) { errorMessage = 'Choose an open registration form.'; return; }
      imageValidationMessage = validateImageFile(imageFile);
      if (imageValidationMessage) return;
      if (!seasonId && (!/^\d+(\.\d{1,2})?$/.test(price.trim()) || Number(price) < 0)) { errorMessage = 'Enter a price of $0 or more.'; return; }
      if (!seasonId && Number(price) > 0 && registrationMethod !== 'easy' && !selectedFormId) { errorMessage = 'Choose a registration form for this paid schedule.'; return; }
    }
    currentStep++;
  }

  function scheduleSummary() {
    const date = selectedDateKeys[0];
    const dateLabel = selectedDateKeys.length === 1 && date ? new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : `${selectedDateKeys.length} dates`;
    const timeLabel = (value: string) => new Date(`2026-01-01T${value}:00`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return `${dateLabel} · ${timeSlots.length === 1 ? `${timeLabel(timeSlots[0].startTime)}–${timeLabel(timeSlots[0].endTime)}` : `${timeSlots.length} times per date`}`;
  }

  function choosePattern(kind: 'one_time' | 'recurring' | 'dates') {
    if (scheduleKind !== kind) { selectedDateKeys = []; oneTimeDate = ''; recurrenceStartDate = ''; recurrenceEndDate = ''; recurrenceDays = []; recurrenceSkipped = []; dateRule = blankDateRule(); occurrenceOverrides = {}; }
    scheduleKind = kind; errorMessage = ''; currentStep = 2;
  }

  function handleBack() {
    if (currentStep > 1) {
      currentStep--;
    }
  }

  function handleCancel() {
    if (submitState === 'loading') return;
    operationGeneration += 1;
    dispatch('cancel');
  }

  function hasValidTimeSlots() {
    return timeSlots.length > 0 && timeSlots.every(({ startTime, endTime }) => (
      /^\d{2}:\d{2}$/.test(startTime)
      && /^\d{2}:\d{2}$/.test(endTime)
      && endTime > startTime
    ));
  }

  function hasUniqueTimeSlots() {
    return new Set(
      timeSlots.map(({ startTime, endTime }) => `${startTime}-${endTime}`),
    ).size === timeSlots.length;
  }

  function hasOverlappingTimeSlots() {
    const sorted = [...timeSlots].sort((first, second) => first.startTime.localeCompare(second.startTime));
    return sorted.some((slot, index) => index > 0 && slot.startTime < sorted[index - 1].endTime);
  }

  function customizedOccurrencesValid() {
    return selectedDateKeys.every(date => {
      const slots = timeSlots.map((slot, index) => ({ ...slot, ...occurrenceOverrides[`${date}:${index}`] })).sort((a, b) => a.startTime.localeCompare(b.startTime));
      return slots.every((slot, index) => /^\d{2}:\d{2}$/.test(slot.startTime) && /^\d{2}:\d{2}$/.test(slot.endTime) && slot.endTime > slot.startTime && (!index || slot.startTime >= slots[index - 1].endTime));
    });
  }

  async function handleSave() {
    if (submitState === 'loading') return;
    const tenantId = $tenantIdStore;
    if (!tenantId) {
      errorMessage = 'No active organization found.';
      return;
    }
    if (selectedDateKeys.length === 0) {
      errorMessage = 'Select at least one date.';
      currentStep = 2;
      return;
    }
    if (!hasValidTimeSlots()) {
      errorMessage = 'Each end time must be later than its start time.';
      currentStep = 2;
      return;
    }
    if (!hasUniqueTimeSlots()) {
      errorMessage = 'Remove duplicate times before saving.';
      currentStep = 2;
      return;
    }
    if (hasOverlappingTimeSlots()) {
      errorMessage = 'Times cannot overlap.';
      currentStep = 2;
      return;
    }
    if (selectedDateKeys.length * timeSlots.length > 200) {
      errorMessage = 'Schedule up to 200 sessions at a time.';
      currentStep = 2;
      return;
    }
    if (!title.trim()) { errorMessage = 'Add an activity name.'; currentStep = 3; return; }
    if (!customizedOccurrencesValid()) { errorMessage = 'Check the customized times. Sessions must end after they start and cannot overlap.'; currentStep = 5; return; }
    if (registrationMethod === 'form' && selectedFormId && (!seasonId || extraForm) && !registrationForms.some(form => form.id === selectedFormId && activeForm(form))) {
      errorMessage = 'Choose an open registration form.';
      currentStep = 4;
      return;
    }
    const normalizedPrice = seasonId ? '0' : price.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(normalizedPrice)) {
      errorMessage = 'Enter a valid registration price with no more than two decimal places.';
      return;
    }
    const priceCents = Math.round(Number(normalizedPrice) * 100);
    if (priceCents > 0 && registrationMethod !== 'easy' && !selectedFormId) {
      errorMessage = 'Select a registration form before charging.';
      return;
    }

    const generation = ++operationGeneration;
    const submittedSignature = currentPayloadSignature;
    if (submittedSignature !== payloadSignature) {
      payloadSignature = submittedSignature;
      idempotencyKey = createIdempotencyKey('event-series-create');
    }
    const operationKey = idempotencyKey;
    saveAttempt = { signature: submittedSignature, operationKey, imageKey: imageUploadKey };
    submitState = 'loading';
    errorMessage = '';

    try {
      const flatOccurrences = selectedDateKeys.flatMap(dateKey =>
        timeSlots.map((slot, index) => {
          const edit = occurrenceOverrides[`${dateKey}:${index}`] || {};
          return { ...occurrenceInput(dateKey, edit.startTime ?? slot.startTime, edit.endTime ?? slot.endTime), ...(edit.title?.trim() ? { title: edit.title.trim() } : {}), ...(edit.location !== undefined ? { location: edit.location.trim() } : {}) };
        })
      );
      const uploadedImage = imageFile
        ? await backendClient.uploadImageAsset(
          tenantId,
          imageFile,
          'event-cover',
          imageUploadKey,
        )
        : null;
      if (
        generation !== operationGeneration
        || $tenantIdStore !== tenantId
        || payloadSignature !== submittedSignature
      ) return;
      const createdEvent = await backendClient.createEventSeries(
        tenantId,
        {
          teamId: selectedTeamId || null,
          title: title.trim(),
          type: 'Other',
          occurrences: flatOccurrences,
          location: location.trim(),
          notes: notes.trim(),
          imageReservationId: uploadedImage?.reservationId || null,
          seasonId: seasonId || null,
          seasonCoverage: Boolean(seasonId),
          registrationFormId: registrationMethod === 'easy' || (seasonId && !extraForm) ? null : selectedFormId || null,
          registrationMethod,
          publishMode,
          priceCents,
          paymentTerms: {
            mode: priceCents > 0 ? paymentChoice : 'pay_in_full',
            adminChoiceConfirmed: true,
            installmentCount: priceCents > 0 && paymentChoice === 'installments' ? installmentCount : 1,
            cadence: priceCents > 0 && paymentChoice === 'installments' ? installmentCadence : null,
            currency: 'usd',
            version: 1,
          },
          paymentPolicies: null,
        },
        auditReason.trim(),
        operationKey,
      );
      if (uploadedImage) {
        await backendClient.publishImageAsset(
          tenantId,
          uploadedImage.reservationId,
          'event',
          createdEvent.eventIds || [],
          'Bind the verified event cover to the created event series.',
          `${imageUploadKey}:publish`,
        );
      }
      if (
        generation !== operationGeneration
        || $tenantIdStore !== tenantId
        || payloadSignature !== submittedSignature
      ) return;
      submitState = 'success';
      dispatch('success');
    } catch (err: unknown) {
      if (
        generation !== operationGeneration
        || $tenantIdStore !== tenantId
        || payloadSignature !== submittedSignature
      ) return;
      const supportId = err instanceof BackendApiError ? err.requestId : null;
      console.error('Event draft creation failed.', {
        requestId: supportId || 'unavailable',
      });
      errorMessage = 'The schedule draft could not be saved.';
      submitState = 'error';
    }
  }
</script>

<AdminFormDialog title="Add to Schedule" branded titleId="event-create-dialog-title" onClose={handleCancel} onBack={currentStep > 1 ? handleBack : undefined} busy={submitState === 'loading'} step={currentStep}>
    <fieldset disabled={submitState === 'loading'} class="schedule-create-content">
      <nav class="schedule-steps" aria-label="Creation progress">{#each ['Pattern', 'When', 'Name', 'Details', 'Review'] as label, index}<span aria-current={currentStep === index + 1 ? 'step' : undefined}>{label}</span>{/each}</nav>
      <h2 id="event-create-title">{stepTitles[currentStep - 1]}</h2>
      <div class="schedule-step-content">
      {#if currentStep === 1}
        <div class="schedule-pattern-options">{#each [{ kind: 'one_time', name: 'Once', marks: [9] }, { kind: 'recurring', name: 'Repeats', marks: [2, 9, 16] }, { kind: 'dates', name: 'Choose dates', marks: [1, 10, 19] }] as option}
          <button type="button" class="schedule-pattern-option" on:click={() => choosePattern(option.kind as 'one_time' | 'recurring' | 'dates')}><span class="schedule-pattern-picture" aria-hidden="true">{#each Array.from({ length: 21 }, (_, index) => index) as dot}<i class:marked={option.marks.includes(dot)}></i>{/each}</span><span><strong>{option.name}</strong></span><Icon name="chevronRight" size={20} /></button>
        {/each}</div>
      {:else if currentStep === 2}
        {#if scheduleKind === 'one_time'}<label class="schedule-field">Date<input type="date" aria-label="Date" bind:value={oneTimeDate} /></label>
        {:else if scheduleKind === 'dates'}<DateTools bind:selectedDateKeys bind:rule={dateRule} />
        {:else}<RecurrenceSelector bind:selectedDateKeys bind:startDate={recurrenceStartDate} bind:endDate={recurrenceEndDate} bind:pattern={recurrencePattern} bind:days={recurrenceDays} bind:skipped={recurrenceSkipped} />{/if}
        <ScheduleTimeSlots bind:slots={timeSlots} />
      {:else if currentStep === 3}
        <div class="schedule-chosen-summary"><Icon name="events" size={20} /><span>{scheduleSummary()}</span><button type="button" class="schedule-icon" aria-label="Edit schedule" on:click={() => currentStep = 2}><Icon name="pencil" size={16} /></button></div>
        <label class="schedule-field">Activity name<input type="text" bind:value={title} maxlength="200" /></label>
        <div class="schedule-team-association">
          <span>{teams.find(team => team.id === selectedTeamId)?.name || 'Entire program'}</span>
          <button type="button" class="schedule-team-action" aria-expanded={showTeamPicker} aria-controls="schedule-team-picker" on:click={toggleTeamPicker}>
            {showTeamPicker ? 'Hide picker' : selectedTeamId ? `Change ${$programTermsStore.group.toLowerCase()}` : `Add to ${$programTermsStore.group.toLowerCase()}`}
          </button>
        </div>
        <div id="schedule-team-picker" hidden={!showTeamPicker}>
          <label class="schedule-field">{$programTermsStore.group}
            <SelectChevron><select bind:this={teamPicker} bind:value={selectedTeamId}>
              <option value="">Entire program</option>
              {#each teams as team (team.id)}<option value={team.id}>{team.name}</option>{/each}
            </select></SelectChevron>
          </label>
        </div>
        {#if $teamsProjectionScope.error}<p class="schedule-error" role="alert">{$teamsProjectionScope.error}</p>{/if}
        <label class="schedule-field">Location<input type="text" aria-label="Location" bind:value={location} maxlength="500" /></label>
        {:else if currentStep === 4}
          {#snippet seasonField()}
            <label class="schedule-field">Season
              <SelectChevron><select bind:value={seasonId}>
                <option value={null}>No season</option>
                {#each eligibleSeasons as season (season.id)}<option value={String(season.id)}>{season.name || season.title || 'Season name unavailable'}</option>{/each}
              </select></SelectChevron>
            </label>
          {/snippet}
          <div class="schedule-registration">
            {#if seasonId}
              <div class="schedule-registration-pair">
                {@render seasonField()}
                <p class="schedule-season-included">Included in season price</p>
              </div>
              <label class="schedule-extra-form"><input type="checkbox" bind:checked={extraForm} /> Collect an additional form</label>
            {:else}
              <EventPaymentTermsEditor compact currency="USD" bind:price bind:choice={paymentChoice} bind:installmentCount bind:cadence={installmentCadence}>
                <svelte:fragment slot="leading">{@render seasonField()}</svelte:fragment>
              </EventPaymentTermsEditor>
            {/if}
            {#if !seasonId || extraForm}<RegistrationMethodPicker compact bind:value={registrationMethod} />{/if}
            {#if registrationMethod === 'form' && (!seasonId || extraForm)}
              <label class="schedule-field schedule-form-choice">Registration form
                <SelectChevron><select bind:value={selectedFormId} on:change={handleFormSelectionChange}>
                  <option value="" disabled={!seasonId && Number(price) > 0}>{!seasonId && Number(price) > 0 ? 'Choose a registration form' : 'No new form needed'}</option>
                  {#each registrationForms as form (form.id)}<option value={form.id}>{form.title}</option>{/each}
                  <option value="CREATE_NEW">+ Create a new form</option>
                </select></SelectChevron>
              </label>
            {/if}
            {#if registrationFormsError}<p class="text-sm text-red-700" role="alert">{registrationFormsError}</p>{/if}
          </div>
          <ImageFilePicker inputId="event-create-image" label="Cover image" currentUrl={coverPreviewUrl} photo bind:selectedFile={imageFile} bind:validationMessage={imageValidationMessage} disabled={submitState === 'loading'} />
          <label class="crm-ui-label block">Notes<textarea bind:value={notes} maxlength="5000" rows="2" class="crm-ui-input mt-2"></textarea></label>
        {:else}
          <ScheduleOccurrenceEditor dates={selectedDateKeys} slots={timeSlots} {title} {location} bind:overrides={occurrenceOverrides} />
          <details class="schedule-extra"><summary>App preview</summary><EventCreationPreview {title} team={teams.find((team) => team.id === selectedTeamId)?.name || 'Entire program'} dates={selectedDateKeys} slots={timeSlots} {location} {notes} imageUrl={coverPreviewUrl} seasonName={eligibleSeasons.find((season) => String(season.id) === seasonId)?.name || eligibleSeasons.find((season) => String(season.id) === seasonId)?.title || ''} price={Number(price)} installments={paymentChoice === 'installments' ? installmentCount : 1} cadence={installmentCadence} {registrationMethod} registration={registrationMethod === 'easy' || Boolean(selectedFormId && (!seasonId || extraForm))} /></details>
        {/if}

      </div>
      {#if errorMessage}<p class="schedule-error" role="alert">{errorMessage}</p>{/if}
    </fieldset>
  <svelte:fragment slot="footer">
    {#if currentStep === 1}
      <button type="button" class="crm-auth-button-secondary" on:click={handleCancel}>Cancel</button>
    {:else if currentStep < 5}
      <button type="button" class="crm-auth-button-primary" disabled={submitState === 'loading'} on:click={handleNext}>{['', 'Next: Name', 'Next: Details', 'Review schedule'][currentStep - 1]}</button>
    {:else}
      <StatusButton state={submitState} on:click={handleSave} idleText="Save draft" loadingText="Saving…" successText="Saved" errorText="Retry save" class="crm-auth-button-primary" />
    {/if}
  </svelte:fragment>
</AdminFormDialog>
{#if showCreateForm}<CreateRegistrationForm previewEvent={{ title, date: selectedDateKeys[0] ? new Date(`${selectedDateKeys[0]}T${timeSlots[0]?.startTime || '00:00'}:00`).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '', price: seasonId ? 'Included with season' : Number(price) > 0 ? `$${Number(price).toFixed(2)}` : 'Free', imageUrl: coverPreviewUrl }} on:success={handleRegistrationCreated} on:cancel={() => showCreateForm = false} />{/if}
