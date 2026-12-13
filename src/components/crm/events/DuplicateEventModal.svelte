<script lang="ts">
  import { createEventDispatcher, onDestroy } from 'svelte';
  import { tenantIdStore } from '../../../lib/authStore';
  import { backendClient } from '../../../lib/api/backendClient';
  import { BackendApiError, createIdempotencyKey, type CrmEventOccurrenceInput } from '../../../lib/api/BackendApi';
  import RecurrenceSelector from './RecurrenceSelector.svelte';
  import StatusButton from '../ui/StatusButton.svelte';
  import AdminFormDialog from '../ui/AdminFormDialog.svelte';
  import ScheduleTimeSlots from './ScheduleTimeSlots.svelte';
  import Icon from '../ui/Icon.svelte';

  type DuplicableEvent = {
    id: string;
    title: string;
    dateObj?: Date | null;
    endDateObj?: Date | null;
    dateKey?: string;
    time?: string;
    location?: string;
    imageUrl?: string;
    teamId?: string | null;
    eventSeriesId?: string | null;
    type?: string;
    notes?: string;
    seasonId?: string | null;
    registrationFormId?: string | null;
    isRegistrationEnabled?: boolean;
  };

  export let event: DuplicableEvent | null = null;
  export let isOpen = false;

  const dispatch = createEventDispatcher();

  let selectedDateKeys: string[] = [];
  let submitState: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  let saveError = '';
  const automaticAuditReason = 'Event dates added from CRM.';
  let auditReason = automaticAuditReason;
  let operationKey = createIdempotencyKey('event-duplicate');
  let payloadSignature = '';
  let currentPayloadSignature = '';
  let openIdentity = '';
  let tenantAtOpen = '';
  let operationGeneration = 0;
  let originalStartTime = '';

  let timeSlots = [{ startTime: '', endTime: '' }];
  let showTimes = false;

  $: if (isOpen && event && openIdentity !== event.id) {
    openIdentity = event.id;
    tenantAtOpen = $tenantIdStore;
    selectedDateKeys = [];
    submitState = 'idle';
    saveError = '';
    auditReason = automaticAuditReason;
    showTimes = false;
    if (event.dateObj instanceof Date) {
      originalStartTime = event.dateObj.toTimeString().slice(0, 5);
    } else if (event.time) {
      let h = parseInt(event.time);
      if (event.time.toLowerCase().includes('pm') && h < 12) h += 12;
      if (event.time.toLowerCase().includes('am') && h === 12) h = 0;

      const parts = event.time.split(':');
      let m = '00';
      if (parts.length > 1) {
        m = parts[1].replace(/[^0-9]/g, '');
      }

      originalStartTime = `${h.toString().padStart(2, '0')}:${m}`;
    } else {
      originalStartTime = '';
    }
    const originalEndTime = event.endDateObj instanceof Date
      ? event.endDateObj.toTimeString().slice(0, 5)
      : '';
    timeSlots = [{
      startTime: originalStartTime,
      endTime: originalEndTime > originalStartTime
        ? originalEndTime
        : '',
    }];
  }
  $: if (!isOpen) openIdentity = '';
  $: currentPayloadSignature = JSON.stringify({
    eventId: event?.id || '',
    tenantId: $tenantIdStore,
    selectedDateKeys,
    timeSlots,
    auditReason: auditReason.trim(),
  });
  $: {
    const signature = currentPayloadSignature;
    if (signature !== payloadSignature && submitState !== 'loading') {
      payloadSignature = signature;
      operationKey = createIdempotencyKey('event-duplicate');
      if (submitState === 'error') submitState = 'idle';
      saveError = '';
    } else if (signature !== payloadSignature) {
      payloadSignature = signature;
      operationKey = createIdempotencyKey('event-duplicate');
      operationGeneration += 1;
      submitState = 'error';
      saveError =
        'The organization or schedule changed while saving. Review the dates and try again.';
    }
  }

  onDestroy(() => {
    operationGeneration += 1;
  });

  function formatTime12hr(time24: string) {
    if (!time24) return '';
    const [h, m] = time24.split(':');
    let hours = parseInt(h);
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    return `${hours}:${m} ${ampm}`;
  }

  function closeModal() {
    if (submitState === 'loading') return;
    operationGeneration += 1;
    selectedDateKeys = [];
    saveError = '';
    auditReason = automaticAuditReason;
    submitState = 'idle';
    showTimes = false;
    dispatch('close');
  }

  function occurrenceInput(dateKey: string, startTime: string, endTime: string): CrmEventOccurrenceInput {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const startAt = new Date(`${dateKey}T${startTime}:00`);
    const endAt = new Date(`${dateKey}T${endTime}:00`);
    if (
      !timeZone
      || Number.isNaN(startAt.getTime())
      || Number.isNaN(endAt.getTime())
      || localDateKey(startAt) !== dateKey
      || localDateKey(endAt) !== dateKey
      || startAt.toTimeString().slice(0, 5) !== startTime
      || endAt.toTimeString().slice(0, 5) !== endTime
    ) {
      throw new Error('Your browser could not resolve the selected date, time, and time zone.');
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

  function localDateKey(date: Date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
  }

  async function handleDuplicate() {
    if (!event || submitState === 'loading') return;
    const tenantId = $tenantIdStore;
    if (!tenantId || tenantId !== tenantAtOpen) {
      saveError = 'Reopen the schedule to add dates.';
      return;
    }
    if (selectedDateKeys.length === 0) {
      saveError = 'Please select at least one date.';
      return;
    }
    const orderedTimes = [...timeSlots].sort((a, b) => a.startTime.localeCompare(b.startTime));
    if (orderedTimes.some(({startTime, endTime}, index) =>
      !/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)
      || endTime <= startTime || (index > 0 && startTime < orderedTimes[index - 1].endTime)
    )) {
      saveError = 'Enter valid times that do not overlap.';
      return;
    }
    if (selectedDateKeys.length * timeSlots.length > 200) {
      saveError = 'Add up to 200 sessions at a time.';
      return;
    }

    const eventId = event.id;
    const generation = ++operationGeneration;
    const submittedSignature = currentPayloadSignature;
    if (submittedSignature !== payloadSignature) {
      payloadSignature = submittedSignature;
      operationKey = createIdempotencyKey('event-duplicate');
    }
    const idempotencyKey = operationKey;
    submitState = 'loading';
    saveError = '';

    try {
      const originalDateKey = event.dateKey
        || (event.dateObj instanceof Date ? localDateKey(event.dateObj) : '');

      const occurrences: CrmEventOccurrenceInput[] = [];

      for (const dateKey of selectedDateKeys) {
        for (const slot of timeSlots) {
          // Skip if duplicating to the exact same date and time as the original event
          if (dateKey === originalDateKey && slot.startTime === originalStartTime) continue;

          occurrences.push(occurrenceInput(dateKey, slot.startTime, slot.endTime));
        }
      }

      if (occurrences.length === 0) {
        saveError = 'Choose a different date or start time.';
        submitState = 'idle';
        return;
      }
      await backendClient.duplicateEvent(
        tenantId,
        eventId,
        occurrences,
        auditReason.trim(),
        idempotencyKey,
      );
      if (
        generation !== operationGeneration
        || $tenantIdStore !== tenantId
        || String(event?.id || '') !== eventId
        || payloadSignature !== submittedSignature
      ) return;
      submitState = 'success';
      dispatch('duplicated');
      closeModal();

    } catch (err: unknown) {
      if (
        generation !== operationGeneration
        || $tenantIdStore !== tenantId
        || String(event?.id || '') !== eventId
        || payloadSignature !== submittedSignature
      ) return;
      const supportId = err instanceof BackendApiError ? err.requestId : null;
      console.error('Event duplication failed.', {
        requestId: supportId || 'unavailable',
      });
      saveError = 'The dates could not be added.';
      submitState = 'error';
    }
  }

</script>

{#if isOpen && event}
  <AdminFormDialog title="Add dates" titleId="schedule-add-dates-title" onClose={closeModal} busy={submitState === 'loading'} aboveWorkspace branded>
    <fieldset class="date-editor-fields" disabled={submitState === 'loading'}>
      <RecurrenceSelector bind:selectedDateKeys />
      {#if showTimes || timeSlots.some(slot => !slot.startTime || !slot.endTime)}
        <ScheduleTimeSlots bind:slots={timeSlots} />
      {:else}
        <button type="button" class="times-summary" aria-label="Edit times" on:click={() => showTimes = true}>
          <Icon name="activity" size={20} />
          <span><strong>Times</strong>{#each timeSlots as slot}<span>{formatTime12hr(slot.startTime)} - {formatTime12hr(slot.endTime)}</span>{/each}</span>
          <Icon name="pencil" size={16} />
        </button>
      {/if}
      {#if saveError}<p class="schedule-error" role="alert">{saveError}</p>{/if}
    </fieldset>
    <svelte:fragment slot="footer">
      <button type="button" class="crm-auth-button-secondary" disabled={submitState === 'loading'} on:click={closeModal}>Cancel</button>
      <StatusButton type="button" state={submitState} on:click={handleDuplicate}
        disabled={!selectedDateKeys.length || submitState === 'loading'} idleText="Add dates" loadingText="Saving..."
        successText="Added" errorText="Retry" class="crm-auth-button-primary" />
    </svelte:fragment>
  </AdminFormDialog>
{/if}

<style>
  .date-editor-fields { display:grid; gap:14px; margin:0; padding:0; border:0; min-width:0; }
  .times-summary { display:flex; align-items:center; gap:10px; min-height:48px; padding:8px 0; border-top:1px solid var(--crm-border,#dce3ed); color:var(--crm-brand-link); text-align:start; }
  .times-summary > span { flex:1; display:grid; font-size:13px; }
  .times-summary strong { font-size:14px; }
</style>
