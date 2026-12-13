<script lang="ts">
  import { seasonsStore } from '../../../lib/services/DataStore';
  import Icon from '../ui/Icon.svelte';
  import ScheduleDatePicker from './ScheduleDatePicker.svelte';
  import type { ScheduleDateRule } from '../../../lib/crm/scheduleDraft';
  import './schedule-creation.css';

  export let selectedDateKeys: string[] = [];
  export let initialView: 'calendar' | 'rules' = 'rules';
  export let rule: ScheduleDateRule = { view: initialView, pattern: 'weekly', days: [], endDate: '', seasonId: '' };

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dateFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  let ruleError = '';

  function formatDateKey(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function readableDate(key: string) {
    return dateFormatter.format(new Date(`${key}T12:00:00`));
  }
  function parseLocalCalendarDate(value: unknown): Date | null {
    const firestoreDate = (value as { toDate?: () => unknown })?.toDate?.();
    if (firestoreDate instanceof Date) {
      return Number.isNaN(firestoreDate.getTime())
        ? null
        : new Date(firestoreDate);
    }
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : new Date(value);
    }
    if (typeof value === 'string') {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
      if (match) {
        const year = Number(match[1]);
        const monthIndex = Number(match[2]) - 1;
        const day = Number(match[3]);
        const localDate = new Date(year, monthIndex, day);
        return localDate.getFullYear() === year
          && localDate.getMonth() === monthIndex
          && localDate.getDate() === day
          ? localDate
          : null;
      }
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
    return null;
  }

  function calendarDayDifference(start: Date, end: Date) {
    const startOrdinal = Date.UTC(
      start.getFullYear(),
      start.getMonth(),
      start.getDate(),
    );
    const endOrdinal = Date.UTC(
      end.getFullYear(),
      end.getMonth(),
      end.getDate(),
    );
    return Math.floor((endOrdinal - startOrdinal) / 86_400_000);
  }

  function generateRecurrentDates() {
    ruleError = '';
    const season = $seasonsStore.find(item => String(item.id) === rule.seasonId);
    const start = rule.pattern === 'season' ? parseLocalCalendarDate(season?.startDate) : new Date();
    const end = parseLocalCalendarDate(rule.pattern === 'season' ? season?.endDate : rule.endDate);

    if (!start || !end) {
      ruleError = rule.pattern === 'season' ? 'Choose a season with dates.' : 'Choose an end date.';
      return;
    }
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    if (!rule.days.length || start > end) {
      ruleError = !rule.days.length ? 'Choose at least one day of the week.' : 'End date must be on or after the start date.';
      return;
    }

    const selected = new Set(selectedDateKeys);
    const weekStart = new Date(start);
    weekStart.setDate(start.getDate() - start.getDay());
    for (const date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
      const week = Math.floor(calendarDayDifference(weekStart, date) / 7);
      if (rule.days.includes(date.getDay()) && (rule.pattern !== 'bi-weekly' || week % 2 === 0)) {
        selected.add(formatDateKey(date));
        if (selected.size > 200) {
          ruleError = 'Choose up to 200 dates.';
          return;
        }
      }
    }
    selectedDateKeys = [...selected].sort();
  }
</script>

<div class="date-tools">
  <div class="date-modes" role="group" aria-label="Date selection">
    <button type="button" aria-pressed={rule.view === 'calendar'} on:click={() => rule.view = 'calendar'}><Icon name="calendar" size={16} /> Select specific days</button>
    <button type="button" aria-pressed={rule.view === 'rules'} on:click={() => rule.view = 'rules'}><Icon name="activity" size={16} /> Repeat rule</button>
  </div>

  {#if rule.view === 'calendar'}
    <ScheduleDatePicker bind:selectedDateKeys />
  {:else}
    <div class="schedule-field-pair">
      <label class="schedule-field">Pattern<select bind:value={rule.pattern}><option value="weekly">Weekly</option><option value="bi-weekly">Every two weeks</option><option value="season">Linked to season</option></select></label>
      {#if rule.pattern === 'season'}
        <label class="schedule-field">Season<select bind:value={rule.seasonId}><option value="">Choose season</option>{#each $seasonsStore as season}<option value={String(season.id)}>{season.name || season.title || 'Unnamed season'}</option>{/each}</select></label>
      {:else}
        <label class="schedule-field">End date<input type="date" bind:value={rule.endDate} /></label>
      {/if}
    </div>
    <fieldset class="schedule-weekdays">
      <legend>Days of the week</legend>
      <div>{#each dayNames as day, index}
        <button type="button" aria-label={day} aria-pressed={rule.days.includes(index)} on:click={() => rule.days = rule.days.includes(index) ? rule.days.filter(item => item !== index) : [...rule.days, index]}>{day.slice(0, 3)}</button>
      {/each}</div>
    </fieldset>
    {#if ruleError}<p class="schedule-error" role="alert">{ruleError}</p>{/if}
    <div class="date-rule-action"><button type="button" class="crm-auth-button-primary" on:click={generateRecurrentDates}>Apply rule</button></div>
  {/if}

  <div class="selected-dates">
    <div class="selected-heading">
      <strong aria-live="polite">Selected dates ({selectedDateKeys.length})</strong>
      {#if selectedDateKeys.length}<button type="button" class="schedule-text-button" on:click={() => { selectedDateKeys = []; ruleError = ''; }}>Clear selected</button>{/if}
    </div>
    {#if selectedDateKeys.length}
      <div class="date-pills">
        {#each selectedDateKeys as date (date)}
          <button type="button" aria-label={`Remove ${readableDate(date)}`} on:click={() => selectedDateKeys = selectedDateKeys.filter(item => item !== date)}>{readableDate(date)}<Icon name="close" size={16} /></button>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .date-tools { display:grid; gap:14px; min-width:0; }
  .date-modes { display:grid; grid-template-columns:1fr 1fr; gap:4px; padding:4px; border:1px solid var(--crm-border,#dce3ed); border-radius:10px; background:var(--crm-modal-surface,#f5f7fa); }
  .date-modes button { display:flex; align-items:center; justify-content:center; gap:6px; min-height:44px; min-width:0; padding:4px 6px; font-size:13px; font-weight:600; line-height:1.25; color:var(--crm-brand-link); border-radius:7px; }
  .date-modes button :global(svg) { flex:none; }
  .date-modes button[aria-pressed=true] { background:var(--crm-brand-control,#003366); color:var(--crm-on-primary,#fff); }
  .date-rule-action { display:flex; justify-content:flex-end; }
  .date-rule-action button { width:auto; min-height:44px; }
  .selected-dates { padding-block-start:8px; border-top:1px solid var(--crm-border,#dce3ed); }
  .selected-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:32px; font-size:14px; }
  .date-pills { display:flex; flex-wrap:wrap; gap:6px; }
  .date-pills button { display:inline-flex; align-items:center; gap:6px; min-height:40px; padding:4px 9px; border:1px solid var(--crm-border,#dce3ed); border-radius:8px; color:var(--crm-brand-link); font-size:13px; }
  .date-pills button:hover { background:var(--crm-brand-surface,#eef4fa); }
</style>
