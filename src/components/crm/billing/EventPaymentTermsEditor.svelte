<script lang="ts">
  import SelectChevron from '../ui/SelectChevron.svelte';

  export let price = '';
  export let currency: string | null = null;
  export let choice: 'pay_in_full' | 'installments' = 'pay_in_full';
  export let installmentCount = 3;
  export let cadence: 'weekly' | 'monthly' = 'monthly';
  export let compact = false;

  let previousCadence = cadence;
  $: maxPayments = cadence === 'weekly' ? 3 : 12;
  $: if (cadence !== previousCadence) { previousCadence = cadence; installmentCount = Math.min(installmentCount, maxPayments); }

  $: priceCents = /^\d+(\.\d{1,2})?$/.test(price.trim())
    ? Math.round(Number(price) * 100)
    : 0;
  $: splitAmounts = choice === 'installments' && installmentCount > 1 && priceCents >= installmentCount
    ? Array.from({ length: installmentCount }, (_, index) => {
      const base = Math.floor(priceCents / installmentCount);
      return index === installmentCount - 1 ? priceCents - base * (installmentCount - 1) : base;
    })
    : [];

  function money(cents: number) {
    if (!currency) return 'Currency unavailable';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency! }).format(cents / 100);
  }

  function installmentTiming(index: number) {
    if (index === 0) return 'due at enrollment';
    const unit = cadence === 'weekly' ? 'week' : 'month';
    return `due ${index} ${unit}${index === 1 ? '' : 's'} after enrollment${index === splitAmounts.length - 1 ? ' (final payment)' : ''}`;
  }
</script>

<section class="payment-editor" class:compact>
  {#if !compact}
    <h4 class="font-semibold text-gray-950">Registration cost</h4>
    <p class="mt-1 text-xs text-gray-600">Leave the price at 0 for a free event.</p>
  {/if}
  {#if !currency}<p class="mt-2 text-sm text-amber-800" role="status">Currency unavailable or conflicting. Existing payment settings are preserved; payment edits are unavailable.</p>{/if}
  <fieldset disabled={!currency}>
  <div class="payment-intro">
    <slot name="leading" />
    <label class="price-field"><span class="crm-ui-label">Price{currency ? ` (${currency})` : ''}</span><input class="crm-ui-input" inputmode="decimal" bind:value={price} aria-label={compact ? 'Registration price' : 'Event registration price'} /></label>
  </div>
  {#if priceCents > 0}
    <fieldset class="mt-4"><legend class="crm-ui-label">How can families pay?</legend><div class="mt-2 grid gap-2 sm:grid-cols-2"><label class="rounded-lg border p-3"><input type="radio" bind:group={choice} value="pay_in_full" /> <span class="ml-2 font-medium">Pay in full only</span></label><label class="rounded-lg border p-3"><input type="radio" bind:group={choice} value="installments" /> <span class="ml-2 font-medium">Allow split payments</span></label></div></fieldset>
    {#if choice === 'installments'}
      <div class="mt-3 grid grid-cols-2 gap-3"><label><span class="crm-ui-label">Payments</span><SelectChevron><select class="crm-ui-input mt-1" bind:value={installmentCount}>{#if installmentCount > maxPayments}<option value={installmentCount} disabled>{installmentCount} (existing plan)</option>{/if}{#each Array.from({ length: maxPayments - 1 }, (_, i) => i + 2) as count}<option value={count}>{count}</option>{/each}</select></SelectChevron></label><label><span class="crm-ui-label">Frequency</span><SelectChevron><select class="crm-ui-input mt-1" bind:value={cadence}><option value="monthly">Monthly</option><option value="weekly">Weekly</option></select></SelectChevron></label></div>
      {#if splitAmounts.length}<div class="mt-3 rounded-lg bg-[var(--crm-brand-surface)] p-3 text-sm text-[var(--crm-on-brand-surface)]"><strong>{splitAmounts.length} family payments</strong><p class="mt-1 text-xs">Dates are calculated from enrollment.</p><ol class="mt-2 grid gap-1">{#each splitAmounts as amount, index}<li>Payment {index + 1}: {money(amount)} · {installmentTiming(index)}</li>{/each}</ol></div>{/if}
    {/if}

  {/if}
  </fieldset>
</section>

<style>
  .payment-editor:not(.compact) { padding:16px; border:1px solid #e5e7eb; border-radius:12px; background:var(--crm-surface,#fff); }
  .price-field { display:grid; gap:4px; min-width:0; }
  .payment-editor:not(.compact) .price-field { margin-top:12px; }
  .compact .payment-intro { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,.7fr); gap:10px; align-items:end; }
  .compact .price-field { gap:7px; }
  .compact .price-field .crm-ui-label { font-size:.875rem; font-weight:600; }
  .compact .price-field input { min-height:44px; font-size:16px; }
</style>
