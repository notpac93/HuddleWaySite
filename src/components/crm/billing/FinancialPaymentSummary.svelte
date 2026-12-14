<script lang="ts">
  import type { FinancialSummary } from '../../../lib/api/BackendApi';
  import Icon from '../ui/Icon.svelte';
  import {
    financialSummaryMetrics, financialSummaryValue,
    type FinancialSummaryMetric, type FinancialSummaryTopic,
  } from './financialSummaryTopics';

  export let summary: FinancialSummary | undefined;
  export let money: (cents: number, currency: string) => string;
  export let openTopic: (topic: FinancialSummaryTopic) => void;

  const metrics = Object.keys(financialSummaryMetrics) as FinancialSummaryMetric[];
</script>

<section aria-labelledby="payment-summary-heading">
  <header class="summary-header">
    <h3 id="payment-summary-heading">Payment summary</h3>
    <span>Month to date</span>
  </header>
  <div class="summary-tiles">
    {#each metrics as metric (metric)}
      {@const item = financialSummaryMetrics[metric]}
      <button type="button" class="summary-tile" on:click={() => openTopic(metric)}>
        <span class="tile-heading">
          <span class="tile-icon"><Icon name={item.icon} /></span>
          <span class="tile-arrow"><Icon name="chevronRight" size={16} /></span>
        </span>
        <span class="tile-label">{item.label}</span>
        <strong>{financialSummaryValue(metric, summary, money)}</strong>
      </button>
    {/each}
  </div>
  <section class="registration-events" aria-labelledby="summary-events-heading">
    <h3 id="summary-events-heading">Top registration events</h3>
    {#if summary?.topEvents.length}
      <ol>
        {#each summary.topEvents as event}
          <li>
            <button type="button" on:click={() => openTopic({ key: event.key, name: event.name })}>
              <span>{event.name}</span>
              <strong>{event.count}</strong>
              <Icon name="chevronRight" size={16} />
            </button>
          </li>
        {/each}
      </ol>
    {:else}
      <p>No registration totals available.</p>
    {/if}
  </section>
</section>

<style>
  .summary-header { display:flex; align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:4px 12px; margin-bottom:10px; color:white; }
  .summary-header h3, .registration-events h3 { font-size:16px; font-weight:650; }
  .summary-header span { font-size:13px; color:#e2e8f0; }
  .summary-tiles { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
  .summary-tile { display:grid; align-content:start; min-width:0; padding:clamp(12px,3vw,18px); border:1px solid #e5e7eb; border-radius:20px; background:rgb(255 255 255 / 97%); color:#172536; text-align:start; }
  .tile-heading { display:flex; align-items:start; justify-content:space-between; gap:4px; margin-bottom:14px; }
  .tile-icon { display:grid; place-items:center; width:42px; height:42px; border-radius:12px; background:var(--crm-brand-surface); color:var(--crm-brand-link); }
  .tile-arrow { color:var(--crm-brand-link); }
  .tile-label { color:#4b5563; font-size:14px; font-weight:500; overflow-wrap:anywhere; }
  .summary-tile strong { font-size:clamp(17px,4vw,21.6px); line-height:1.25; font-weight:650; margin-top:5px; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
  .summary-tile:hover { background:#fff; border-color:var(--crm-brand-border,#8fa3bd); }
  .registration-events { margin-top:12px; border:1px solid #e5e7eb; border-radius:16px; background:#fff; color:#172536; }
  .registration-events h3,.registration-events p { padding:12px 16px; }
  .registration-events p { border-top:1px solid #e5e7eb; color:#4b5563; font-size:14px; }
  .registration-events li { border-top:1px solid #e5e7eb; }
  .registration-events button { display:grid; grid-template-columns:minmax(0,1fr) auto auto; align-items:center; gap:10px; width:100%; min-height:44px; padding:8px 16px; color:var(--crm-brand-link,#003366); text-align:start; overflow-wrap:anywhere; }
  .registration-events button:hover { background:var(--crm-brand-surface); }
  .registration-events button:focus-visible { outline-offset:-4px; }
  @media(prefers-reduced-motion:no-preference) {
    .summary-tile { transition:transform 120ms ease; }
    .summary-tile:active { transform:scale(.98); }
  }
</style>
