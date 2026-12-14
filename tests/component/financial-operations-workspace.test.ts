import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import type { Component } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  financialOverview: vi.fn(),
  financialOperation: vi.fn(),
  stripeConnectStatus: vi.fn(),
  stripeConnectAccountLink: vi.fn(),
  refundTransaction: vi.fn(),
  billingPackages: vi.fn().mockResolvedValue([]),
}));
vi.mock('../../src/lib/authStore', async () => {
  const { writable } = await import('svelte/store');
  return {
    tenantIdStore: writable('tenant-a'),
    tenantNamesStore: writable({ 'tenant-a': 'Demo Program' }),
    activeTenantRole: writable('owner'),
  };
});
vi.mock('../../src/lib/api/backendClient', () => ({ backendClient: mocks }));
vi.mock('../../src/lib/api/BillingOperationsApi', () => ({
  billingOperationsApi: mocks,
}));
vi.mock('../../src/lib/services/DataStore', async () => {
  const { writable } = await import('svelte/store');
  return { seasonsStore: writable([]), teamsStore: writable([]) };
});

import FinancialOperationsWorkspace from '../../src/components/crm/FinancialOperationsWorkspace.svelte';
import { refreshActiveData } from '../../src/lib/crm/liveRefresh';
import { activeTenantRole, tenantIdStore } from '../../src/lib/authStore';
import type { Writable } from 'svelte/store';

const Tested = FinancialOperationsWorkspace as unknown as Component;
const roles = activeTenantRole as Writable<'owner' | 'editor' | null>;

function overview(complete = true) {
  return {
    operations: {
      complete,
      generatedAt: '2026-08-27T12:00:00.000Z',
      timeZone: 'America/Los_Angeles',
      reconciliation: {
        complete: true,
        unreconciledTransactionCount: 0,
        unreconciledDepositCount: 0,
        currencyIntegrityErrorCount: 0,
      },
      views: {
        deposits: [{
          key: 'opaque-1',
          kind: 'deposit',
          label: 'Bank deposit',
          context: 'August program fees',
          amountCents: 12345,
          currency: 'USD',
          status: 'paid',
          statusLabel: 'Paid',
          date: '2026-08-26',
          dateLabel: 'Aug 26, 2026',
          detail: '',
        }],
        transactions: [],
        scheduled: [],
        overdue: [],
        invoices: [],
      },
    },
  };
}

describe('dedicated CRM financial operations', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    mocks.stripeConnectStatus.mockReset().mockResolvedValue({ connected: false });
    mocks.stripeConnectAccountLink.mockReset().mockResolvedValue({ onboardingUrl: 'https://example.test/stripe' });
    mocks.financialOperation.mockReset().mockResolvedValue({ available: false });
    mocks.financialOverview.mockReset().mockResolvedValue(overview());
    mocks.billingPackages.mockResolvedValue([]);
    mocks.refundTransaction.mockReset().mockResolvedValue({ success: true });
    roles.set('owner');
    tenantIdStore.set('tenant-a');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });

  async function deposits() {
    await screen.findByRole('heading', { name: 'Overview' });
    await fireEvent.click(screen.getByRole('button', { name: 'Deposits' }));
    return await screen.findByRole('table');
  }

  it('opens Overview first and shows human finance rows without exposing opaque identifiers', async () => {
    render(Tested);
    const table = await deposits();
    expect(within(table).getByText('Bank deposit')).toBeVisible();
    expect(within(table).getByText('$123.45')).toBeVisible();
    expect(screen.queryByText('opaque-1')).toBeNull();
    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled();
  });

  it('keeps the branded workspace around overview, list, and record views', async () => {
    render(Tested);
    await screen.findByRole('heading', { name: 'Overview' });
    const backdrop = screen.getByRole('heading', { level: 1, name: 'Financials' }).closest('.crm-workspace-backdrop');
    expect(backdrop).not.toBeNull();
    expect(backdrop).toContainElement(screen.getByRole('heading', { name: 'Payment summary' }));

    const table = await deposits();
    expect(backdrop).toContainElement(table);
    await fireEvent.click(within(table).getByRole('button', { name: 'Bank deposit' }));
    expect(backdrop).toContainElement(screen.getByRole('heading', { name: 'Bank deposit' }));
  });

  it('opens focused month-to-date breakdowns with payment, customer, and event scopes', async () => {
    const fixture = overview();
    const deposit = fixture.operations.views.deposits[0];
    const payment = {
      ...deposit, key: 'current', kind: 'transaction', label: 'Current payment',
      status: 'succeeded', statusLabel: 'Succeeded',
    };
    mocks.financialOverview.mockResolvedValue({
      operations: {
        ...fixture.operations,
        summaries: [{
          teamId: '', allPayments: 2, successfulPayments: 1, customers: 1,
          grossIncome: [{ currency: 'USD', amountCents: 12345 }],
          paymentKeys: ['current', 'failed'], successfulPaymentKeys: ['current'],
          customersByPaymentCount: [{ payments: 2, customers: 1 }],
          topEvents: [{
            key: 'event', name: 'Family Play Day', count: 2,
            byDate: [{ date: '2026-08-26', count: 2 }],
          }],
        }],
        views: {
          ...fixture.operations.views,
          transactions: [
            payment,
            { ...payment, key: 'failed', label: 'Failed payment', status: 'failed', statusLabel: 'Failed' },
            { ...payment, key: 'previous', label: 'Prior payment' },
          ],
        },
      },
    });
    render(Tested);
    async function open(label: RegExp) {
      await fireEvent.click(await screen.findByRole('button', { name: label }));
    }
    async function back() {
      await open(/back to overview/i);
      expect(screen.getByRole('heading', { name: 'Overview' })).toHaveFocus();
    }

    await open(/^gross income/i);
    expect(screen.getByRole('heading', { name: 'Gross income' })).toHaveFocus();
    expect(screen.getByRole('button', { name: /current payment/i })).toBeVisible();
    expect(screen.queryByText('Prior payment')).not.toBeInTheDocument();
    expect(screen.queryByText('Failed payment')).not.toBeInTheDocument();
    await open(/current payment/i);
    expect(screen.getByRole('heading', { name: 'Current payment' })).toBeVisible();
    await open(/back to gross income/i);
    await back();

    await open(/^successful payments/i);
    expect(screen.getByRole('button', { name: /current payment/i })).toBeVisible();
    expect(screen.queryByText('Failed payment')).not.toBeInTheDocument();
    await back();

    await open(/^all payments/i);
    expect(screen.getByRole('button', { name: /failed payment/i })).toBeVisible();
    expect(screen.queryByText('Prior payment')).not.toBeInTheDocument();
    await back();

    await open(/^customers/i);
    expect(screen.getByText('2 payments')).toBeVisible();
    expect(screen.getByText('1 customer')).toBeVisible();
    await back();

    await open(/^family play day/i);
    expect(screen.getByRole('heading', { name: 'Family Play Day' })).toBeVisible();
    expect(screen.getByText('Aug 26, 2026')).toBeVisible();
    expect(screen.queryByText('Current payment')).not.toBeInTheDocument();
  });

  it('highlights exports and keeps invoice creation in Invoices', async () => {
    render(Tested);
    const actions = within(await screen.findByRole('region', { name: 'Quick actions' }));
    expect(actions.getByRole('button', { name: 'Exports' })).toHaveClass('crm-auth-button-primary');
    expect(actions.getByRole('button', { name: 'Payment setup' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'New invoice' })).not.toBeInTheDocument();
    await fireEvent.click(actions.getByRole('button', { name: 'Review overdue' }));
    expect(await screen.findByRole('heading', { name: 'Overdue' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Invoices' }));
    expect(await screen.findByRole('button', { name: 'New invoice' })).toBeVisible();
  });

  it('disables exports when the financial snapshot is incomplete', async () => {
    mocks.financialOverview.mockResolvedValue(overview(false));
    render(Tested);
    const actions = within(await screen.findByRole('region', { name: 'Quick actions' }));
    expect(actions.getByRole('button', { name: 'Exports' })).toBeDisabled();
    expect(screen.queryByRole('dialog', { name: 'Exports' })).not.toBeInTheDocument();
  });

  it('opens the exports workflow with the current report and filters', async () => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); },
    });
    try {
      const result = overview();
      result.operations.views.deposits.push({
        ...result.operations.views.deposits[0], key: 'second-deposit', label: 'Card settlement',
      });
      mocks.financialOverview.mockResolvedValue(result);
      render(Tested);
      await deposits();
      await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'Bank' } });
      await fireEvent.click(screen.getByRole('button', { name: /^Export$/ }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Exports' }));
      expect(dialog.getByLabelText('Report')).toHaveValue('deposits');
      expect(dialog.getByRole('searchbox')).toHaveValue('Bank');
      expect(dialog.getByText('1 record')).toBeVisible();
      const preview = within(dialog.getByRole('region', { name: 'CSV preview' }));
      expect(preview.getByText('123.45 USD')).toBeVisible();
      expect(dialog.queryByText('Card settlement')).not.toBeInTheDocument();
      expect(dialog.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
      expect(dialog.getByRole('button', { name: 'Share CSV' })).toBeEnabled();
      await fireEvent.input(dialog.getByRole('searchbox'), { target: { value: 'unmatched' } });
      expect(dialog.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
    } finally {
      Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    }
  });

  it('updates records without resetting a search', async () => {
    render(Tested);
    const table = await deposits();
    const search = screen.getByRole('searchbox');
    await fireEvent.input(search, { target: { value: 'Bank' } });
    const updated = overview(); updated.operations.views.deposits[0].amountCents = 20000;
    mocks.financialOverview.mockResolvedValue(updated);
    await refreshActiveData('pull');
    await waitFor(() => expect(within(table).getByText('$200.00')).toBeVisible());
    expect(search).toHaveValue('Bank');
  });

  it('rejects stale tenant responses during a background update', async () => {
    render(Tested); await deposits();
    let finish!: (result: ReturnType<typeof overview>) => void;
    mocks.financialOverview.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = refreshActiveData('pull'); await Promise.resolve();
    const next = overview(); next.operations.views.deposits[0].label = 'Tenant B deposit';
    mocks.financialOverview.mockResolvedValue(next);
    tenantIdStore.set('tenant-b');
    await screen.findAllByText('Tenant B deposit');
    finish(overview()); await pending;
    expect(screen.queryByText('Bank deposit')).toBeNull();
  });

  it('does not fetch owner finance data for an editor', async () => {
    roles.set('editor');
    render(Tested);
    expect(await screen.findByText('Owner permission required')).toBeVisible();
    await waitFor(() => expect(mocks.financialOverview).not.toHaveBeenCalled());
  });

  it('opens tenant Stripe setup and only requests an account link when the owner continues', async () => {
    render(Tested);
    await screen.findByRole('heading', { name: 'Overview' });
    await fireEvent.click(screen.getByRole('button', { name: 'Payment setup' }));
    expect(await screen.findByRole('heading', { name: 'Payment setup' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Payment account' })).toHaveAttribute('aria-current', 'page');
    const stripeTile = await screen.findByRole('button', { name: 'Stripe not connected' });
    expect(stripeTile.querySelector('img')).toHaveAttribute('src', '/stripe-wordmark.svg');
    expect(screen.queryByRole('region', { name: 'PayPal' })).not.toBeInTheDocument();
    expect(mocks.financialOperation).not.toHaveBeenCalled();
    await fireEvent.click(stripeTile);
    const setup = screen.getByRole('dialog', { name: 'Connect Stripe' });
    expect(within(setup).getByText('Demo Program')).toBeVisible();
    expect(mocks.stripeConnectAccountLink).not.toHaveBeenCalled();
    await fireEvent.click(within(setup).getByRole('button', { name: 'Continue to Stripe' }));
    expect(mocks.stripeConnectAccountLink).toHaveBeenCalledTimes(1);
    expect(mocks.stripeConnectAccountLink).toHaveBeenCalledWith('tenant-a', expect.any(String));
    expect(await within(setup).findByRole('alert')).toHaveTextContent('Stripe could not be opened.');
    await fireEvent.click(within(setup).getByRole('button', { name: 'Cancel' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Season & team pricing' }));
    expect(await screen.findByRole('heading', { name: 'Season & team pricing' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add pricing' })).toBeVisible();
  });

  it('rechecks the linked Stripe account on return and offers setup or dashboard by status', async () => {
    window.history.replaceState({}, '', '/?financeView=payment_setup');
    mocks.stripeConnectStatus.mockResolvedValueOnce({ connected: true, chargesEnabled: true, payoutsEnabled: false });
    render(Tested);
    await fireEvent.click(await screen.findByRole('button', { name: 'Stripe not connected' }));
    const incomplete = screen.getByRole('dialog', { name: 'Finish Stripe setup' });
    expect(within(incomplete).getByRole('button', { name: 'Continue to Stripe' })).toBeVisible();
    await fireEvent.click(within(incomplete).getByRole('button', { name: 'Cancel' }));
    mocks.stripeConnectStatus.mockResolvedValue({
      connected: true, detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: true,
    });
    await fireEvent.focus(window);
    await fireEvent.click(await screen.findByRole('button', { name: 'Stripe connected' }));
    const connected = screen.getByRole('dialog', { name: 'Stripe dashboard' });
    expect(within(connected).getByRole('button', { name: 'Open Stripe dashboard' })).toBeVisible();
    expect(mocks.stripeConnectAccountLink).not.toHaveBeenCalled();
  });

  it('opens a full record and preserves the list search when going back', async () => {
    const result = overview();
    result.operations.views.deposits[0].label = 'Alexandra Montgomery-Williams';
    result.operations.views.deposits[0].detail = 'October membership deposit';
    mocks.financialOverview.mockResolvedValue(result);
    render(Tested);
    const table = await deposits();
    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'Alexandra' } });
    await fireEvent.click(within(table).getByRole('button', { name: 'Alexandra Montgomery-Williams' }));
    expect(screen.getByRole('heading', { name: 'Alexandra Montgomery-Williams' })).toBeVisible();
    expect(screen.getByText('October membership deposit')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: /Back to Deposits/ }));
    expect(screen.getByRole('searchbox')).toHaveValue('Alexandra');
    await fireEvent.click(screen.getByRole('button', { name: 'Transactions' }));
    expect(window.location.search).toContain('financeView=transactions');
  });

  it('does not display a partial visible total when one amount is unknown', async () => {
    const result = overview();
    result.operations.views.deposits.push({ ...result.operations.views.deposits[0], key: 'unknown', label: 'Pending accounting', amountCents: null as unknown as number });
    mocks.financialOverview.mockResolvedValue(result);
    render(Tested);
    await deposits();
    await screen.findAllByText('Pending accounting');
    const total = screen.getByText('Visible total').querySelector('strong');
    expect(total).toHaveTextContent('Unavailable');
  });

  it('confirms a partial refund using the existing operation endpoint', async () => {
    const result = overview();
    const payment = {
      ...result.operations.views.deposits[0],
      kind: 'transaction', label: 'Maya Thompson', transactionId: 'transaction-1',
      refundableCents: 10000, status: 'succeeded',
    };
    const views = result.operations.views as Omit<typeof result.operations.views, 'transactions'> & { transactions: typeof payment[] };
    views.transactions = [payment];
    mocks.financialOverview.mockResolvedValue(result);
    render(Tested);
    await fireEvent.click(await screen.findByRole('button', { name: /Maya Thompson/ }));
    const dialog = document.querySelector('dialog')!;
    if (!dialog.showModal) dialog.showModal = () => dialog.setAttribute('open', '');
    if (!dialog.close) dialog.close = () => dialog.removeAttribute('open');
    await fireEvent.click(screen.getByRole('button', { name: /^Refund$/ }));
    const input = within(dialog).getByRole('spinbutton', { name: 'Amount (USD)' });
    expect(input).toHaveValue(100);
    expect(within(dialog).queryByText('Refund reason')).not.toBeInTheDocument();
    await fireEvent.input(input, { target: { value: '25.50' } });
    await fireEvent.submit(dialog.querySelector('form')!);
    expect(mocks.refundTransaction).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: 'tenant-a', transactionId: 'transaction-1', amountCents: 2550,
      note: 'Confirmed by the program owner in Financials.', idempotencyKey: expect.any(String),
    }));
  });

});
