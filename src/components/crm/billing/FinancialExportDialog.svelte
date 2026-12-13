<script lang="ts">
  import type { FinancialOperations, FinancialOperationView } from '../../../lib/api/BackendApi';
  import { tenantIdStore } from '../../../lib/authStore';
  import { isNativeWorkspace, shareNativeFinancialCsv } from '../../../lib/crm/nativeWorkspaceContext';
  import {
    buildFinancialExport,
    financialExportViews,
    financialTeam,
  } from '../../../lib/services/financialExports';

  export let operations: FinancialOperations;
  export let onClose: () => void;

  let dialog: HTMLDialogElement;
  let view: FinancialOperationView = 'transactions';
  let team = '';
  let status = '';
  let search = '';
  let order = 0;
  let page = 0;
  let feedback = '';
  let sharing = false;
  const pageSize = 25;

  $: teams = [...(operations.teams ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  $: teamNames = new Map(teams.map(({ id, name }) => [id, name]));
  $: scopedRows = (operations.views[view] ?? []).filter((row) => !team || row.teamIds?.includes(team));
  $: statuses = new Map(scopedRows.filter((row) => row.status).map((row) => [row.status, row.statusLabel]));
  $: rows = scopedRows.filter((row) => {
    const query = search.trim().toLowerCase();
    return (!status || status === row.status) &&
      [row.label, row.context, row.statusLabel, row.detail, row.dateLabel, financialTeam(row, teamNames)]
        .some((value) => String(value ?? '').toLowerCase().includes(query));
  }).sort((a, b) => order * financialTeam(a, teamNames).localeCompare(financialTeam(b, teamNames)));
  $: pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  $: if (page >= pageCount) page = pageCount - 1;
  $: if (status && !statuses.has(status)) status = '';
  $: if (team && !teamNames.has(team)) team = '';
  $: if (!operations.complete && dialog?.open) dialog.close();

  export function open(filters: {
    view?: FinancialOperationView; team?: string; status?: string; search?: string; order?: number;
  }) {
    if (!operations.complete || !dialog || dialog.open) return;
    view = filters.view ?? 'transactions';
    team = filters.team ?? '';
    status = filters.status ?? '';
    search = filters.search ?? '';
    order = filters.order ?? 0;
    resetFeedback();
    dialog.showModal();
  }

  function resetFeedback() {
    feedback = '';
    page = 0;
  }

  function filenameForReport() {
    return 'huddleway-' + view + '-' + new Date().toISOString().slice(0, 10) + '.csv';
  }

  function download() {
    if (!operations.complete || !rows.length) return;
    if (isNativeWorkspace) {
      void share();
      return;
    }
    const file = new File(['\uFEFF', buildFinancialExport(rows, teamNames)], filenameForReport(), { type: 'text/csv' });
    const url = URL.createObjectURL(file);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = file.name;
    dialog.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function share() {
    if (!operations.complete || !rows.length || sharing) return;
    const filename = filenameForReport();
    const csv = buildFinancialExport(rows, teamNames);
    feedback = '';
    sharing = true;
    try {
      const nativeShare = isNativeWorkspace && $tenantIdStore
        ? shareNativeFinancialCsv($tenantIdStore, filename, csv)
        : null;
      if (nativeShare) {
        if (!(await nativeShare)) feedback = 'Could not share this CSV. Try again or export it from the web portal.';
        return;
      }
      const file = new File(['\uFEFF', csv], filename, { type: 'text/csv' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        await navigator.clipboard.writeText(csv);
        feedback = 'CSV copied. Paste it to share.';
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        feedback = isNativeWorkspace
          ? 'Could not share this CSV. Try again or export it from the web portal.'
          : 'Sharing is unavailable. Download the CSV to share it.';
      }
    } finally {
      sharing = false;
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="financial-export-title" on:close={onClose}>
  <header class="export-header crm-auth-shell crm-workspace-backdrop">
    <h2 id="financial-export-title">Exports</h2>
    <button type="button" class="close-button" aria-label="Close exports" on:click={() => dialog.close()}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
  </header>
  <div class="export-content">
    <div class="export-filters">
      <label>Report<select class="crm-ui-input" bind:value={view} on:change={() => { status = ''; resetFeedback(); }}>
        {#each financialExportViews as report (report.id)}<option value={report.id}>{report.label}</option>{/each}
      </select></label>
      <label>Team<select class="crm-ui-input" bind:value={team} on:change={resetFeedback}>
        <option value="">All teams</option>
        {#each teams as option (option.id)}<option value={option.id}>{option.name}</option>{/each}
      </select></label>
      <label>Status<select class="crm-ui-input" bind:value={status} on:change={resetFeedback}>
        <option value="">All statuses</option>
        {#each Array.from(statuses) as [value, label] (value)}<option {value}>{label}</option>{/each}
      </select></label>
      <label>Search records<input class="crm-ui-input" type="search" bind:value={search} on:input={resetFeedback} /></label>
    </div>
    <section class="report-preview" aria-labelledby="financial-export-preview">
      <div class="preview-header">
        <h3 id="financial-export-preview">CSV preview</h3>
        <p role="status">{rows.length} {rows.length === 1 ? 'record' : 'records'}</p>
      </div>
      {#each rows.slice(page * pageSize, (page + 1) * pageSize) as row (row.key)}
        <details class="preview-record">
          <summary>
            <span class="record-name">
              <strong>{row.label}</strong>
              <small>{[row.statusLabel, row.dateLabel].filter(Boolean).join(' · ')}</small>
            </span>
            <strong class="record-amount">{row.amountCents !== null && Number.isSafeInteger(row.amountCents)
              ? (row.amountCents / 100).toFixed(2) : '—'}{row.currency ? ' ' + row.currency : ''}</strong>
            <svg class="record-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
          </summary>
          <dl class="record-details">
            <div><dt>Team</dt><dd>{financialTeam(row, teamNames)}</dd></div>
            {#if row.context}<div><dt>Context</dt><dd>{row.context}</dd></div>{/if}
            {#if row.detail}<div><dt>Details</dt><dd>{row.detail}</dd></div>{/if}
          </dl>
        </details>
      {:else}<p class="preview-empty">No matching records</p>{/each}
      {#if pageCount > 1}
        <div class="preview-pages" aria-label="CSV preview pages">
          <button type="button" class="crm-ui-button-secondary" disabled={page === 0} on:click={() => page--}>Previous</button>
          <span>Page {page + 1} of {pageCount}</span>
          <button type="button" class="crm-ui-button-secondary" disabled={page + 1 === pageCount} on:click={() => page++}>Next</button>
        </div>
      {/if}
    </section>
  </div>
  <footer class="export-footer">
    {#if feedback}<p role="status">{feedback}</p>{/if}
    <div class="export-actions">
      <button type="button" class="crm-auth-button-primary" disabled={!rows.length || sharing} on:click={download}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4" /></svg>
        Download CSV
      </button>
      <button type="button" class="crm-auth-button-secondary" disabled={!rows.length || sharing} on:click={share}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M5 12v8h14v-8" /></svg>
        Share CSV
      </button>
    </div>
  </footer>
</dialog>

<style>
  dialog { width: min(47rem, calc(100% - 2rem)); max-height: calc(100dvh - 2rem); margin: auto; padding: 0; overflow: hidden; border: 1px solid #dce2e9; border-radius: 1.25rem; background: #fff; color: #172b40; box-shadow: 0 20px 55px #0d17385e; }
  dialog[open] { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
  dialog::backdrop { background: #0d17386b; }
  .export-header { display: flex; justify-content: space-between; align-items: center; gap: .75rem; padding: .875rem clamp(1rem, 4vw, 1.5rem); color: #fff; }
  h2 { font-size: 1.5rem; font-weight: 750; letter-spacing: -.035em; }
  .close-button { display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid #ffffff66; border-radius: .65rem; background: #ffffff15; }
  .close-button:hover { background: #ffffff30; }
  :is(.close-button, summary):focus-visible { outline: 3px solid var(--crm-brand-focus); outline-offset: -3px; }
  .close-button:focus-visible { outline-color: #fff; }
  .export-content { min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
  .export-filters { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .75rem; border-bottom: 1px solid #dce2e9; padding: 1rem clamp(1rem, 4vw, 1.5rem); background: #f4f6fa; }
  label { display: grid; min-width: 0; gap: .25rem; font-size: .8125rem; font-weight: 650; }
  label :is(input, select) { width: 100%; min-width: 0; min-height: 44px; background: #fff; font-size: 1rem; }
  label select { padding-inline: .55rem .125rem; }
  .preview-header { display: flex; justify-content: space-between; align-items: baseline; gap: .75rem; padding: .875rem clamp(1rem, 4vw, 1.5rem); border-bottom: 1px solid #dce2e9; }
  h3 { font-size: 1rem; font-weight: 700; }
  .preview-header p, .preview-empty, .record-name small, dt, .export-footer p { color: #46566b; font-size: .8125rem; }
  .preview-empty { padding: 1.25rem clamp(1rem, 4vw, 1.5rem); }
  .preview-record { border-bottom: 1px solid #e5eaf1; }
  .preview-record:last-child { border-bottom: 0; }
  summary { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: .625rem; min-height: 59px; padding: .625rem clamp(1rem, 4vw, 1.5rem); cursor: pointer; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary:hover, .preview-record[open] { background: #f5f7fc; }
  .record-name { display: grid; gap: .125rem; overflow-wrap: anywhere; line-height: 1.3; }
  .record-amount { text-align: right; font-size: .875rem; font-variant-numeric: tabular-nums; }
  .record-arrow { color: var(--crm-brand-link); }
  .preview-record[open] .record-arrow { transform: rotate(180deg); }
  .record-details { display: grid; gap: .5rem; padding: 0 clamp(1rem, 4vw, 1.5rem) .875rem; }
  .record-details div { display: grid; grid-template-columns: 4.25rem minmax(0, 1fr); gap: .5rem; align-items: baseline; }
  dd { font-size: .875rem; overflow-wrap: anywhere; }
  .preview-pages { display: flex; justify-content: space-between; align-items: center; gap: .5rem; padding: .75rem clamp(1rem, 4vw, 1.5rem); font-size: .875rem; }
  .preview-pages button { width: auto; }
  .export-footer { display: grid; gap: .5rem; padding: .875rem clamp(1rem, 4vw, 1.5rem) max(.875rem, env(safe-area-inset-bottom)); border-top: 1px solid #dce2e9; background: #fff; }
  .export-actions { display: flex; justify-content: flex-end; gap: .625rem; }
  .export-actions button { min-height: 48px; width: auto; gap: .4rem; }
  .export-actions svg { flex: none; }
  @media (max-width: 620px) {
    .export-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 520px) {
    dialog { inset: auto 0 0; margin: 0; width: 100%; max-width: 100%; max-height: calc(100dvh - 1rem); border-radius: 1.125rem 1.125rem 0 0; }
    .export-actions button { flex: 1; gap: .3rem; padding-inline: .375rem; font-size: .8125rem; white-space: nowrap; }
    .export-actions svg { width: 16px; height: 16px; }
  }
</style>
