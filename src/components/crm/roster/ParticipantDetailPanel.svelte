<script lang="ts">
  import { onMount, onDestroy, tick } from 'svelte';
  import { cubicIn, cubicOut } from 'svelte/easing';
  import { fade, fly } from 'svelte/transition';
  import { activeTenantRole, tenantIdStore } from '../../../lib/authStore';
  import { programTermsStore } from '../../../lib/crm/programVocabulary';
  import { backendClient } from '../../../lib/api/backendClient';
  import { liftToCrmShell, modalFocus } from '../../../lib/ui/modalFocus';
  import RosterPlayerEditor from './RosterPlayerEditor.svelte';
  import RosterPlayerOverview from './RosterPlayerOverview.svelte';
  import RosterPlayerStats from './RosterPlayerStats.svelte';
  import Icon from '../ui/Icon.svelte';
  import { teamsStore, seasonsStore } from '../../../lib/services/DataStore';
  import type { RosterPlayerDetails } from '../../../lib/api/BackendApi';
  import { billingOperationsApi } from '../../../lib/api/BillingOperationsApi';
  import { BackendApiError, createIdempotencyKey, type ParticipantInstallmentAgreement, type ParticipantRelationships, type RosterPlayerRecord } from '../../../lib/api/BackendApi';

  export let player: RosterPlayerRecord;
  export let onClose: () => void = () => {};
  export let onChanged: () => void = () => {};
  export let teams: Array<{id: string; name?: string; title?: string; division?: string}> | undefined = undefined;
  export let seasons: Array<{id: string; name?: string; title?: string; status?: string}> | undefined = undefined;

  const tenantAtOpen = $tenantIdStore;
  let playerDetails: RosterPlayerDetails | null = null;
  let editorDetails: RosterPlayerDetails | null = null;
  let editButton: HTMLButtonElement;
  let profileLoading = true;
  let profileError = '';
  let alive = true;
  let profileRequest = 0;
  let detailRequest = 0;
  let dragStart: number | null = null;
  onDestroy(() => { alive = false; });

  function inScope(tenantId: string) {
    return alive && tenantId === tenantAtOpen && $tenantIdStore === tenantId;
  }

  function panelMotion(node: HTMLElement, { opening }: { opening: boolean }) {
    const small = window.matchMedia?.('(max-width: 767px)').matches;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return fly(node, {
      x: small ? 0 : '100%', y: small ? '100%' : 0,
      opacity: 1, duration: reduced ? 0 : opening ? 220 : 180,
      easing: opening ? cubicOut : cubicIn,
    });
  }

  function scrimMotion(node: HTMLElement) {
    return fade(node, { duration: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 180 });
  }

  async function loadProfile() {
    const tenantId = tenantAtOpen;
    if (!tenantId) return;
    const request = ++profileRequest;
    profileLoading = true;
    profileError = '';
    try {
      const result = await backendClient.rosterPlayerDetails(tenantId, player.id);
      if (!inScope(tenantId) || profileRequest !== request) return;
      if (result.tenantId !== tenantId || result.registrationId !== player.id) throw new Error('Roster scope mismatch');
      playerDetails = result;
      return result;
    } catch {
      if (inScope(tenantId) && profileRequest === request) profileError = 'Some player details could not be loaded.';
    } finally {
      if (inScope(tenantId) && profileRequest === request) profileLoading = false;
    }
  }

  async function openEditor() {
    if (profileLoading || !tenantAtOpen) return;
    const result = playerDetails ?? await loadProfile();
    if (result && inScope(tenantAtOpen)) editorDetails = result;
  }

  function closePanel() {
    onClose();
  }

  async function closeEditor() {
    editorDetails = null;
    await tick();
    editButton?.focus({ preventScroll: true });
  }

  let relationships: ParticipantRelationships | null = null;
  let agreements: ParticipantInstallmentAgreement[] | null = null;
  let loading = true;
  let errorMessage = '';
  let requestId = '';
  let stagedTeamId = '';
  let publishing = false;
  let technicalOpen = false;
  let technicalLoading = false;
  let technicalEntries: Array<{ label: string; value: string }> = [];
  let activeSection: 'stats' | 'assignment' | 'billing' | null = null;
  let statsOpened = false;
  let editingAgreement: ParticipantInstallmentAgreement | null = null;
  let revisionAction: 'replace_future' | 'resume' | 'pause' | 'waive_remaining' | 'cancel_remaining' = 'replace_future';
  let revisionReason = '';
  let notifyCustomer = true;
  let revisionRows: Array<{ amount: string; dueDate: string }> = [];
  let revisionSaving = false;

  $: isOwner = $activeTenantRole === 'owner' || $activeTenantRole === 'platform_admin';
  $: directoryTeams = teams ?? $teamsStore;
  $: directorySeasons = seasons ?? $seasonsStore;
  $: displayName = playerDetails?.profile.name || player.name;
  $: metadata = [playerDetails?.profile.ageGroup || player.profile?.ageGroup, (playerDetails?.profile.grade || player.profile?.grade) && `Grade ${playerDetails?.profile.grade || player.profile?.grade}`].filter(Boolean).join(' · ');
  $: selectedTeamName = stagedTeamId === 'unassigned'
    ? 'Unassigned'
    : relationships?.options.find((option) => option.teamId === stagedTeamId)?.name || '';
  $: hasDraft = Boolean(stagedTeamId);

  function toggleSection(section: NonNullable<typeof activeSection>) {
    activeSection = activeSection === section ? null : section;
    if (activeSection === 'stats') statsOpened = true;
  }

  onMount(() => { void loadProfile(); void loadDetails(); });

  async function loadDetails() {
    if (!tenantAtOpen || !player.participantId) {
      loading = false;
      return;
    }
    const generation = ++detailRequest;
    loading = true;
    errorMessage = '';
    requestId = '';
    const tenantId = tenantAtOpen;
    const [relationshipResult, agreementResult] = await Promise.allSettled([
        billingOperationsApi.participantRelationships(tenantId, player.participantId, player.id),
        billingOperationsApi.participantInstallmentAgreements(tenantId, player.participantId),
    ]);
    if (!inScope(tenantId) || generation !== detailRequest) return;
    if (relationshipResult.status === 'fulfilled') relationships = relationshipResult.value;
    if (agreementResult.status === 'fulfilled') agreements = agreementResult.value;
    const error = relationshipResult.status === 'rejected' ? relationshipResult.reason
      : agreementResult.status === 'rejected' ? agreementResult.reason : null;
    if (error) {
      errorMessage = 'Participant details could not be loaded.';
      requestId = error instanceof BackendApiError ? error.requestId || '' : '';
    }
    loading = false;
  }

  async function publishAssignment() {
    if (!$tenantIdStore || !hasDraft || !relationships?.canAssign) return;
    publishing = true;
    errorMessage = '';
    requestId = '';
    const tenantId = $tenantIdStore;
    const destinationTeamId = stagedTeamId === 'unassigned' ? null : stagedTeamId;
    const key = createIdempotencyKey('participant-team-assignment');
    try {
      const preview = await backendClient.previewRosterTransfer(tenantId, [player.id], destinationTeamId);
      if (!inScope(tenantId)) return;
      await backendClient.commitRosterTransfer(tenantId, preview, key);
      if (!inScope(tenantId)) return;
      stagedTeamId = '';
      await Promise.all([loadDetails(), loadProfile()]);
      if (inScope(tenantId)) onChanged();
    } catch (error) {
      errorMessage = 'The reviewed team change could not be published. Nothing was changed locally.';
      requestId = error instanceof BackendApiError ? error.requestId || '' : '';
    } finally {
      publishing = false;
    }
  }

  async function openTechnicalDetails() {
    if (!tenantAtOpen || !inScope(tenantAtOpen) || !player.participantId || !isOwner || technicalLoading) return;
    technicalOpen = true;
    technicalLoading = true;
    try {
      const result = await billingOperationsApi.participantTechnicalDetails(tenantAtOpen, player.participantId, player.id);
      if (inScope(tenantAtOpen)) technicalEntries = result.entries;
    } catch (error) {
      errorMessage = 'Technical details could not be loaded.';
      requestId = error instanceof BackendApiError ? error.requestId || '' : '';
    } finally {
      technicalLoading = false;
    }
  }

  function money(cents: number, currency: unknown) {
    const code = String(currency || 'USD').toUpperCase();
    try {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(cents / 100);
    } catch {
      return '—';
    }
  }

  function startRevision(agreement: ParticipantInstallmentAgreement) {
    editingAgreement = agreement;
    revisionAction = agreement.status === 'paused' ? 'resume' : 'replace_future';
    revisionReason = '';
    notifyCustomer = true;
    revisionRows = agreement.installments
      .filter((item) => ['pending', 'failed', 'paused'].includes(item.status))
      .map((item) => ({ amount: (item.amountCents / 100).toFixed(2), dueDate: item.dueDate }));
  }

  async function saveRevision() {
    if (!tenantAtOpen || !inScope(tenantAtOpen) || !player.participantId || !editingAgreement || !revisionReason.trim()) return;
    const futureInstallments = ['pause', 'waive_remaining', 'cancel_remaining'].includes(revisionAction)
      ? []
      : revisionRows.map((row) => ({ amountCents: Math.round(Number(row.amount) * 100), dueDate: row.dueDate }));
    if (futureInstallments.some((item) => !Number.isSafeInteger(item.amountCents) || item.amountCents < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(item.dueDate))) {
      errorMessage = 'Every future payment needs a valid amount and date.';
      return;
    }
    revisionSaving = true;
    errorMessage = '';
    try {
      await billingOperationsApi.proposeParticipantInstallmentRevision({
        tenantId: tenantAtOpen,
        participantId: player.participantId,
        agreementId: editingAgreement.id,
        data: {
          expectedRevision: editingAgreement.revision,
          action: revisionAction,
          futureInstallments,
          reason: revisionReason.trim(),
          notifyCustomer,
        },
        idempotencyKey: createIdempotencyKey('participant-installment-revision'),
      });
      editingAgreement = null;
      await loadDetails();
    } catch (error) {
      errorMessage = 'The payment change was saved only if the server confirmed it. Review the current plan before retrying.';
      requestId = error instanceof BackendApiError ? error.requestId || '' : '';
    } finally {
      revisionSaving = false;
    }
  }
</script>

<div class="player-overlay" role="presentation" use:liftToCrmShell hidden={$tenantIdStore !== tenantAtOpen}>
  <div class="player-scrim crm-modal-scrim" role="presentation" on:click={closePanel} transition:scrimMotion|global></div>
  <div class="player-panel crm-modal-surface" role="dialog" aria-modal="true"
    aria-labelledby="participant-title" tabindex="-1" inert={Boolean(editorDetails)} use:modalFocus={{onEscape: closePanel, initialFocusSelector: '.player-close'}}
    in:panelMotion|global={{opening: true}} out:panelMotion|global={{opening: false}}>
    <header class="player-header">
      <div class="player-handle" aria-hidden="true"
        on:pointerdown={(event) => { dragStart = event.clientY; event.currentTarget.setPointerCapture?.(event.pointerId); }}
        on:pointercancel={() => dragStart = null}
        on:pointerup={(event) => { if (dragStart !== null && event.clientY - dragStart > 54) closePanel(); dragStart = null; }}></div>
      <div class="player-heading">
        <span class="player-avatar" aria-hidden="true">{displayName.split(/\s+/).slice(0, 2).map(part => part[0]).join('')}</span>
        <div class="player-identity"><h2 id="participant-title">{displayName}</h2>{#if metadata}<p>{metadata}</p>{/if}</div>
        <button type="button" class="player-edit" bind:this={editButton} disabled={profileLoading} on:click={openEditor}><Icon name="pencil" size={16} /> Edit</button>
        <button type="button" class="player-close" aria-label="Close player details" on:click={closePanel}><Icon name="close" size={20} /></button>
      </div>
    </header>
    <div class="player-content">
      <RosterPlayerOverview {player} details={playerDetails} {relationships} teams={directoryTeams} seasons={directorySeasons} loading={profileLoading || loading} groupLabel={$programTermsStore.groups} />
      {#if profileError}
        <p role="alert" class="player-notice">{profileError} <button type="button" class="crm-ui-link" on:click={loadProfile}>Retry</button></p>
      {/if}
      {#if !player.participantId}
        <div class="player-notice" role="alert"><strong>Identity repair needed.</strong> This older registration needs a stable participant identity for team changes and payment plans.</div>
      {:else if loading}
        <p class="player-notice" role="status">Loading team and payment plan details…</p>
      {/if}
      {#if errorMessage}<div class="player-notice" role="alert">{errorMessage}</div>{/if}
      <div class="player-sections">
        <div class="section-controls" role="group" aria-label="Player details sections">
          {#each [
            {id: 'stats', label: 'Stats', icon: 'liveScores'},
            ...(relationships ? [{id: 'assignment', label: 'Team assignment', name: 'Change team assignment', icon: 'teams'}] as const : []),
            {id: 'billing', label: 'Billing', name: 'Registration & billing', icon: 'financials'},
          ] as const as section (section.id)}
            <button type="button" aria-label={'name' in section ? section.name : section.label}
              aria-expanded={activeSection === section.id} aria-controls={`roster-section-${section.id}`}
              on:click={() => toggleSection(section.id)}>
              <Icon name={section.icon} size={16} /><span>{section.label}</span>
            </button>
          {/each}
        </div>
        <div class="section-content" id="roster-section-stats" hidden={activeSection !== 'stats'}>
          {#if statsOpened}<RosterPlayerStats registrationId={player.id} participantId={player.participantId} />{/if}
        </div>
        {#if relationships}
          <div class="section-content" id="roster-section-assignment" hidden={activeSection !== 'assignment'}>
              <label><span class="text-sm font-medium text-gray-800">Stage a team change</span><select class="crm-ui-input mt-1 bg-white" bind:value={stagedTeamId} disabled={!relationships.canAssign || publishing}><option value="">No staged change</option><option value="unassigned">Unassigned</option>{#each relationships.options as option}<option value={option.teamId}>{option.name}{option.division ? ` — ${option.division}` : ''}</option>{/each}</select></label>
              {#if relationships.assignmentBlockedReason}<p class="mt-2 text-sm text-amber-800">{relationships.assignmentBlockedReason}</p>{/if}
              {#if hasDraft}<p class="mt-2 text-sm text-[var(--crm-brand-link)]">Staged: {selectedTeamName}. Nothing changes until Publish.</p>{/if}
              <div class="mt-3 flex gap-2"><button type="button" class="crm-ui-button-secondary bg-white" disabled={!hasDraft || publishing} on:click={() => stagedTeamId = ''}>Revert</button><button type="button" class="crm-ui-button-primary" disabled={!hasDraft || publishing || !relationships.canAssign} on:click={publishAssignment}>{publishing ? 'Publishing…' : 'Publish'}</button></div>
          </div>
        {/if}
        <div class="section-content" id="roster-section-billing" hidden={activeSection !== 'billing'}>
          <p class="mb-3">{player.status} registration</p>
          {#if playerDetails}
            <dl class="player-totals" aria-label={`Registration totals for ${displayName}`}>
              {#each [{label: 'Total', cents: playerDetails.billing.totalCents}, {label: 'Paid', cents: playerDetails.billing.paidCents}, {label: 'Remaining', cents: playerDetails.billing.remainingCents}] as total}
                <div><dt>{total.label}</dt><dd>{total.cents == null ? '—' : money(total.cents, playerDetails.billing.currency)}</dd></div>
              {/each}
            </dl>
          {/if}
          {#if agreements === null}<p class="mt-2 text-sm text-gray-600">{loading ? 'Loading payment plans…' : 'Payment plan details unavailable.'}</p>{:else if agreements.length === 0}<p class="mt-2 text-sm text-gray-600">No split-payment plan is connected to this participant.</p>{:else}<div class="mt-3 space-y-3">{#each agreements as agreement}<article class="rounded-lg bg-gray-50 p-3"><p class="text-sm font-semibold text-gray-950">{String(agreement.offering?.label || agreement.offering?.type || 'Payment plan')}</p><p class="text-xs text-gray-600">{agreement.status.replaceAll('_', ' ')} · revision {agreement.revision}</p><ul class="mt-2 space-y-1">{#each agreement.installments as installment}<li class="flex justify-between gap-3 text-sm"><span>{installment.dueDateLabel || installment.dueDate} · {installment.status.replaceAll('_', ' ')}</span><strong>{money(installment.amountCents, agreement.terms?.currency)}</strong></li>{/each}</ul><button type="button" class="mt-3 text-sm font-semibold text-[var(--crm-brand-link)] hover:text-[var(--crm-brand-primary-hover)]" disabled={Boolean(agreement.pendingRevision)} on:click={() => startRevision(agreement)}>{agreement.pendingRevision ? 'Payment change pending' : 'Manage future payments'}</button></article>{/each}</div>{/if}
          {#if editingAgreement}
            <div class="mt-4 rounded-lg border border-[var(--crm-brand-border)] bg-[var(--crm-brand-surface)] p-4 text-[var(--crm-on-brand-surface)]">
              <h4 class="font-semibold">Change future payments</h4>
              <label class="mt-3 block"><span class="text-sm font-medium">Action</span><select class="crm-ui-input mt-1 bg-white" bind:value={revisionAction}><option value={editingAgreement.status === 'paused' ? 'resume' : 'replace_future'}>{editingAgreement.status === 'paused' ? 'Resume with these dates' : 'Edit amounts or dates'}</option>{#if editingAgreement.status !== 'paused'}<option value="pause">Pause future billing</option>{/if}<option value="waive_remaining">Waive remaining balance</option><option value="cancel_remaining">Cancel remaining payments</option></select></label>
              {#if ['replace_future', 'resume'].includes(revisionAction)}<div class="mt-3 space-y-2">{#each revisionRows as row, index}<div class="grid grid-cols-2 gap-2"><label><span class="text-xs font-medium">Payment {index + 1}</span><input class="crm-ui-input mt-1 bg-white" inputmode="decimal" bind:value={row.amount} /></label><label><span class="text-xs font-medium">Due date</span><input class="crm-ui-input mt-1 bg-white" type="date" bind:value={row.dueDate} /></label></div>{/each}</div>{/if}
              <label class="mt-3 block"><span class="text-sm font-medium">Reason</span><textarea class="crm-ui-input mt-1 bg-white" rows="2" maxlength="1000" bind:value={revisionReason}></textarea></label>
              <label class="mt-3 flex gap-2 text-sm"><input type="checkbox" bind:checked={notifyCustomer} /> Notify the customer</label>
              <p class="mt-2 text-xs">Paid or processing payments never change. An increase or earlier collection requires the customer’s approval before becoming effective.</p>
              <div class="mt-3 flex gap-2"><button type="button" class="crm-ui-button-secondary bg-white" disabled={revisionSaving} on:click={() => editingAgreement = null}>Cancel</button><button type="button" class="crm-ui-button-primary" disabled={revisionSaving || !revisionReason.trim()} on:click={saveRevision}>{revisionSaving ? 'Saving…' : 'Save change'}</button></div>
            </div>
          {/if}
        </div>
      </div>

        {#if isOwner && player.participantId}
          <section class="player-technical">
            <button type="button" on:click={openTechnicalDetails}><Icon name="info" size={16} />{technicalOpen ? 'Refresh technical details' : 'Open technical details'}</button>
            {#if technicalOpen}
              {#if technicalLoading}<p role="status">Loading…</p>{:else}
                <dl class="space-y-2 text-xs">{#each technicalEntries as entry}<div><dt class="font-semibold">{entry.label}</dt><dd class="break-all">{entry.value}</dd></div>{/each}</dl>
              {/if}
            {/if}
          </section>
        {/if}
    </div>
  </div>
</div>

{#if editorDetails && $tenantIdStore === tenantAtOpen}
  <RosterPlayerEditor details={editorDetails} teams={directoryTeams} seasons={directorySeasons}
    onClose={closeEditor} onSaved={() => { void closeEditor(); onChanged(); void loadDetails(); void loadProfile(); }} />
{/if}

<style>
  .player-overlay { position: fixed; inset: 0; z-index: var(--crm-roster-details-layer, 100); display: flex; justify-content: flex-end; }
  .player-overlay[hidden] { display: none; }
  .player-scrim { position: absolute; inset: 0; touch-action: none; }
  .player-panel {
    --roster-line: var(--crm-border, color-mix(in srgb, var(--crm-brand-primary, #003366) 14%, white));
    --roster-tint: color-mix(in srgb, var(--crm-brand-primary, #003366) 4%, var(--crm-surface, #fff));
    --roster-gutter: 20px;
    position: relative; width: min(100%, 32rem); display: flex; flex-direction: column; overflow: hidden;
    border-inline-start: 1px solid var(--crm-brand-border, #486080); border-radius: 20px 0 0 20px;
    background: var(--roster-tint); color: var(--crm-text, #172033); box-shadow: 0 18px 44px rgb(8 25 46 / .28);
  }
  .player-header {
    flex: 0 0 auto; color: var(--crm-on-sidebar, #fff); border-bottom: 1px solid var(--crm-brand-border, #486080);
    background:
      linear-gradient(#fff1 1px, transparent 1px) 0 0 / 24px 24px,
      linear-gradient(90deg, #fff1 1px, transparent 1px) 0 0 / 24px 24px,
      var(--crm-brand-sidebar, #082554);
  }
  .player-heading { display: flex; gap: 10px; align-items: center; padding: 14px var(--roster-gutter); }
  .player-handle { display: none; }
  .player-avatar { display: grid; place-items: center; width: 48px; flex: 0 0 48px; height: 48px; border-radius: 12px; color: var(--crm-on-secondary, #172033); background: var(--crm-brand-secondary, #c6a95b); font-weight: 700; }
  .player-identity { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .player-identity h2 { margin: 0; font-size: clamp(20px, 4vw, 26px); line-height: 1.2; font-weight: 700; }
  .player-identity p { margin: 4px 0 0; font-size: 13px; }
  .player-edit, .player-close { flex: none; min-width: 44px; min-height: 44px; color: inherit; border: 1px solid transparent; border-radius: 10px; background: transparent; }
  .player-edit { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding-inline: 10px; border-color: color-mix(in srgb, currentColor 45%, transparent); font-size: 14px; font-weight: 600; }
  .player-edit:disabled { opacity: .65; }
  .player-close { display: grid; place-items: center; }
  .player-edit:hover:not(:disabled), .player-close:hover { background: var(--crm-brand-sidebar-hover, #263f6b); }
  .player-heading button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  .player-content { display: grid; align-content: start; gap: 10px; min-height: 0; padding: 14px var(--roster-gutter) max(12px, env(safe-area-inset-bottom)); overflow: auto; overscroll-behavior: contain; }
  .player-sections { border: 1px solid var(--roster-line); border-radius: 12px; background: var(--crm-surface, #fff); }
  .section-controls { display: flex; gap: 4px; padding: 4px; }
  .section-controls button { flex: 1 1 auto; min-width: 0; min-height: 44px; padding: 4px 6px; display: flex; align-items: center; justify-content: center; gap: 5px; border: 1px solid transparent; border-radius: 8px; color: var(--crm-brand-link, #003366); font-size: 13px; font-weight: 600; text-align: center; line-height: 1.2; }
  .section-controls button :global(svg) { flex: none; }
  .section-controls button:hover, .section-controls button[aria-expanded='true'] { background: var(--roster-tint); }
  .section-controls button[aria-expanded='true'] { border-color: var(--crm-brand-border, #486080); }
  .section-content:not([hidden]) { border-top: 1px solid var(--roster-line); padding: 12px; }
  .player-notice { margin: 0; border: 1px solid var(--roster-line); border-radius: 10px; padding: 10px 13px; }
  .player-totals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0 0 12px; }
  .player-totals dt { font-size: 12px; color: var(--crm-muted, #596170); }
  .player-totals dd { margin: 2px 0 0; overflow-wrap: anywhere; font-size: 16px; font-variant-numeric: tabular-nums; font-weight: 700; }
  .player-technical button { display: inline-flex; gap: 8px; align-items: center; min-height: 44px; padding-inline: 4px; color: var(--crm-brand-link, #003366); font-size: 13px; font-weight: 600; }
  @media (max-width: 767px) {
    .player-overlay { align-items: flex-end; justify-content: center; }
    .player-panel { --roster-gutter: 16px; width: 100%; max-height: 92vh; max-height: min(92dvh, calc(100dvh - env(safe-area-inset-top))); border: 1px solid var(--crm-brand-border, #486080); border-bottom: 0; border-radius: 22px 22px 0 0; }
    .player-heading { padding-block: 2px 8px; gap: 8px; }
    .player-handle { display: grid; height: 16px; place-items: center; touch-action: none; }
    .player-handle::before { content: ''; width: 32px; height: 4px; border-radius: 4px; background: currentColor; opacity: .55; }
  }
  @media (max-width: 380px) {
    .player-avatar { width: 36px; flex-basis: 36px; height: 36px; }
    .player-edit :global(svg) { display: none; }
  }
</style>
