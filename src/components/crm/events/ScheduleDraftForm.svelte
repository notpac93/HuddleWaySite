<script lang="ts">
  import { createEventDispatcher, onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { tenantIdStore, userStore } from '../../../lib/authStore';
  import {
    clearScheduleDraft, readScheduleCover, readScheduleDraft, scheduleDraftKey,
    writeScheduleCover, writeScheduleDraft, type ScheduleDraft,
  } from '../../../lib/crm/scheduleDraft';
  import CreateEventForm from './CreateEventForm.svelte';

  export let teamId: string | null = null;

  const dispatch = createEventDispatcher();
  const key = scheduleDraftKey(get(userStore)?.uid, get(tenantIdStore));
  const initialDraft = readScheduleDraft(key);
  let savedDraft = initialDraft;
  let cover: File | null = null;
  let ready = !initialDraft?.hasCover;
  $: if (key !== scheduleDraftKey($userStore?.uid, $tenantIdStore)) dispatch('cancel');

  onMount(() => {
    if (initialDraft?.hasCover) {
      void readScheduleCover(key, initialDraft.id).then(file => {
        cover = file;
        ready = true;
      });
    }
  });

  function keepDraft(draft: ScheduleDraft, file: File | null) {
    if (!key || key !== scheduleDraftKey($userStore?.uid, $tenantIdStore)) return;
    writeScheduleDraft(key, draft);
    if (file !== cover) {
      cover = file;
      void writeScheduleCover(key, draft.id, file);
    }
    savedDraft = draft;
  }

  function finish() {
    if (key && savedDraft) clearScheduleDraft(key, savedDraft);
    dispatch('success');
  }
</script>

{#if ready}
  <CreateEventForm
    {teamId}
    {initialDraft}
    initialCover={cover}
    onDraftChange={keepDraft}
    on:cancel
    on:success={finish}
  />
{:else}
  <p class="crm-ui-empty" role="status">Opening schedule draft…</p>
{/if}
