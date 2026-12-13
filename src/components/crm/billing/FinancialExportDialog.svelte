<script lang="ts">
  import { tick } from 'svelte';
  import type { FinancialOperations, FinancialOperationView } from '../../../lib/api/BackendApi';
  import {
    buildFinancialExport,
    financialExportCells,
    financialExportColumns,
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
  let preview = false;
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
    preview = false;
    resetFeedback();
    dialog.showModal();
  }

  function resetFeedback() {
    feedback = '';
    page = 0;
  }

  async function viewReport() {
    preview = !preview;
    if (!preview) return;
    await tick();
    dialog.querySelector<HTMLElement>('.export-preview')?.focus();
  }

  function fileForReport() {
    const date = new Date().toISOString().slice(0, 10);
    return new File(['\uFEFF', buildFinancialExport(rows, teamNames)], 'huddleway-' + view + '-' + date + '.csv', {
      type: 'text/csv',
    });
  }

  function download() {
    if (!operations.complete || !rows.length) return;
    const file = fileForReport();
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
    const file = fileForReport();
    feedback = '';
    sharing = true;
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        await navigator.clipboard.writeText(buildFinancialExport(rows, teamNames));
        feedback = 'CSV copied. Paste it to share.';
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        feedback = 'Sharing is unavailable. Download the CSV to share it.';
      }
    } finally {
      sharing = false;
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="financial-export-title" on:close={onClose}>
  <header class="export-header">
    <h2 id="financial-export-title" class="crm-ui-modal-title">Exports</h2>
    <button type="button" class="crm-ui-button-secondary" on:click={() => dialog.close()}>Close</button>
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
    <p class="text-sm text-gray-600" role="status">{rows.length} {rows.length === 1 ? 'record' : 'records'}</p>
    <div class="export-actions">
      <button type="button" class="crm-ui-button-primary" disabled={!rows.length} on:click={viewReport}
        aria-expanded={preview} aria-controls="financial-export-preview">View CSV</button>
      <button type="button" class="crm-ui-button-secondary" disabled={!rows.length} on:click={download}>Download CSV</button>
      <button type="button" class="crm-ui-button-secondary" disabled={!rows.length || sharing} on:click={share}>Share CSV</button>
    </div>
    {#if feedback}<p class="text-sm" role="status">{feedback}</p>{/if}
    {#if preview}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (The table can scroll horizontally.) -->
      <div id="financial-export-preview" aria-label="CSV preview" class="export-preview" role="region" tabindex="0">
        <table>
          <thead><tr>{#each financialExportColumns as column}<th scope="col">{column}</th>{/each}</tr></thead>
          <tbody>
            {#each rows.slice(page * pageSize, (page + 1) * pageSize) as row (row.key)}
              <tr>{#each financialExportCells(row, teamNames) as cell}<td>{typeof cell === 'number' ? cell.toFixed(2) : cell ?? ''}</td>{/each}</tr>
            {:else}<tr><td colspan={financialExportColumns.length}>No matching records</td></tr>{/each}
          </tbody>
        </table>
      </div>
      {#if pageCount > 1}
        <div class="export-actions" aria-label="CSV preview pages">
          <button type="button" class="crm-ui-button-secondary" disabled={page === 0} on:click={() => page--}>Previous</button>
          <span>Page {page + 1} of {pageCount}</span>
          <button type="button" class="crm-ui-button-secondary" disabled={page + 1 === pageCount} on:click={() => page++}>Next</button>
        </div>
      {/if}
    {/if}
  </div>
</dialog>

<style>
  dialog { width: min(48rem, calc(100% - 1.25rem)); max-height: calc(100dvh - 1.25rem); margin: auto; border: 1px solid #dce2e9; border-radius: 1rem; background: white; color: #172b40; box-shadow: 0 20px 55px #0d17385e; }
  dialog::backdrop { background: #0d17386b; }
  .export-header { display: flex; justify-content: space-between; align-items: center; gap: .75rem; padding: 1rem; border-bottom: 1px solid #dce2e9; }
  .export-content { display: grid; gap: .875rem; min-width: 0; padding: 1rem; }
  .export-filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
  label { display: grid; gap: .25rem; font-size: .875rem; font-weight: 600; }
  label :is(input, select) { width: 100%; min-width: 0; min-height: 44px; font-size: 1rem; }
  .export-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
  .export-actions button { min-height: 44px; }
  .export-preview { overflow: auto; max-height: min(45dvh, 24rem); border: 1px solid #dce2e9; border-radius: .6rem; }
  table { width: 100%; border-collapse: collapse; font-size: .875rem; }
  :is(th, td) { border-bottom: 1px solid #dce2e9; padding: .625rem .75rem; text-align: left; }
  th { position: sticky; top: 0; background: #f4f6f8; }
  td { overflow-wrap: anywhere; min-width: 5rem; }
</style>
