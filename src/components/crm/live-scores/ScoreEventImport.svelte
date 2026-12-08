<script lang="ts">
  import { onMount } from 'svelte';
  import { BackendApiError } from '../../../lib/api/BackendApi';
  import { scoreEventsApi, type ScoreImportReview } from '../../../lib/api/ScoreEventsApi';
  import { parseScoreEventCsv, scoreEventCsvColumns } from '../../../lib/ui/scoreEventCsv';
  import { publicEnvironment, resolveBackendUrl } from '../../../lib/config/publicEnvironment';
  import { isNativeWorkspace } from '../../../lib/crm/nativeWorkspaceContext';
  import ScoreEventDialog from './ScoreEventDialog.svelte';

  export let tenantId: string;
  export let scope: string;
  export let onClose: () => void;
  export let onPublished: () => void;
  // The native WebView hands the API attachment to the external browser.
  const templateUrl = isNativeWorkspace
    ? new URL('/public/live-scores-template.csv', resolveBackendUrl(publicEnvironment)).href
    : '/live-scores-template.csv';

  let review: ScoreImportReview | null = null;
  let error = '';
  let working = false;
  let applying = false;
  let stale = false;
  let alive = false;
  $: storageKey = 'huddleway.score-event-import:' + scope;

  function remember(id: string | null) {
    try {
      if (id) sessionStorage.setItem(storageKey, id);
      else sessionStorage.removeItem(storageKey);
    } catch { /* The open review can still be used when browser storage is disabled. */ }
  }

  onMount(() => {
    alive = true;
    let id: string | null = null;
    try { id = sessionStorage.getItem(storageKey); } catch { /* Browser storage is optional. */ }
    if (id) void restore(id);
    return () => { alive = false; };
  });

  async function restore(id: string) {
    working = true;
    try {
      const saved = await scoreEventsApi.getImport(tenantId, id);
      if (!alive) return;
      review = saved;
      if (saved.progress?.done) {
        remember(null);
        onPublished();
      }
    } catch (cause) {
      if (!alive) return;
      if (cause instanceof BackendApiError && cause.status === 404) remember(null);
      else error = cause instanceof Error ? cause.message : 'The import review could not be restored.';
    } finally {
      if (alive) working = false;
    }
  }

  async function selectFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    error = '';
    stale = false;
    working = true;
    try {
      if (file.size > 750 * 1024) throw new Error('Split this CSV into smaller files and try again.');
      const rows = parseScoreEventCsv(await file.text());
      if (!alive) return;
      const next = await scoreEventsApi.preview(tenantId, rows);
      if (!alive) return;
      review = next;
      remember(next.id);
    } catch (cause) {
      if (!alive) return;
      review = null;
      error = cause instanceof Error ? cause.message : 'The CSV could not be read.';
    } finally {
      if (alive) working = false;
    }
  }

  async function publish() {
    const id = review?.id;
    if (!id || working || applying || stale) return;
    applying = true;
    error = '';
    try {
      while (alive && review?.id === id && !review.progress?.done) {
        const progress = await scoreEventsApi.apply(tenantId, id);
        if (!alive || review?.id !== id) return;
        review = { ...review, progress };
        if (progress.done) {
          remember(null);
          onPublished();
        }
      }
    } catch (cause) {
      if (!alive) return;
      if (cause instanceof BackendApiError && cause.code === 'stale_score_event') {
        stale = true;
        remember(null);
        onPublished();
        error = 'The event results or team directory changed. Upload the CSV again to review the remaining changes. Completed work is saved.';
      } else {
        error = cause instanceof Error ? cause.message : 'The import was interrupted. Try publishing again to resume.';
      }
    } finally {
      if (alive) applying = false;
    }
  }
</script>

<ScoreEventDialog title={review ? 'Review score import' : 'Import scores from CSV'} busy={applying} wide {onClose}>
  {#if !review?.progress?.done}
    <div class="score-event-csv-controls">
      <label>CSV file<input type="file" accept=".csv,text/csv" disabled={working || applying} on:change={(event) => void selectFile(event.currentTarget)} /></label>
    </div>
    {#if !review}<p>Use one row per team and challenge. Repeat the team on each challenge it enters. Leave Score blank to enter a team without setting a score. Leave Challenge Name blank to record a team score without a challenge. A blank Division Name goes to Unassigned.</p>{/if}
  {/if}

  {#if working}<p role="status">Loading CSV review…</p>{/if}
  {#if error}<p class="score-error" role="alert">{error}</p>{/if}
  {#if review?.errors.length}
    <div class="score-error" role="alert">
      <strong>Fix these rows and upload the file again</strong>
      <ul>{#each review.errors as issue}<li>{issue.line === null ? '' : 'Row ' + issue.line + ' · '}{issue.message}</li>{/each}</ul>
    </div>
  {/if}
  {#if review?.rows.length}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users can scroll the CSV preview.) -->
    <div class="score-event-table-scroll" role="region" aria-label="CSV rows and proposed changes" tabindex="0">
      <table class="score-event-table">
        <thead><tr>
          <th scope="col">Row</th>
          {#each scoreEventCsvColumns as {label} (label)}<th scope="col">{label}</th>{/each}
          <th scope="col">Changes</th>
        </tr></thead>
        <tbody>
          {#each review.rows as row (row.line)}
            <tr>
              <td>{row.line}</td>
              {#each scoreEventCsvColumns as {key} (key)}
                <td class:score-event-number={key === 'score'}>{key === 'challenge' ? row.challenge || 'No challenge' : row[key] ?? '—'}</td>
              {/each}
              <td><ul>{#each row.effects as effect}<li>{effect}</li>{/each}</ul></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
  {#if review?.progress}
    <p role="status" class="score-event-progress">
      {#if review.progress.done}Final scores published.
      {:else if applying || review.progress.completedEvents || review.progress.completedTeams}
        {review.progress.completedEvents} of {review.progress.totalEvents} events processed.
        {#if review.progress.totalTeams}{review.progress.completedTeams} of {review.progress.totalTeams} directory teams created.{/if}
      {:else}
        Scores become visible to families in Past results after you publish.
      {/if}
    </p>
  {/if}

  <footer>
    <a class="score-event-template" href={templateUrl} download={isNativeWorkspace ? undefined : 'live-scores-template.csv'}>Download CSV template</a>
    <button type="button" class="crm-ui-button-secondary" disabled={applying} on:click={onClose}>{review?.progress?.done ? 'Done' : 'Close'}</button>
    {#if review?.id && !review.progress?.done}
      <button type="button" class="crm-ui-button-primary" disabled={working || applying || stale} on:click={() => void publish()}>{applying ? 'Publishing…' : 'Publish final scores'}</button>
    {/if}
  </footer>
</ScoreEventDialog>
