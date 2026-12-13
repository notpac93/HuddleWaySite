import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/svelte';
import type { Component } from 'svelte';
import type { Writable } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const backendMocks = vi.hoisted(() => ({
  createEventSeries: vi.fn(),
  createRegistrationForm: vi.fn(),
  updateRegistrationForm: vi.fn(),
  duplicateEvent: vi.fn(),
  updateEvent: vi.fn(),
  uploadImageAsset: vi.fn(),
  publishImageAsset: vi.fn(),
}));

const formMocks = vi.hoisted(() => ({ records: [] as any[] }));

const registrationOutreachMocks = vi.hoisted(() => ({
  createShareableLink: vi.fn(),
}));

vi.mock('../../src/lib/api/backendClient', () => ({
  backendClient: backendMocks,
}));

vi.mock('../../src/lib/api/RegistrationOutreachApi', () => ({
  registrationOutreachApi: registrationOutreachMocks,
}));

vi.mock('../../src/lib/authStore', async () => {
  const { writable } = await import('svelte/store');
  return {
    tenantIdStore: writable('tenant-a'),
    userStore: writable({ uid: 'schedule-admin' }),
  };
});

vi.mock('../../src/lib/services/DataStore', async () => {
  const { writable } = await import('svelte/store');
  const scope = {
    limit: 500,
    truncated: false,
    loading: false,
    error: '',
    permissionDenied: false,
  };
  return {
    refreshOperationalCollections: vi.fn(),
    DataStore: {
      getEventRegistrationCount: () => 0,
    },
    eventsStore: writable([
      {
        id: 'event-1',
        title: 'Opening practice',
        date: '2030-08-10T16:00:00.000Z',
        endDate: '2030-08-10T18:00:00.000Z',
        dateKey: '2030-08-10',
        location: 'Field One',
        lifecycleStatus: 'draft',
        isDeleted: false,
        teamId: 'team-1',
        eventSeriesId: 'series-1',
        isMultiDateSeries: false,
      },
    ]),
    registrationsStore: writable([]),
    seasonsStore: writable([]),
    teamsStore: writable([{ id: 'team-1', name: 'Tigers' }]),
    eventsProjectionScope: writable(scope),
    seasonsProjectionScope: writable(scope),
    registrationsProjectionScope: writable(scope),
    teamsProjectionScope: writable(scope),
  };
});

vi.mock('../../src/lib/services/RegistrationService', () => ({
    RegistrationService: {
      subscribeToForms: vi.fn((
        _tenantId: string,
        onForms: (forms: unknown[]) => void,
        _onError: (error: unknown) => void,
      ) => {
        onForms(formMocks.records);
        return () => {};
      }),
  },
}));

import { tenantIdStore, userStore } from '../../src/lib/authStore';
import {
  eventsProjectionScope,
  eventsStore,
  registrationsProjectionScope,
  registrationsStore,
  teamsStore,
  seasonsStore,
} from '../../src/lib/services/DataStore';
import { BackendApiError } from '../../src/lib/api/BackendApi';
import EventScheduler from '../../src/components/crm/EventScheduler.svelte';
import CreateEventForm from '../../src/components/crm/events/CreateEventForm.svelte';
import DuplicateEventModal from '../../src/components/crm/events/DuplicateEventModal.svelte';
import EditEventModal from '../../src/components/crm/events/EditEventModal.svelte';

const TestedCreateEventForm = CreateEventForm as unknown as Component;
const TestedDuplicateEventModal =
  DuplicateEventModal as unknown as Component;
const TestedEditEventModal = EditEventModal as unknown as Component;
const TestedEventScheduler = EventScheduler as unknown as Component;
const tenants = tenantIdStore as Writable<string | null>;
const users = userStore as Writable<{ uid: string }>;
const eventRecords = eventsStore as Writable<any[]>;
const eventScope = eventsProjectionScope as Writable<any>;
const registrationRecords = registrationsStore as Writable<any[]>;
const registrationScope = registrationsProjectionScope as Writable<any>;
const teamRecords = teamsStore as Writable<any[]>;
const healthyScope = {
  limit: 500,
  truncated: false,
  loading: false,
  error: '',
  permissionDenied: false,
};
const openingPractice = {
  id: 'event-1',
  title: 'Opening practice',
  date: '2030-08-10T16:00:00.000Z',
  endDate: '2030-08-10T18:00:00.000Z',
  dateKey: '2030-08-10',
  location: 'Field One',
  lifecycleStatus: 'draft',
  isDeleted: false,
  teamId: 'team-1',
  eventSeriesId: 'series-1',
  isMultiDateSeries: false,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function calendarLabel(date: Date) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

async function openEventDetails() {
  if (!screen.queryByRole('button', { name: 'Expand Opening practice' })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
  await fireEvent.click(
    screen.getByRole('button', { name: 'Expand Opening practice' }),
  );
}

async function completeRequiredEventSchedule() {
  await fireEvent.click(screen.getByRole('button', { name: 'Once' }));
  await fireEvent.input(screen.getByLabelText('Date'), { target: { value: '2030-08-20' } });
  await fireEvent.input(screen.getByLabelText('Start time'), { target: { value: '17:00' } });
  await fireEvent.input(screen.getByLabelText('End time'), { target: { value: '19:00' } });
}
async function completeEventDetails() {
  await fireEvent.click(screen.getByRole('button', { name: 'Next: Name' }));
  await fireEvent.input(screen.getByLabelText('Activity name'), { target: { value: 'Summer practice' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Add to team' }));
  const dialog = screen.getByRole('dialog', { name: 'Add to Schedule' });
  await fireEvent.change(within(dialog).getByLabelText('Team'), { target: { value: 'team-1' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Next: Details' }));
}

describe('event mutation family', () => {
  beforeEach(() => {
    (seasonsStore as Writable<any[]>).set([]);
    tenants.set('tenant-a');
    users.set({ uid: 'schedule-admin' });
    formMocks.records = [];
    backendMocks.createRegistrationForm.mockReset();
    eventRecords.set([openingPractice]);
    eventScope.set(healthyScope);
    registrationRecords.set([]);
    registrationScope.set(healthyScope);
    teamRecords.set([{ id: 'team-1', name: 'Tigers' }]);
    for (const mock of Object.values(backendMocks)) mock.mockReset();
    registrationOutreachMocks.createShareableLink.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('resumes a dismissed schedule and keeps it under Drafts until it is saved', async () => {
    users.set({ uid: 'resuming-admin' });
    backendMocks.createEventSeries.mockResolvedValue({ id: 'resume-series', eventIds: ['resume-event'] });
    const scheduler = render(TestedEventScheduler);
    await fireEvent.click(screen.getByRole('button', { name: 'Add to Schedule' }));
    await completeRequiredEventSchedule();
    await completeEventDetails();
    await fireEvent.input(screen.getByLabelText('Notes'), { target: { value: 'Bring a ball' } });

    const dialog = screen.getByRole('dialog', { name: 'Add to Schedule' });
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Dismiss Add to Schedule' }));
    expect(backendMocks.createEventSeries).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Add to Schedule' }));
    expect(screen.getByRole('heading', { name: 'Details' })).toBeVisible();
    expect(screen.getByLabelText('Notes')).toHaveValue('Bring a ball');

    scheduler.unmount();
    render(TestedEventScheduler);
    await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    expect(screen.getByRole('heading', { name: 'Summer practice' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Resume draft' }));
    expect(screen.getByLabelText('Notes')).toHaveValue('Bring a ball');
    await fireEvent.click(screen.getByRole('button', { name: 'Review schedule' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Resume draft' })).toBeNull());
    expect(backendMocks.createEventSeries).toHaveBeenCalledTimes(1);
    expect(backendMocks.createEventSeries.mock.calls[0][1]).toMatchObject({
      teamId: 'team-1', title: 'Summer practice', notes: 'Bring a ball', publishMode: 'draft',
    });
  });


  function renderInlineEditor(overrides: Record<string, unknown> = {}) {
    return render(TestedEditEventModal, {
      event: { ...openingPractice, priceCents: 1700, currency: 'USD',
        dateObj: new Date('2030-08-10T16:00:00Z'), endDateObj: new Date('2030-08-10T18:00:00Z'),
        paymentTerms: { mode: 'installments', installmentCount: 3, cadence: 'monthly', currency: 'usd' },
        ...overrides }, teams: { 'team-1': 'Tigers' },
    });
  }

  it('starts with compact summaries, opens only the requested fields and keeps edits after Done', async () => {
    backendMocks.updateEvent.mockResolvedValue({ eventIds: ['event-1'] });
    renderInlineEditor();
    expect(screen.queryByText('Tap Edit to change one detail at a time.')).toBeNull();
    expect(screen.getByLabelText('Name *')).not.toBeVisible();
    expect(screen.getByLabelText('Date *')).not.toBeVisible();
    expect(screen.getByLabelText('Event registration price')).not.toBeVisible();
    const edit = screen.getByRole('button', { name: 'Edit name' });
    expect(edit).toHaveAttribute('aria-expanded', 'false');
    await fireEvent.click(edit);
    expect(edit).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Name *')).toBeVisible();
    expect(screen.getByLabelText('Date *')).not.toBeVisible();
    await fireEvent.input(screen.getByLabelText('Name *'), { target: { value: 'Winter kickoff updated' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Done editing name' }));
    expect(screen.getByLabelText('Name *')).not.toBeVisible();
    expect(edit.closest('.detail-row')).toHaveTextContent('Winter kickoff updated');
    expect(backendMocks.updateEvent).not.toHaveBeenCalled();
    await fireEvent.click(edit);
    expect(screen.getByLabelText('Name *')).toHaveValue('Winter kickoff updated');
    await fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1));
    expect(backendMocks.updateEvent.mock.calls[0][2]).toEqual({ title: 'Winter kickoff updated', applyToSeries: false });
  });

  it.each([false, true])('automatically covers an existing season without an enrollment checkbox (old coverage %s)', async (coverage) => {
    (seasonsStore as Writable<any[]>).set([{ id: 'winter', name: 'Winter Skills Series', status: 'active', teamId: 'team-1' }]);
    backendMocks.updateEvent.mockResolvedValue({ eventIds: ['event-1'] });
    renderInlineEditor({ seasonId: 'winter', seasonCoverage: coverage, priceCents: coverage ? 0 : 1700 });
    expect(screen.getByText('Included in season enrollment')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit season' }));
    expect(screen.queryByRole('checkbox', { name: /season enrollment/i, hidden: true })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1));
    const update = backendMocks.updateEvent.mock.calls[0][2];
    if (!coverage) expect(update).toMatchObject({ seasonId: 'winter', seasonCoverage: true, priceCents: 0, paymentTerms: { mode: 'pay_in_full', installmentCount: 1 } });
    else expect(update).not.toHaveProperty('paymentTerms');
  });

  it('selects and removes a season while preserving the standalone price and payment plan', async () => {
    (seasonsStore as Writable<any[]>).set([{ id: 'winter', name: 'Winter Skills Series', status: 'active', teamId: 'team-1' }]);
    backendMocks.updateEvent.mockResolvedValue({ eventIds: ['event-1'] });
    renderInlineEditor();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit season' }));
    const select = screen.getByLabelText(/Attach to a season/);
    await fireEvent.change(select, { target: { value: 'winter' } });
    expect(screen.getByText('Included in season enrollment')).toBeVisible();
    expect(screen.queryByLabelText('Event registration price')).toBeNull();
    await fireEvent.change(select, { target: { value: '' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Edit registration cost' }));
    expect(screen.getByLabelText('Event registration price')).toHaveValue('17.00');
    expect(screen.getByRole('radio', { name: 'Allow split payments' })).toBeChecked();
    await fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1));
    expect(backendMocks.updateEvent.mock.calls[0][2]).not.toHaveProperty('paymentTerms');
  });

  it('saves a newly selected season as covered with no extra event charge', async () => {
    (seasonsStore as Writable<any[]>).set([{ id: 'winter', name: 'Winter Skills Series', status: 'active', teamId: 'team-1' }]);
    backendMocks.updateEvent.mockResolvedValue({ eventIds: ['event-1'] });
    renderInlineEditor();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit season' }));
    await fireEvent.change(screen.getByLabelText(/Attach to a season/), { target: { value: 'winter' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Done editing season' }));
    expect(screen.getByRole('button', { name: 'Edit season' }).closest('.detail-row')).toHaveTextContent('Winter Skills Series');
    await fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1));
    expect(backendMocks.updateEvent.mock.calls[0][2]).toMatchObject({ seasonId: 'winter', seasonCoverage: true, priceCents: 0, paymentTerms: { mode: 'pay_in_full', installmentCount: 1, cadence: null } });
  });

  it('removes existing season coverage and writes standalone payment settings together', async () => {
    backendMocks.updateEvent.mockResolvedValue({ eventIds: ['event-1'] });
    renderInlineEditor({ seasonId: 'winter', seasonCoverage: true, priceCents: 0 });
    await fireEvent.click(screen.getByRole('button', { name: 'Edit season' }));
    await fireEvent.change(screen.getByLabelText(/Attach to a season/), { target: { value: '' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Edit registration cost' }));
    await fireEvent.input(screen.getByLabelText('Event registration price'), { target: { value: '25.00' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1));
    expect(backendMocks.updateEvent.mock.calls[0][2]).toMatchObject({ seasonId: null, seasonCoverage: false, priceCents: 2500 });
  });

  it('separates drafts from upcoming and reviews publication without writing immediately', async () => {
    eventRecords.set([openingPractice, { ...openingPractice, id: 'live-1', eventSeriesId: 'live-series', title: 'Live practice', lifecycleStatus: 'published' }]);
    render(TestedEventScheduler);
    expect(screen.getByRole('heading', { name: 'Live practice' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Opening practice' })).not.toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    expect(screen.getByRole('heading', { name: 'Opening practice' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Live practice' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Select to publish')).not.toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Review & publish' }));
    expect(screen.getByRole('heading', { name: 'Review 1 event before publication' })).toBeVisible();
    expect(backendMocks.updateEvent).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Publish 1 event' })).toBeEnabled();
    expect(screen.queryByText('I reviewed the schedule, team audiences, registration, and cover photos.')).not.toBeInTheDocument();
  });

  it('keeps semantic event references visible under the database team scope and filter', async () => {
    teamRecords.set([{ id: 'tenant-a_esports', referenceId: 'esports', name: 'Esports' }]);
    eventRecords.set([{ ...openingPractice, teamId: 'esports' }]);
    render(TestedEventScheduler, { activeTeam: 'tenant-a_esports' });
    await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    expect(screen.getByRole('heading', { name: 'Opening practice' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Search and filters' }));
    expect(screen.getByLabelText('Team')).toHaveValue('tenant-a_esports');
    expect(screen.getAllByText('Esports').length).toBeGreaterThan(1);
    for (const mock of Object.values(backendMocks)) expect(mock).not.toHaveBeenCalled();
  });

  it('renders current nested-only pricing and keeps conflicting or absent amounts unavailable', async () => {
    eventRecords.set([{ ...openingPractice, priceCents: 1700, paymentTerms: { currency: 'usd' } }]);
    render(TestedEventScheduler);
    if (screen.queryByRole('button', { name: /^Drafts [1-9]/ })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    await openEventDetails();
    expect(screen.getByText('$17.00')).toBeVisible();
    eventRecords.set([{ ...openingPractice, priceCents: 1700, currency: 'CAD', paymentTerms: { currency: 'usd' } }]);
    expect(await screen.findByText('Currency unavailable')).toBeVisible();
    eventRecords.set([{ ...openingPractice, priceCents: null, paymentTerms: { currency: 'usd' } }]);
    expect(await screen.findByText('Price unavailable')).toBeVisible();
    eventRecords.set([{ ...openingPractice, priceCents: 0 }]);
    expect(await screen.findByText('Free')).toBeVisible();
  });

  it('preserves known existing currency for deliberate payment edits', async () => {
    backendMocks.updateEvent.mockResolvedValue({ eventIds: ['event-1'], updatedCount: 1 });
    render(TestedEditEventModal, { event: { ...openingPractice, dateObj: new Date('2030-08-10T16:00:00Z'), endDateObj: new Date('2030-08-10T18:00:00Z'), priceCents: 1700,
      paymentTerms: { mode: 'pay_in_full', currency: 'cad' },
      paymentPolicies: { cancellation: { text: 'Cancel policy' }, refund: { text: 'Refund policy' } } },
      teams: { 'team-1': 'Tigers' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Edit registration cost' }));
    expect(screen.getByText('Price (CAD)')).toBeVisible();
    await fireEvent.input(screen.getByLabelText('Event registration price'), { target: { value: '18.00' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1));
    expect(backendMocks.updateEvent.mock.calls[0][2]).toMatchObject({ priceCents: 1800, paymentTerms: { currency: 'cad' } });
  });

  it('allows unrelated edits while unknown payment authority remains untouched', async () => {
    backendMocks.updateEvent.mockResolvedValue({ eventIds: ['event-1'], updatedCount: 1 });
    render(TestedEditEventModal, { event: { ...openingPractice, dateObj: new Date('2030-08-10T16:00:00Z'), endDateObj: new Date('2030-08-10T18:00:00Z'), priceCents: null,
      currency: 'USD', paymentTerms: { currency: 'CAD' } }, teams: { 'team-1': 'Tigers' } });
    expect(screen.getByLabelText('Event registration price')).toHaveValue('');
    expect(screen.getByLabelText('Event registration price')).toBeDisabled();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit registration cost' }));
    expect(screen.getByRole('status')).toHaveTextContent('Currency unavailable or conflicting');
    await fireEvent.input(screen.getByLabelText('Name *'), { target: { value: 'Reviewed title' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1));
    expect(backendMocks.updateEvent.mock.calls[0][2]).toEqual({ title: 'Reviewed title', applyToSeries: false });
  });

  it('hydrates the owned alias and payment policies and preserves all unrelated fields on a title-only edit', async () => {
    teamRecords.set([{ id: 'tenant-a_esports', referenceId: 'esports', name: 'Esports' }]);
    eventRecords.set([{
      ...openingPractice,
      teamId: 'esports',
      date: '2030-08-10T16:00:37.123Z',
      endDate: '2030-08-10T18:00:59.456Z',
      startTime: '11:00:37', endTime: '13:00:59', timeZone: 'America/Chicago',
      priceCents: 1700,
      paymentTerms: { mode: 'installments', installmentCount: 4, cadence: 'weekly',
        totalCents: 1700, currency: 'USD', version: 7, adminChoiceConfirmed: true },
      paymentPolicies: {
        cancellation: { text: 'Original cancellation policy', version: 3 },
        refund: { text: 'Original refund policy', version: 2 },
      },
    }]);
    backendMocks.updateEvent.mockResolvedValue({ eventIds: ['event-1'], updatedCount: 1 });
    render(TestedEventScheduler);
    if (screen.queryByRole('button', { name: /^Drafts [1-9]/ })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    await fireEvent.click(screen.getByRole('button', { name: 'Edit team & status' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Edit registration cost' }));
    expect(screen.getByLabelText('Assigned Team')).toHaveValue('tenant-a_esports');
    expect(screen.getByRole('radio', { name: 'Allow split payments' })).toBeChecked();
    expect(screen.getByLabelText('Payments')).toHaveValue('4');
    expect(screen.getByLabelText('Frequency')).toHaveValue('weekly');
    expect(screen.queryByLabelText('Cancellation policy')).toBeNull();
    expect(screen.queryByLabelText('Refund policy')).toBeNull();
    await fireEvent.input(screen.getByLabelText('Name *'), { target: { value: 'Reviewed title' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1));
    expect(backendMocks.updateEvent.mock.calls[0][2]).toEqual({ title: 'Reviewed title', applyToSeries: false });
  });

  it('submits deliberate team, schedule and payment edits without dropping the atomic payment contract', async () => {
    backendMocks.updateEvent.mockResolvedValue({ eventIds: ['event-1'], updatedCount: 1 });
    render(TestedEditEventModal, {
      event: { ...openingPractice,
        dateObj: new Date('2030-08-10T16:00:37.123Z'),
        endDateObj: new Date('2030-08-10T18:00:59.456Z'),
        priceCents: 1700,
        paymentTerms: { mode: 'installments', installmentCount: 4, cadence: 'weekly', currency: 'usd' },
        paymentPolicies: { cancellation: { text: 'Original cancellation' }, refund: { text: 'Original refund' } },
      }, teams: { 'team-1': 'Tigers', 'team-2': 'Bears' },
    });
    await fireEvent.change(screen.getByLabelText('Assigned Team'), { target: { value: 'team-2' } });
    await fireEvent.input(screen.getByLabelText('Date *'), { target: { value: '2030-08-11' } });
    await fireEvent.input(screen.getByLabelText('Event registration price'), { target: { value: '18.00' } });
    await fireEvent.change(screen.getByLabelText('Payments'), { target: { value: '3' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1));
    const update = backendMocks.updateEvent.mock.calls[0][2];
    expect(update).toMatchObject({ teamId: 'team-2', dateKey: '2030-08-11', priceCents: 1800,
      paymentTerms: { mode: 'installments', installmentCount: 3, cadence: 'weekly', adminChoiceConfirmed: true },
      paymentPolicies: { cancellation: 'Original cancellation', refund: 'Original refund' },
    });
    expect(update.startAt).toEqual(expect.any(String));
    expect(update.endAt).toEqual(expect.any(String));
    expect(update.timeZone).toEqual(expect.any(String));
    expect(update).not.toHaveProperty('location');
  });

  it('resolves the owned registrant team without changing its stored reference or edit identity', async () => {
    teamRecords.set([{ id: 'tenant-a_esports', referenceId: 'esports', name: 'Esports' }]);
    eventRecords.set([{ ...openingPractice, teamId: 'esports' }]);
    registrationRecords.set([{ id: 'registration-a', eventId: 'event-1', teamId: 'esports',
      participantName: 'Owned Participant', status: 'confirmed' }]);
    render(TestedEventScheduler);
    if (screen.queryByRole('button', { name: /^Drafts [1-9]/ })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Search and filters' }));
    await fireEvent.change(screen.getByLabelText('Team'), { target: { value: 'tenant-a_esports' } });
    expect(screen.getByRole('heading', { name: 'Opening practice' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'View 0 registrants for Opening practice' }));
    const modal = screen.getByRole('dialog', { name: 'Event Registrants' });
    const participantRow = within(modal).getByRole('row', { name: /Owned Participant/ });
    expect(within(participantRow).getByText('Esports')).toBeVisible();
    for (const mock of Object.values(backendMocks)) expect(mock).not.toHaveBeenCalled();
  });

  it('saves season coverage with no additional price and no duplicate registration form', async () => {
    (seasonsStore as Writable<any[]>).set([{ id: 'fall', name: 'Fall season', teamId: 'team-1', status: 'active' }]);
    backendMocks.createEventSeries.mockResolvedValue({ id: 'series', eventIds: ['event-2'] });
    render(TestedCreateEventForm);
    await completeRequiredEventSchedule();
    await completeEventDetails();
    await fireEvent.input(screen.getByLabelText('Registration price'), { target: { value: '125' } });
    await fireEvent.change(screen.getByLabelText('Season'), { target: { value: 'fall' } });
    expect(screen.queryByLabelText('Registration price')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Review schedule' }));
    expect(screen.getByRole('article', { name: 'Schedule preview' })).toHaveTextContent('Included with Fall season');
    await fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(backendMocks.createEventSeries).toHaveBeenCalledTimes(1));
    expect(backendMocks.createEventSeries.mock.calls[0][1]).toMatchObject({ seasonId: 'fall', seasonCoverage: true, priceCents: 0, registrationFormId: null, paymentTerms: { mode: 'pay_in_full', installmentCount: 1 } });
    (seasonsStore as Writable<any[]>).set([]);
  });

  it('creates an easy-registration event without a saved form and preserves the choice when editing', async () => {
    backendMocks.createEventSeries.mockResolvedValue({ id: 'easy-series', eventIds: ['easy-event'] });
    const created = render(TestedCreateEventForm);
    await completeRequiredEventSchedule();
    await fireEvent.click(screen.getByRole('button', { name: 'Next: Name' }));
    expect(screen.getByText('Entire program', { selector: 'span' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add to team' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: 'Team' })).toBeNull();
    expect(screen.queryByLabelText('Activity label')).toBeNull();
    await fireEvent.input(screen.getByLabelText('Activity name'), { target: { value: 'Summer practice' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Next: Details' }));
    await fireEvent.click(screen.getByRole('radio', { name: 'Easy registration' }));
    expect(screen.queryByRole('combobox', { name: 'Registration form' })).toBeNull();
    await fireEvent.input(screen.getByLabelText('Registration price'), { target: { value: '35' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Review schedule' }));
    expect(screen.getByRole('article', { name: 'Schedule preview' })).toHaveTextContent('Easy registration');
    await fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(backendMocks.createEventSeries).toHaveBeenCalledTimes(1));
    expect(backendMocks.createEventSeries.mock.calls[0][1]).toMatchObject({ teamId: null, registrationMethod: 'easy', registrationFormId: null, priceCents: 3500 });
    created.unmount();
    render(TestedEditEventModal, { event: { ...openingPractice, registrationMethod: 'easy', priceCents: 0 } });
    await fireEvent.click(screen.getByRole('button', { name: 'Edit registration method' }));
    expect(screen.getByRole('radio', { name: 'Easy registration' })).toBeChecked();
  });

  it('can save a program-wide draft when opened from a team', async () => {
    backendMocks.createEventSeries.mockResolvedValue({ id: 'program-series', eventIds: ['program-event'] });
    render(TestedCreateEventForm, { teamId: 'team-1' });
    await completeRequiredEventSchedule();
    await fireEvent.click(screen.getByRole('button', { name: 'Next: Name' }));
    const teams = screen.getByRole('combobox', { name: 'Team' });
    expect(teams).toHaveValue('team-1');
    await fireEvent.change(teams, { target: { value: '' } });
    await fireEvent.input(screen.getByLabelText('Activity name'), { target: { value: 'Open gym' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Next: Details' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Review schedule' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(backendMocks.createEventSeries.mock.calls[0][1].teamId).toBeNull();
  });

  it('creates drafts with the exact backend contract and no rejected publishAt field', async () => {
    backendMocks.uploadImageAsset.mockResolvedValue({
      reservationId: `image_upload_${'a'.repeat(40)}`,
    });
    backendMocks.publishImageAsset.mockResolvedValue({ status: 'draft' });
    backendMocks.createEventSeries.mockResolvedValue({
      success: true,
      id: 'series-2',
      eventIds: ['event-2'],
    });
    render(TestedCreateEventForm);

    await completeRequiredEventSchedule();
    await completeEventDetails();
    const coverFile = new File(['image-bytes'], 'summer-practice.png', {
      type: 'image/png',
    });
    await fireEvent.change(screen.getByLabelText('Cover image'), {
      target: { files: [coverFile] },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review schedule' }));
    await fireEvent.click(
      screen.getByRole('button', { name: 'Save draft' }),
    );

    await waitFor(() => {
      expect(backendMocks.createEventSeries).toHaveBeenCalledTimes(1);
    });
    const [tenantId, data, reason, operationKey] =
      backendMocks.createEventSeries.mock.calls[0];
    expect(tenantId).toBe('tenant-a');
    expect(data).toMatchObject({
      teamId: 'team-1',
      title: 'Summer practice',
      type: 'Other',
      publishMode: 'draft',
      imageReservationId: `image_upload_${'a'.repeat(40)}`,
    });
    expect(data.occurrences).toHaveLength(1);
    expect(data).not.toHaveProperty('publishAt');
    expect(reason).toBe('Event drafts created from CRM.');
    expect(operationKey).toContain('event-series-create:');
    expect(backendMocks.uploadImageAsset).toHaveBeenCalledWith(
      'tenant-a',
      coverFile,
      'event-cover',
      expect.stringContaining('event-cover-upload:'),
    );
    expect(backendMocks.publishImageAsset).toHaveBeenCalledWith(
      'tenant-a',
      `image_upload_${'a'.repeat(40)}`,
      'event',
      ['event-2'],
      'Bind the verified event cover to the created event series.',
      expect.stringMatching(/^event-cover-upload:.*:publish$/),
    );
  });

  it('shows the Events CSV import control and creates an audited draft', async () => {
    backendMocks.createEventSeries.mockResolvedValue({
      success: true,
      id: 'series-import-1',
      eventIds: ['event-import-1'],
    });
    render(TestedEventScheduler);
    if (screen.queryByRole('button', { name: /^Drafts [1-9]/ })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));

    await fireEvent.click(screen.getByRole('button', { name: 'Schedule tools' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Import CSV' }));
    expect(screen.getByRole('heading', { name: 'CSV requirements' })).toBeVisible();
    const input = screen.getByLabelText('Choose CSV');
    expect(input).toHaveAttribute('accept', '.csv,text/csv');
    const file = new File([
      'title,date,start_time,end_time,team,type,location\n'
      + 'Tryouts,2030-08-20,18:00,19:00,team-1,Tryout,Main Gym\n',
    ], 'tryouts.csv', { type: 'text/csv' });
    // jsdom's File does not implement the browser File.text() API used by the
    // import path, so supply the native-browser equivalent for this test.
    Object.defineProperty(file, 'text', {
      value: async () =>
        'title,date,start_time,end_time,team,type,location\n'
        + 'Tryouts,2030-08-20,18:00,19:00,team-1,Tryout,Main Gym\n',
    });
    await fireEvent.change(input, { target: { files: [file] } });

    expect(backendMocks.createEventSeries).not.toHaveBeenCalled();
    expect(await screen.findByText('1 valid · 0 rejected · 0 created')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Import 1 draft' }));

    await waitFor(() => {
      expect(backendMocks.createEventSeries).toHaveBeenCalledTimes(1);
    });
    expect(backendMocks.createEventSeries).toHaveBeenCalledWith(
      'tenant-a',
      expect.objectContaining({
        title: 'Tryouts',
        teamId: 'team-1',
        type: 'Tryout',
        location: 'Main Gym',
        publishMode: 'draft',
        occurrences: [expect.objectContaining({
          dateKey: '2030-08-20',
          startTime: '18:00',
          endTime: '19:00',
        })],
      }),
      'Import event draft from CSV line 2.',
      expect.stringMatching(/^crm-event-csv-import:.*:2$/),
    );
    expect(await screen.findByText('1 event draft imported')).toBeVisible();
  });

  it('creates a shareable registration link only for a live published registration', async () => {
    eventRecords.set([{
      ...openingPractice,
      lifecycleStatus: 'published',
      isVisible: true,
      isRegistrationEnabled: true,
    }]);
    registrationOutreachMocks.createShareableLink.mockResolvedValue({
      url: 'https://sports-team-apps.web.app/register?token=opaque-registration-token',
      expiresAt: '2030-08-10T18:00:00.000Z',
    });
    render(TestedEventScheduler);
    if (screen.queryByRole('button', { name: /^Drafts [1-9]/ })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));

    await openEventDetails();
    await fireEvent.click(screen.getByRole('button', {
      name: 'Share Link',
    }));

    await waitFor(() => {
      expect(registrationOutreachMocks.createShareableLink).toHaveBeenCalledWith({
        tenantId: 'tenant-a',
        eventId: 'event-1',
        idempotencyKey: expect.stringMatching(/^event-shareable-registration-link:/),
      });
    });
    expect(screen.getByLabelText('Shareable registration link for Opening practice'))
      .toHaveValue('https://sports-team-apps.web.app/register?token=opaque-registration-token');
    expect(screen.getAllByRole('button', { name: 'Copy link' })[0]).toBeEnabled();
  });

  it('does not offer a shareable link before registration is published and live', async () => {
    render(TestedEventScheduler);
    if (screen.queryByRole('button', { name: /^Drafts [1-9]/ })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));

    await openEventDetails();

    expect(screen.queryByRole('button', { name: 'Share Link' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Review & publish' })).toBeVisible();
  });

  it('locks create controls and invalidates the response when tenant scope changes', async () => {
    const pending = deferred<void>();
    backendMocks.createEventSeries.mockReturnValue(pending.promise);
    render(TestedCreateEventForm);

    await completeRequiredEventSchedule();
    await completeEventDetails();
    await fireEvent.click(screen.getByRole('button', { name: 'Review schedule' }));
    await fireEvent.click(
      screen.getByRole('button', { name: 'Save draft' }),
    );

    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(screen.queryByText('Reason for change')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();

    await act(async () => {
      tenants.set('tenant-b');
      pending.resolve();
      await pending.promise;
    });
    expect(await screen.findByText(
      'The organization or schedule changed while saving. Review the form and try again.',
    )).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Success!' })).toBeNull();
  });

  it('blocks duplicate time slots before creating event occurrences', async () => {
    render(TestedCreateEventForm);
    await completeRequiredEventSchedule();
    await fireEvent.click(
      screen.getByRole('button', { name: 'Add time slot' }),
    );
    await fireEvent.click(screen.getByRole('button', { name: 'Next: Name' }));

    expect(await screen.findByText(
      'Choose dates and valid, non-overlapping times for up to 200 sessions.',
    )).toBeVisible();
    expect(backendMocks.createEventSeries).not.toHaveBeenCalled();
  });

  it('duplicates with the original end time, locks controls, and submits only once', async () => {
    const pending = deferred<void>();
    backendMocks.duplicateEvent.mockReturnValue(pending.promise);
    const start = new Date();
    start.setHours(16, 0, 0, 0);
    const end = new Date(start);
    end.setHours(17, 30, 0, 0);
    render(TestedDuplicateEventModal, {
      isOpen: true,
      event: {
        id: 'event-1',
        title: 'Opening practice',
        dateObj: start,
        endDateObj: end,
        dateKey: '1999-01-01',
        time: '4:00 PM',
        teamId: 'team-1',
      },
    });

    expect(screen.getByText('4:00 PM - 5:30 PM')).toBeVisible();
    await fireEvent.click(
      screen.getByRole('button', { name: 'Select specific days' }),
    );
    const selected = new Date();
    selected.setDate(Math.min(selected.getDate() + 1, 28));
    await fireEvent.click(
      screen.getByRole('button', { name: calendarLabel(selected) }),
    );
    const save = screen.getByRole('button', { name: 'Add dates' });
    await fireEvent.click(save);
    await fireEvent.click(save);

    expect(backendMocks.duplicateEvent).toHaveBeenCalledTimes(1);
    expect(backendMocks.duplicateEvent).toHaveBeenCalledWith(
      'tenant-a',
      'event-1',
      [
        expect.objectContaining({
          startTime: '16:00',
          endTime: '17:30',
        }),
      ],
      'Event dates added from CRM.',
      expect.stringContaining('event-duplicate:'),
    );
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.queryByText('Reason for change')).not.toBeInTheDocument();

    pending.resolve();
    await pending.promise;
  });

  it('opens the shared date tools from Edit and adds dates without changing the original', async () => {
    backendMocks.duplicateEvent.mockResolvedValue({ updatedCount: 1 });
    render(TestedEventScheduler);
    await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    await openEventDetails();
    expect(screen.queryByRole('button', { name: 'Add dates' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await fireEvent.click(within(screen.getByRole('dialog', { name: 'Edit schedule' })).getByRole('button', { name: 'Add dates' }));
    const dates = within(screen.getByRole('dialog', { name: 'Add dates' }));
    expect(dates.queryByText(/created as drafts/i)).toBeNull();
    await fireEvent.click(dates.getByRole('button', { name: 'Select specific days' }));
    const today = new Date();
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() < 15 ? 20 : 5);
    await fireEvent.click(dates.getByRole('button', { name: calendarLabel(date) }));
    await fireEvent.click(dates.getByRole('button', { name: 'Add dates' }));
    await waitFor(() => expect(backendMocks.duplicateEvent).toHaveBeenCalledTimes(1));
    expect(backendMocks.duplicateEvent).toHaveBeenCalledWith('tenant-a', 'event-1', expect.any(Array), expect.any(String), expect.any(String));
    expect(backendMocks.updateEvent).not.toHaveBeenCalled();
    expect(await screen.findByRole('dialog', { name: 'Edit schedule' })).toBeVisible();
  });

  it('masks edit failures and reuses the unchanged retry identity', async () => {
    backendMocks.updateEvent
      .mockRejectedValueOnce(new BackendApiError({
        message: 'raw event datastore failure',
        status: 503,
        code: 'event_write_failed',
        requestId: 'event-request-8',
      }))
      .mockResolvedValueOnce(undefined);
    render(TestedEditEventModal, {
      event: {
        id: 'event-1',
        title: 'Opening practice',
        dateObj: new Date('2030-08-10T16:00:00.000Z'),
        endDateObj: new Date('2030-08-10T18:00:00.000Z'),
        location: 'Field One',
        teamId: 'team-1',
        lifecycleStatus: 'draft',
      },
      teams: { 'team-1': 'Tigers' },
    });
    await fireEvent.click(
      screen.getByRole('button', { name: 'Save changes' }),
    );

    const failure = await screen.findByText('The schedule could not be updated.');
    expect(failure).not.toHaveTextContent('event-request-8');
    expect(failure).not.toHaveTextContent('raw event datastore failure');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Retry save' }),
    );
    await waitFor(() => {
      expect(backendMocks.updateEvent).toHaveBeenCalledTimes(2);
    });
    expect(backendMocks.updateEvent.mock.calls[1][4])
      .toBe(backendMocks.updateEvent.mock.calls[0][4]);
  });

  it('requires deliberate confirmation before the full editor publishes', async () => {
    backendMocks.updateEvent.mockResolvedValue({
      success: true,
      idempotentReplay: false,
      operationId: 'operation-publish-1',
      requestId: 'request-publish-1',
      id: 'event-1',
      updatedCount: 1,
    });
    render(TestedEditEventModal, {
      event: {
        id: 'event-1',
        title: 'Opening practice',
        dateObj: new Date('2030-08-10T16:00:00.000Z'),
        endDateObj: new Date('2030-08-10T18:00:00.000Z'),
        location: 'Field One',
        teamId: 'team-1',
        lifecycleStatus: 'draft',
      },
      teams: { 'team-1': 'Tigers' },
    });

    await fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'published' },
    });
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();
    expect(screen.getByText(
      'Publishing makes this schedule visible to its configured audience.',
    )).toBeVisible();

    await fireEvent.input(screen.getByLabelText(/Type PUBLISH EVENT/), {
      target: { value: 'PUBLISH EVENT' },
    });
    expect(save).toBeEnabled();
    await fireEvent.click(save);

    await waitFor(() => {
      expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1);
    });
    expect(backendMocks.updateEvent).toHaveBeenCalledWith(
      'tenant-a',
      'event-1',
      expect.objectContaining({ lifecycleStatus: 'published' }),
      'Event updated from CRM.',
      expect.stringContaining('event-update:'),
    );
  });

  it('keeps missing schedule fields blank and refuses guessed dates or times', async () => {
    render(TestedEditEventModal, {
      event: {
        id: 'event-1',
        title: 'Incomplete event',
        location: '',
        teamId: 'team-1',
        lifecycleStatus: 'draft',
      },
      teams: { 'team-1': 'Tigers' },
    });
    expect(screen.getByLabelText('Date *')).toHaveValue('');
    expect(screen.getByLabelText('Start time *')).toHaveValue('');
    expect(screen.getByLabelText('End time *')).toHaveValue('');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Save changes' }),
    );
    expect(await screen.findByText(
      'Enter a name, date, and times.',
    )).toBeVisible();
    expect(backendMocks.updateEvent).not.toHaveBeenCalled();
  });

  it('keeps expanded inspection read-only and invalidates canonical edits on scope change', async () => {
    const pending = deferred<void>();
    backendMocks.updateEvent.mockReturnValue(pending.promise);
    render(TestedEventScheduler);
    if (screen.queryByRole('button', { name: /^Drafts [1-9]/ })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    await openEventDetails();

    expect(screen.getByRole('region', { name: 'Opening practice details' })).toBeVisible();
    expect(screen.queryByLabelText('Name *')).toBeNull();
    const eventCard = screen.getByRole('heading', { name: 'Opening practice' }).closest('article')!;
    expect(within(eventCard).getByText('Tigers')).toBeVisible();
    await fireEvent.click(within(eventCard).getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('dialog', { name: 'Edit schedule' })).toBeVisible();
    await fireEvent.click(
      screen.getByRole('button', { name: 'Save changes' }),
    );

    expect(
      screen.getByRole('button', { name: 'Saving...' }),
    ).toBeDisabled();
    expect(screen.getByLabelText('Name *')).toBeDisabled();

    await act(async () => {
      tenants.set('tenant-b');
      pending.resolve();
      await pending.promise;
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The organization or schedule changed while saving.',
    );
    expect(screen.queryByRole('button', { name: 'Saved!' })).toBeNull();
  });

  it('omits identifier-less events and reports the malformed record', async () => {
    eventRecords.set([
      { ...openingPractice, id: '' },
      openingPractice,
    ]);
    render(TestedEventScheduler, { activeTeam: {} });
    await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    expect(screen.getByText(
      '1 malformed event record was omitted because no stable identifier was available.',
    )).toBeVisible();
    expect(screen.getByText('Opening practice')).toBeVisible();
  });

  it('blocks a series update when the loaded event projection is truncated', async () => {
    eventRecords.set([
      { ...openingPractice, isMultiDateSeries: true },
    ]);
    eventScope.set({ ...healthyScope, truncated: true });
    render(TestedEventScheduler);
    if (screen.queryByRole('button', { name: /^Drafts [1-9]/ })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await fireEvent.click(
      screen.getByRole('checkbox', {
        name: /Apply to all dates/,
      }),
    );
    await fireEvent.click(
      screen.getByRole('button', { name: 'Save changes' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Series updates require all sessions to be loaded, up to 400.',
    );
    expect(backendMocks.updateEvent).not.toHaveBeenCalled();
  });

  it('marks the registrant modal incomplete instead of claiming an exact count', async () => {
    registrationScope.set({ ...healthyScope, truncated: true });
    render(TestedEventScheduler);
    if (screen.queryByRole('button', { name: /^Drafts [1-9]/ })) await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    await fireEvent.click(
      screen.getByRole('button', {
        name: 'View loaded registrants for Opening practice; participant list is limited',
      }),
    );
    expect(screen.getByRole('dialog', {
      name: 'Event Registrants',
    })).toBeVisible();
    expect(screen.getByText(
      'The registration projection is truncated. This loaded list is not a complete event roster.',
    )).toBeVisible();
    expect(screen.getByText('Opening practice • Count unavailable')).toBeVisible();
  });

  it('offers only open registration forms in event creation', async () => {
    formMocks.records = [{ id: 'open-form', title: 'Open form', rawStatus: 'active' }, { id: 'closed-form', title: 'Closed form', rawStatus: 'archived' }];
    render(TestedCreateEventForm);await completeRequiredEventSchedule();await completeEventDetails();
    expect(screen.getByRole('option', { name: 'Open form' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Closed form' })).toBeNull();
  });
  it('creates a reusable form inside an event, selects it and includes its id in the event draft', async () => {
    backendMocks.createRegistrationForm.mockResolvedValue({ id: 'inline-form' });
    backendMocks.createEventSeries.mockResolvedValue({ id: 'new-series', eventIds: ['new-event'] });
    render(TestedCreateEventForm);await completeRequiredEventSchedule();await completeEventDetails();
    await fireEvent.change(screen.getByRole('combobox', { name: 'Registration form' }), { target: { value: 'CREATE_NEW' } });
    await fireEvent.input(screen.getByLabelText('Form name'), { target: { value: 'Reusable summer form' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Next: Contacts' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(screen.getByRole('heading', { name: 'Summer practice' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Save form' }));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Registration form' })).toHaveValue('inline-form'));
    expect(screen.getAllByRole('option', { name: 'Reusable summer form' })).toHaveLength(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Review schedule' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(backendMocks.createEventSeries.mock.calls[0][1].registrationFormId).toBe('inline-form');
  });
  it('starts with three neutral patterns and leaves recurrence days unselected', async () => {
    render(TestedCreateEventForm);
    expect(screen.getByRole('heading', { name: 'How often?' })).toBeVisible();
    expect(screen.queryByLabelText('Activity name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose dates' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Repeats' }));
    for (const day of ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']) expect(screen.getByRole('button', { name: day })).toHaveAttribute('aria-pressed','false');
    expect(screen.getByLabelText('Start date')).toHaveValue('');
    await fireEvent.input(screen.getByLabelText('Start date'), { target: { value: '2030-08-20' } });
    await fireEvent.input(screen.getByLabelText('End date'), { target: { value: '2030-08-31' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Tuesday' }));
    await fireEvent.input(screen.getByLabelText('Start time'), { target: { value: '17:00' } });
    await fireEvent.input(screen.getByLabelText('End time'), { target: { value: '18:00' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Next: Name' }));
    expect(screen.getByLabelText('Activity name')).toHaveValue('');
    expect(screen.getByText(/2 dates/)).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit schedule' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Choose dates' }));
    expect(screen.getByText('Selected dates (0)')).toBeVisible();
  });

  it('saves chosen dates with a freeform name and date-specific title, location and times', async () => {
    backendMocks.createEventSeries.mockResolvedValue({ id: 'chosen-series', eventIds: ['first','second'] });
    render(TestedCreateEventForm);
    await fireEvent.click(screen.getByRole('button', { name: 'Choose dates' }));
    const today = new Date();
    for (const day of [10,12]) {
      const date = new Date(today.getFullYear(),today.getMonth(),day);
      await fireEvent.click(screen.getByRole('button', { name: date.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}) }));
    }
    await fireEvent.input(screen.getByLabelText('Start time'), { target: { value: '17:00' } });
    await fireEvent.input(screen.getByLabelText('End time'), { target: { value: '18:00' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Next: Name' }));
    await fireEvent.input(screen.getByLabelText('Activity name'), { target: { value: 'Open studio' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Add to team' }));
    await fireEvent.change(screen.getByLabelText('Team'), { target: { value: 'team-1' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Next: Details' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Review schedule' }));
    await fireEvent.click(screen.getAllByRole('button', { name: /^Edit .* only$/ })[1]);
    await fireEvent.input(screen.getByLabelText('Name for this date'), { target: { value: 'Open studio — guest instructor' } });
    await fireEvent.input(screen.getByLabelText('Start time for this date'), { target: { value: '18:00' } });
    await fireEvent.input(screen.getByLabelText('End time for this date'), { target: { value: '19:00' } });
    await fireEvent.input(screen.getByLabelText('Location for this date'), { target: { value: 'Studio B' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(backendMocks.createEventSeries).toHaveBeenCalledTimes(1));
    const data=backendMocks.createEventSeries.mock.calls[0][1];
    expect(data.title).toBe('Open studio');
    expect(data.type).toBe('Other');
    expect(data.occurrences).toHaveLength(2);
    expect(data.occurrences[0]).not.toHaveProperty('title');
    expect(data.occurrences[1]).toMatchObject({title:'Open studio — guest instructor',location:'Studio B',startTime:'18:00',endTime:'19:00'});
  });

  it('combines a season repeat rule with manual dates in Add to Schedule', async () => {
    (seasonsStore as Writable<any[]>).set([{ id: 'fall', name: 'Fall session', startDate: '2030-08-10', endDate: '2030-08-23' }]);
    render(TestedCreateEventForm);
    await fireEvent.click(screen.getByRole('button', { name: 'Choose dates' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Repeat rule' }));
    await fireEvent.change(screen.getByLabelText('Pattern'), { target: { value: 'season' } });
    await fireEvent.change(screen.getByLabelText('Season'), { target: { value: 'fall' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Saturday' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Apply rule' }));
    expect(screen.getByText('Selected dates (2)')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Select specific days' }));
    await fireEvent.click(screen.getByRole('button', { name: 'August 11, 2030' }));
    expect(screen.getByText('Selected dates (3)')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Remove Aug 10, 2030' }));
    expect(screen.getByText('Selected dates (2)')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Clear selected' }));
    expect(screen.getByText('Selected dates (0)')).toBeVisible();
  });

});
