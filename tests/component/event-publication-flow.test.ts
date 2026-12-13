import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import type { Component } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const backendMocks = vi.hoisted(() => ({
  updateEvent: vi.fn(),
}));

vi.mock('../../src/lib/api/backendClient', () => ({
  backendClient: backendMocks,
}));

vi.mock('../../src/lib/authStore', async () => {
  const { writable } = await import('svelte/store');
  return {
    tenantIdStore: writable('fixture-tenant'),
    userStore: writable({ uid: 'fixture-owner' }),
  };
});

vi.mock('../../src/lib/services/DataStore', async () => {
  const { writable } = await import('svelte/store');
  const healthyScope = {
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
        isVisible: false,
        isDeleted: false,
        teamId: 'team-1',
        eventSeriesId: 'series-1',
        isMultiDateSeries: false,
      },
    ]),
    registrationsStore: writable([]),
    seasonsStore: writable([]),
    teamsStore: writable([{ id: 'team-1', name: 'Tigers' }]),
    eventsProjectionScope: writable(healthyScope),
    seasonsProjectionScope: writable(healthyScope),
    registrationsProjectionScope: writable(healthyScope),
    teamsProjectionScope: writable(healthyScope),
  };
});

import { get, type Writable } from 'svelte/store';
import { eventsStore } from '../../src/lib/services/DataStore';
import { programProfileStore } from '../../src/lib/crm/programVocabulary';
import EventScheduler from '../../src/components/crm/EventScheduler.svelte';

const TestedEventScheduler = EventScheduler as unknown as Component;

const eventRecords = eventsStore as Writable<any[]>;
const baseline = get(eventRecords);
describe('event publication flow', () => {
  beforeEach(() => { eventRecords.set(baseline); programProfileStore.set({ tenantId: '', profile: null }); });
  it('keeps scoring controls off Schedule and opens the event details before showing actions', async () => {
    render(TestedEventScheduler);
    expect(screen.queryByRole('button', { name: /start scoring/i })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    expect(screen.queryByRole('button', { name: 'Score Opening practice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Open Opening practice' }));
    const details = within(screen.getByRole('region', { name: 'Opening practice details' }));
    expect(details.getByText('Registration form')).toBeVisible();
    expect(details.queryByText('Registered')).toBeNull();
    const actions = within(screen.getByRole('group', { name: 'Event actions' }));
    expect(actions.getByRole('button', { name: 'Edit' })).toBeVisible();
    expect(actions.queryByRole('button', { name: 'Add dates' })).toBeNull();
    expect(actions.getByRole('button', { name: 'Review & publish' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Back to Schedule' }));
    expect(screen.queryByRole('region', { name: 'Opening practice details' })).toBeNull();
  });
  it('shows a yoga empty state without filters and uses class creation wording', async () => {
    eventRecords.set([]);
    programProfileStore.set({ tenantId: 'fixture-tenant', profile: { catalogVersion: 1, profileId: 'yoga', group: 'Class', groups: 'Classes' } });
    render(TestedEventScheduler);
    expect(screen.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add to Schedule' })).toBeVisible();
  });
  it('keeps published items above drafts with secondary filters collapsed', async () => {
    eventRecords.set([{ ...baseline[0], id: 'published', title: 'Published practice', date: '2031-08-10T16:00:00.000Z', lifecycleStatus: 'published' }, ...baseline]);
    render(TestedEventScheduler);
    expect(screen.getAllByRole('article')[0]).toHaveTextContent('Published practice');
    expect(screen.getByLabelText('Status')).not.toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Search and filters' }));
    expect(screen.getByLabelText('Status')).toBeVisible();
  });
  it('shows only the selected day and opens the matching occurrence of a series', async () => {
    eventRecords.set([
      baseline[0],
      { ...baseline[0], id: 'later-occurrence', title: 'Second practice', date: '2030-08-11T16:00:00.000Z', dateKey: '2030-08-11' },
    ]);
    render(TestedEventScheduler);
    await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    const dates = within(screen.getByRole('group', { name: 'Scheduled dates' }));
    const firstDate = dates.getByRole('button', { name: 'Sat, Aug 10' });
    const secondDate = dates.getByRole('button', { name: 'Sun, Aug 11' });
    expect(firstDate).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Open Second practice' })).toBeNull();

    await fireEvent.click(secondDate);
    expect(screen.queryByRole('button', { name: 'Open Opening practice' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Open Second practice' }));
    expect(screen.getByRole('heading', { name: 'Second practice' })).toHaveFocus();
    expect(screen.getByText('View scheduled dates')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Back to Schedule' }));
    expect(screen.getByRole('button', { name: 'Sun, Aug 11' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Open Second practice' })).toHaveFocus();
  });
  it('publishes one repeating event while preserving all nine session transitions', async () => {
    backendMocks.updateEvent.mockReset().mockResolvedValue({ updatedCount: 1 });
    eventRecords.set(Array.from({ length: 9 }, (_, index) => ({ ...baseline[0], id: `date-${index}`, occurrenceCount: 9, isMultiDateSeries: true, date: `2030-08-${String(index + 10).padStart(2, '0')}T16:00:00.000Z` })));
    render(TestedEventScheduler);
    await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Open Opening practice' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Review & publish' }));
    expect(screen.getByRole('heading', { name: 'Review 1 event before publication' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Publish 1 event' }));
    await waitFor(() => expect(backendMocks.updateEvent).toHaveBeenCalledTimes(9));
    expect(await screen.findByText('1 event published.')).toBeVisible();
    backendMocks.updateEvent.mockReset();
  });

  it('requires deliberate confirmation and sends an audited publish transition', async () => {
    backendMocks.updateEvent.mockResolvedValue({
      success: true,
      idempotentReplay: false,
      operationId: 'operation-1',
      requestId: 'request-1',
      id: 'event-1',
      updatedCount: 1,
    });
    render(TestedEventScheduler);

    await fireEvent.click(screen.getByRole('button', { name: /^Drafts/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Open Opening practice' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const editor = screen.getByRole('dialog', { name: 'Edit schedule' });
    await fireEvent.change(within(editor).getByLabelText('Status'), {
      target: { value: 'published' },
    });

    expect(
      screen.getByText(
        'Publishing makes this schedule visible to its configured audience.',
      ),
    ).toBeInTheDocument();
    const save = screen.getByRole('button', {
      name: 'Save changes',
    });
    expect(save).toBeDisabled();

    await fireEvent.input(screen.getByLabelText(/Type PUBLISH EVENT/), {
      target: { value: 'PUBLISH EVENT' },
    });
    expect(save).toBeEnabled();
    await fireEvent.click(save);

    await waitFor(() => {
      expect(backendMocks.updateEvent).toHaveBeenCalledTimes(1);
    });
    expect(backendMocks.updateEvent).toHaveBeenCalledWith(
      'fixture-tenant',
      'event-1',
      expect.objectContaining({
        title: 'Opening practice',
        lifecycleStatus: 'published',
        applyToSeries: false,
      }),
      'Event updated from CRM.',
      expect.stringContaining('event-update:'),
    );
    // A publish-only edit must preserve the stored team scope, not rewrite it.
    expect(backendMocks.updateEvent.mock.calls[0][2]).not.toHaveProperty('teamId');
  });
});
