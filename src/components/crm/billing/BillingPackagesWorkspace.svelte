<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { registerLiveRefresh } from '../../../lib/crm/liveRefresh';
  import { tenantIdStore } from '../../../lib/authStore';
  import { billingOperationsApi } from '../../../lib/api/BillingOperationsApi';
  import {
    BackendApiError,
    createIdempotencyKey,
    type BillingPackageRecord,
  } from '../../../lib/api/BackendApi';
  import { seasonsStore, teamsStore } from '../../../lib/services/DataStore';
  import AdminFormDialog from '../ui/AdminFormDialog.svelte';
  import Icon from '../ui/Icon.svelte';

  const scopeOptions = [
    { value: 'season', label: 'Season' },
    { value: 'team', label: 'Team' },
    { value: 'combined', label: 'Season + team' },
  ] as const;
  const paymentOptions = [
    { value: 'pay_in_full', label: 'Pay in full only' },
    { value: 'installments', label: 'Allow split payments' },
  ] as const;

  let loadGeneration = 0;
  onDestroy(() => { loadGeneration += 1; });
  let packages: BillingPackageRecord[] = [];
  let loading = true;
  let loadError = '';
  let editorOpen = false;
  let editing: BillingPackageRecord | null = null;
  let saving = false;
  let saveError = '';

  let name = '';
  let packageKind: 'season' | 'team' | 'combined' = 'season';
  let seasonId = '';
  let teamId = '';
  let seasonAmount = '';
  let teamAmount = '';
  let paymentMode: 'pay_in_full' | 'installments' = 'pay_in_full';
  let installmentCount = 3;
  let cadence: 'weekly' | 'monthly' = 'monthly';
  let feeHandling: 'organization_pays' | 'registrant_pays' = 'organization_pays';
  let cashAccepted = false;
  let discountsEnabled = false;
  let cancellationPolicy = '';
  let refundPolicy = '';
  let active = true;

  $: seasonCents = ['season', 'combined'].includes(packageKind)
    ? parseCents(seasonAmount)
    : 0;
  $: teamCents = ['team', 'combined'].includes(packageKind)
    ? parseCents(teamAmount)
    : 0;
  $: totalCents = (seasonCents ?? 0) + (teamCents ?? 0);
  $: installmentAmounts = allocate(totalCents, paymentMode === 'installments' ? installmentCount : 1);

  onMount(() => tenantIdStore.subscribe(() => {
    packages = [];
    editorOpen = false;
    void loadPackages();
  }));

  function parseCents(value: string) {
    const match = value.trim().replace(/,/g, '').match(/^(?:0|[1-9]\d{0,7})(?:\.(\d{1,2}))?$/);
    if (!match) return null;
    const [whole, fraction = ''] = value.trim().replace(/,/g, '').split('.');
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    return Number.isSafeInteger(cents) ? cents : null;
  }

  function money(cents: number) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
  }

  function allocate(total: number, count: number) {
    if (total < 1 || count < 1 || total < count) return [];
    const base = Math.floor(total / count);
    return Array.from({ length: count }, (_, index) =>
      index === count - 1 ? total - base * (count - 1) : base,
    );
  }

  function installmentTiming(index: number, count: number) {
    if (index === 0) return 'due at enrollment';
    const unit = cadence === 'weekly' ? 'week' : 'month';
    const offset = index;
    return `due ${offset} ${unit}${offset === 1 ? '' : 's'} after enrollment${index === count - 1 ? ' (final payment)' : ''}`;
  }

  function policyText(record: BillingPackageRecord, key: 'cancellation' | 'refund') {
    const value = record.paymentPolicies?.[key];
    return value && typeof value === 'object'
      ? String((value as Record<string, unknown>).text || '')
      : '';
  }

  async function loadPackages(silent = false) {
    const tenantId = $tenantIdStore;
    const generation = ++loadGeneration;
    if (!tenantId) { loading = false; return; }
    if (!silent) loading = true;
    loadError = '';
    try {
      const result = await billingOperationsApi.billingPackages(tenantId);
      if ($tenantIdStore !== tenantId || generation !== loadGeneration) return;
      packages = result;
    } catch {
      if ($tenantIdStore !== tenantId || generation !== loadGeneration) return;
      loadError = 'Payment setup could not be loaded.';
    } finally {
      if ($tenantIdStore === tenantId && generation === loadGeneration) loading = false;
    }
  }

  function openEditor(record: BillingPackageRecord | null = null) {
    editing = record;
    name = record?.name || '';
    seasonId = record?.seasonId || '';
    teamId = record?.eligibleTeamIds?.[0] || '';
    const seasonLine = record?.lineItems.find((item) => item.kind === 'season');
    const teamLine = record?.lineItems.find((item) => item.kind === 'team');
    packageKind = seasonLine && teamLine
      ? 'combined'
      : teamLine || (!record && $seasonsStore.length === 0 && $teamsStore.length > 0)
        ? 'team'
        : 'season';
    seasonAmount = seasonLine ? (seasonLine.amountCents / 100).toFixed(2) : '';
    teamAmount = teamLine ? (teamLine.amountCents / 100).toFixed(2) : '';
    const terms = record?.paymentTerms || {};
    paymentMode = terms.mode === 'installments' ? 'installments' : 'pay_in_full';
    installmentCount = Number(terms.installmentCount || 3);
    cadence = terms.cadence === 'weekly' ? 'weekly' : 'monthly';
    feeHandling = terms.feeHandling === 'registrant_pays' ? 'registrant_pays' : 'organization_pays';
    cashAccepted = terms.cashAccepted === true;
    discountsEnabled = terms.discountsEnabled === true;
    cancellationPolicy = record ? policyText(record, 'cancellation') : '';
    refundPolicy = record ? policyText(record, 'refund') : '';
    active = record?.active !== false;
    saveError = '';
    editorOpen = true;
  }

  function closeEditor() {
    if (!saving) editorOpen = false;
  }

  function sourceName(kind: 'season' | 'team', id: string) {
    const source = kind === 'season'
      ? $seasonsStore.find((item) => String(item.id) === id)
      : $teamsStore.find((item) => String(item.id) === id);
    return String(source?.name || source?.title || (kind === 'season' ? 'Season fee' : 'Team fee'));
  }

  async function savePackage() {
    const tenantId = $tenantIdStore;
    if (!tenantId || saving) return;
    if (name.trim().length < 3 || totalCents < 1) {
      saveError = 'Add a clear name and a valid amount.';
      return;
    }
    if (['season', 'combined'].includes(packageKind) && (!seasonId || !seasonCents)) {
      saveError = 'Choose a season and enter its amount.';
      return;
    }
    if (['team', 'combined'].includes(packageKind) && (!teamId || !teamCents)) {
      saveError = 'Choose a team and enter its amount.';
      return;
    }
    if (!cancellationPolicy.trim() || !refundPolicy.trim()) {
      saveError = 'Add the cancellation and refund information families should see.';
      return;
    }
    if (paymentMode === 'installments' && installmentAmounts.length !== installmentCount) {
      saveError = 'Choose a valid number of payments for this total.';
      return;
    }
    saving = true;
    saveError = '';
    const lineItems = [
      ...(['season', 'combined'].includes(packageKind)
        ? [{ code: 'season_fee', label: sourceName('season', seasonId), kind: 'season', amountCents: seasonCents }]
        : []),
      ...(['team', 'combined'].includes(packageKind)
        ? [{ code: 'team_fee', label: sourceName('team', teamId), kind: 'team', amountCents: teamCents }]
        : []),
    ];
    try {
      await billingOperationsApi.saveBillingPackage(
        tenantId,
        {
          name: name.trim(),
          seasonId: seasonId || null,
          eligibleTeamIds: teamId ? [teamId] : [],
          currency: 'USD',
          lineItems,
          paymentTerms: {
            mode: paymentMode,
            adminChoiceConfirmed: true,
            installmentCount: paymentMode === 'installments' ? installmentCount : 1,
            cadence: paymentMode === 'installments' ? cadence : null,
            currency: 'usd',
            feeHandling,
            cashAccepted,
            discountsEnabled,
          },
          paymentPolicies: {
            cancellation: cancellationPolicy.trim(),
            refund: refundPolicy.trim(),
          },
          active,
          ...(editing ? { expectedVersion: editing.version } : {}),
        },
        createIdempotencyKey(editing ? 'billing-package-update' : 'billing-package-create'),
        editing?.id,
      );
      editorOpen = false;
      await loadPackages();
    } catch (error) {
      saveError = error instanceof BackendApiError
        ? error.message
        : 'Payment setup could not be saved.';
    } finally {
      saving = false;
    }
  }

  onMount(() => registerLiveRefresh(() => !loading && !editorOpen && !saving ? loadPackages(true) : undefined));
</script>

<section class="payment-package-panel" aria-labelledby="payment-setup-title">
  <header class="payment-package-toolbar">
    <h2 id="payment-setup-title">Payment setup</h2>
    <button type="button" class="crm-auth-button-primary package-add"
      disabled={$seasonsStore.length === 0 && $teamsStore.length === 0}
      on:click={() => openEditor()}>
      <Icon name="plus" size={16} /> Add payment setup
    </button>
  </header>
  {#if loading}
    <p class="payment-package-status" role="status">Loading payment setup…</p>
  {:else if loadError}
    <div class="payment-package-status crm-ui-danger" role="alert">
      {loadError}
      <button type="button" class="crm-ui-button-secondary" on:click={() => loadPackages()}>Retry</button>
    </div>
  {:else if packages.length === 0}
    <p class="payment-package-status">{$seasonsStore.length || $teamsStore.length
      ? 'No season or team payment setup has been added.'
      : 'Create a season or team first.'}</p>
  {:else}
    <div>
      {#each packages as record (record.id)}
        <article class="payment-package-toolbar">
          <div>
            <h3 class="font-semibold">{record.name}</h3>
            <p class="mt-1 text-sm text-gray-600">
              {money(record.totalCents)} · {record.paymentTerms?.mode === 'installments' ? `${record.paymentTerms.installmentCount} payments` : 'Pay in full only'} · {record.active ? 'Active' : 'Inactive'}
            </p>
          </div>
          <button type="button" class="crm-ui-button-secondary" on:click={() => openEditor(record)}>Edit</button>
        </article>
      {/each}
    </div>
  {/if}
</section>

{#snippet selectArrow()}
  <Icon name="chevronDown" size={16} />
{/snippet}

{#if editorOpen}
  <AdminFormDialog title={editing ? 'Edit payment setup' : 'Add payment setup'}
    titleId="package-editor-title" onClose={closeEditor} busy={saving} branded aboveWorkspace wide>
    <form id="payment-package-form" class="admin-form-fields package-fields" aria-busy={saving} on:submit|preventDefault={savePackage}>
      <label class="admin-form-field">
        <span>Name</span>
        <input bind:value={name} maxlength="120" placeholder="Fall season and team fee" />
      </label>

      <fieldset>
        <legend class="crm-ui-label">Cost applies to</legend>
        <div class="payment-options scope-options">
          {#each scopeOptions as option (option.value)}
            <label class="payment-choice">
              <input type="radio" bind:group={packageKind} value={option.value} />
              <span>{option.label}</span>
            </label>
          {/each}
        </div>
      </fieldset>

      {#if ['season', 'combined'].includes(packageKind)}
        <div class="admin-form-pair payment-amount-pair">
          <label class="admin-form-field">
            <span>Season</span>
            <span class="payment-select">
              <select bind:value={seasonId}>
                <option value="">Choose season</option>
                {#each $seasonsStore as season}<option value={season.id}>{season.name || season.title || 'Unnamed season'}</option>{/each}
              </select>
              {@render selectArrow()}
            </span>
          </label>
          <label class="admin-form-field">
            <span>Season amount</span>
            <input inputmode="decimal" bind:value={seasonAmount} placeholder="1,000.00" />
          </label>
        </div>
      {/if}
      {#if ['team', 'combined'].includes(packageKind)}
        <div class="admin-form-pair payment-amount-pair">
          <label class="admin-form-field">
            <span>Team</span>
            <span class="payment-select">
              <select bind:value={teamId}>
                <option value="">Choose team</option>
                {#each $teamsStore as team}<option value={team.id}>{team.name || team.title || 'Unnamed team'}</option>{/each}
              </select>
              {@render selectArrow()}
            </span>
          </label>
          <label class="admin-form-field">
            <span>Team amount</span>
            <input inputmode="decimal" bind:value={teamAmount} placeholder="250.00" />
          </label>
        </div>
      {/if}

      <fieldset>
        <legend class="crm-ui-label">How families may pay</legend>
        <div class="payment-options">
          {#each paymentOptions as option (option.value)}
            <label class="payment-choice">
              <input type="radio" bind:group={paymentMode} value={option.value} />
              <span>{option.label}</span>
            </label>
          {/each}
        </div>
      </fieldset>

      {#if paymentMode === 'installments'}
        <div class="admin-form-pair">
          <label class="admin-form-field">
            <span>Number of payments</span>
            <span class="payment-select">
              <select bind:value={installmentCount}>
                {#each Array.from({length: 11}, (_, i) => i + 2) as count}<option value={count}>{count}</option>{/each}
              </select>
              {@render selectArrow()}
            </span>
          </label>
          <label class="admin-form-field">
            <span>Frequency</span>
            <span class="payment-select">
              <select bind:value={cadence}><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select>
              {@render selectArrow()}
            </span>
          </label>
        </div>
      {/if}

      {#if installmentAmounts.length > 0}
        <div class="payment-preview">
          <h3>Family payment preview <span>{money(totalCents)} total</span></h3>
          <ol>
            {#each installmentAmounts as amount, index}
              <li>Payment {index + 1}: {money(amount)} · {paymentMode === 'pay_in_full' ? 'due at enrollment' : installmentTiming(index, installmentAmounts.length)}</li>
            {/each}
          </ol>
        </div>
      {/if}

      <div class="admin-form-pair payment-policy-pair">
        <label class="admin-form-field">
          <span>Cancellation information</span>
          <textarea rows="2" bind:value={cancellationPolicy} maxlength="4000"></textarea>
        </label>
        <label class="admin-form-field">
          <span>Refund information</span>
          <textarea rows="2" bind:value={refundPolicy} maxlength="4000"></textarea>
        </label>
      </div>

      <details class="payment-more">
        <summary>More payment options <Icon name="chevronDown" size={16} /></summary>
        <div class="admin-form-fields payment-more-fields">
          <label class="admin-form-field">
            <span>Processing fees</span>
            <span class="payment-select">
              <select bind:value={feeHandling}>
                <option value="organization_pays">Organization pays</option>
                <option value="registrant_pays">Registrant pays</option>
              </select>
              {@render selectArrow()}
            </span>
          </label>
          <label><input type="checkbox" bind:checked={cashAccepted} /> Accept cash payments</label>
          <label><input type="checkbox" bind:checked={discountsEnabled} /> Allow discounts</label>
          <label><input type="checkbox" bind:checked={active} /> Available for new offers</label>
        </div>
      </details>
    </form>
    <svelte:fragment slot="footer">
      <div class="payment-form-footer">
        {#if saveError}<p class="crm-ui-danger" role="alert">{saveError}</p>{/if}
        <div class="payment-form-actions">
          <button type="button" class="crm-auth-button-secondary" disabled={saving} on:click={closeEditor}>Cancel</button>
          <button type="submit" class="crm-auth-button-primary" form="payment-package-form" disabled={saving}>{saving ? 'Saving…' : 'Save payment setup'}</button>
        </div>
      </div>
    </svelte:fragment>
  </AdminFormDialog>
{/if}

<style>
  .payment-package-panel {
    border: 1px solid var(--crm-border, #e2e8f0);
    border-radius: 16px;
    background: var(--crm-surface, #fff);
    color: var(--crm-text, #172536);
    box-shadow: 0 4px 12px #071a3726;
    overflow-wrap: anywhere;
  }
  .payment-package-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px 16px;
  }
  .payment-package-toolbar h2 { font-size: 18px; font-weight: 700; }
  article.payment-package-toolbar, .payment-package-status {
    border-top: 1px solid var(--crm-border, #e2e8f0);
  }
  .payment-package-status { padding: 12px 16px; color: #4b5563; font-size: 14px; }
  .payment-package-status[role="alert"] { color: var(--portal-color-danger-text, #991b1b); }
  .package-add { width: auto; gap: 6px; }
  .package-fields { gap: 14px; }
  .payment-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-top: 6px; }
  .scope-options { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .payment-choice {
    display: grid;
    place-items: center;
    position: relative;
    min-height: 44px;
    padding: 6px;
    border: 1px solid color-mix(in srgb, var(--crm-brand-primary) 22%, white);
    border-radius: var(--crm-button-radius, 10px);
    font-size: 14px;
    font-weight: 600;
    text-align: center;
    cursor: pointer;
  }
  .payment-choice:has(:checked) { border-color: var(--crm-brand-link); background: var(--crm-brand-surface); color: var(--crm-on-brand-surface); }
  .payment-choice:has(:focus-visible) { outline: 2px solid var(--crm-brand-focus); outline-offset: 2px; }
  .payment-choice input { position: absolute; width: 1px; height: 1px; opacity: 0; }
  .payment-amount-pair { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 10px; }
  .payment-select { display: grid; align-items: center; min-width: 0; }
  .payment-select select { grid-area: 1 / 1; appearance: none; padding-inline-end: 32px; }
  .payment-select :global(svg) { grid-area: 1 / 1; justify-self: end; margin-inline-end: 12px; color: var(--crm-brand-link); pointer-events: none; }
  textarea { resize: vertical; }
  .payment-preview {
    border-radius: var(--crm-button-radius, 10px);
    padding: 10px 12px;
    background: var(--crm-brand-surface);
    color: var(--crm-on-brand-surface);
    font-size: 14px;
  }
  .payment-preview h3 { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; font-weight: 700; }
  .payment-preview ol { margin-top: 5px; }
  .payment-preview li { padding-block: 3px; }
  .payment-more { border-top: 1px solid var(--crm-border, #e2e8f0); }
  .payment-more summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 44px;
    color: var(--crm-brand-link);
    font-size: 14px;
    font-weight: 650;
    cursor: pointer;
  }
  .payment-more summary::-webkit-details-marker { display: none; }
  .payment-more[open] summary :global(svg) { transform: rotate(180deg); }
  .payment-more-fields { gap: 10px; font-size: 14px; }
  .payment-form-footer { display: grid; gap: 8px; width: 100%; }
  .payment-form-actions { display: flex; justify-content: flex-end; gap: 10px; }
  .payment-form-actions button { width: auto; }
  @media (max-width: 600px) { .payment-form-actions button { flex: 1; } }
  @media (max-width: 420px) { .payment-policy-pair { grid-template-columns: minmax(0, 1fr); } }
</style>
