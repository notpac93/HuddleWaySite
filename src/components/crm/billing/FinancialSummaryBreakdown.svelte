<script lang="ts">
  import type { FinancialOperationRow, FinancialSummary } from '../../../lib/api/BackendApi';
  import Icon from '../ui/Icon.svelte';
  import { financialSummaryTopicLabel, financialSummaryValue, type FinancialSummaryTopic } from './financialSummaryTopics';

  export let topic: FinancialSummaryTopic;
  export let summary: FinancialSummary | undefined;
  export let transactions: FinancialOperationRow[];
  export let teamLabel: string;
  export let money: (cents: number | null, currency: string | null) => string;
  export let heading: HTMLHeadingElement;
  export let back: () => void;
  export let openRecord: (row: FinancialOperationRow) => void;

  const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  $: event = findEvent(summary, topic);
  $: paymentKeys = topic === 'payments' ? summary?.paymentKeys : summary?.successfulPaymentKeys;
  $: rows = selectRows(transactions, paymentKeys);
  $: value = typeof topic === 'string' ? financialSummaryValue(topic, summary, money) : event?.count ?? 'Unavailable';

  function findEvent(snapshot: FinancialSummary | undefined, selected: FinancialSummaryTopic) {
    if (typeof selected === 'string') return undefined;
    return snapshot?.topEvents.find((event) => selected.key ? event.key === selected.key : event.name === selected.name);
  }

  function selectRows(records: FinancialOperationRow[], keys: string[] | undefined) {
    if (!keys) return [];
    const included = new Set(keys);
    return records.filter((row) => included.has(row.key));
  }
</script>

<button type="button" class="back" on:click={back}><Icon name="chevronLeft" size={16} /> Back to Overview</button>
<article aria-labelledby="financial-breakdown-heading">
  <header>
    <h2 id="financial-breakdown-heading" tabindex="-1" bind:this={heading}>{financialSummaryTopicLabel(topic)}</h2>
    <p>{teamLabel} · Month to date</p>
    <strong class="value">{value}</strong>
  </header>
  {#if !summary}
    <p class="empty">This breakdown is unavailable.</p>
  {:else if typeof topic !== 'string'}
    {#if event?.byDate?.length}
      <dl aria-label="Registrations by date">
        {#each event.byDate as day (day.date)}
          <div class="line"><dt>{dateFormat.format(new Date(`${day.date}T00:00:00Z`))}</dt><dd>{day.count}</dd></div>
        {/each}
      </dl>
    {:else}<p class="empty">Registration dates are unavailable.</p>{/if}
  {:else if topic === 'customers'}
    {#if summary.customersByPaymentCount?.length}
      <dl aria-label="Customers by number of payments">
        {#each summary.customersByPaymentCount as group (group.payments)}
          <div class="line">
            <dt>{group.payments} {group.payments === 1 ? 'payment' : 'payments'}</dt>
            <dd>{group.customers} {group.customers === 1 ? 'customer' : 'customers'}</dd>
          </div>
        {/each}
      </dl>
    {:else}<p class="empty">{summary.customers === 0 ? 'No customers this month.' : 'Customer breakdown unavailable.'}</p>{/if}
  {:else if rows.length}
    <ul aria-label={topic === 'gross' ? 'Payments included in gross income' : financialSummaryTopicLabel(topic)}>
      {#each rows as row (row.key)}
        <li>
          <button class="line payment" type="button" on:click={() => openRecord(row)}>
            <span><strong>{row.label}</strong><small>{[row.context, row.dateLabel].filter(Boolean).join(' · ')}</small></span>
            <span class="payment-value"><strong>{money(row.amountCents, row.currency)}</strong><small>{row.statusLabel}</small></span>
            <Icon name="chevronRight" size={16} />
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">{value === 0 || value === 'No payments' ? 'No payments this month.' : 'Payment breakdown unavailable.'}</p>
  {/if}
</article>

<style>
  .back { display:flex; align-items:center; gap:5px; min-height:44px; margin-bottom:10px; color:#fff; font-size:14px; font-weight:650; }
  article { border:1px solid #e5e7eb; border-radius:16px; background:#fff; color:#172536; max-width:48rem; overflow-wrap:anywhere; }
  header { padding:16px; }
  h2 { font-size:clamp(20px,4vw,26px); line-height:1.25; font-weight:750; }
  h2:focus { outline:none; }
  header p, small, .empty { color:#4b5563; font-size:14px; }
  .value { display:block; margin-top:8px; font-size:21px; font-variant-numeric:tabular-nums; }
  .line { display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%; min-height:44px; padding:10px 16px; border-top:1px solid #e5e7eb; font-size:14px; }
  dd { font-weight:650; font-variant-numeric:tabular-nums; }
  .payment { display:grid; grid-template-columns:minmax(0,1fr) minmax(64px,auto) auto; text-align:start; }
  .payment:hover { background:var(--crm-brand-surface); }
  .payment:focus-visible { outline-offset:-4px; }
  .payment-value { text-align:end; font-variant-numeric:tabular-nums; }
  small { display:block; font-size:12px; }
  .empty { padding:12px 16px; border-top:1px solid #e5e7eb; }
</style>
