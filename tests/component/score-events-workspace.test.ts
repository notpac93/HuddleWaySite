import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
const native = vi.hoisted(() => ({ active: false }));
vi.mock('../../src/lib/api/backendClient', () => ({ backendClient: { request } }));
vi.mock('../../src/lib/crm/nativeWorkspaceContext', () => ({
  get isNativeWorkspace() { return native.active; },
}));

import Import from '../../src/components/crm/live-scores/ScoreEventImport.svelte';

const event = {
  id: 'event-1', name: 'State Tech Games', revision: 4,
  divisions: [{
    id: 'division-1', name: 'Middle School',
    teams: [{
      id: 'membership-1', directoryId: 'team-1', name: 'Circuit Breakers',
      challenges: [{ id: 'challenge-1', name: 'Obstacle Course', score: 0 }],
    }],
  }],
};
const directory = [{ id: 'team-1', name: 'Circuit Breakers' }, { id: 'team-2', name: 'Robo Hawks' }];
const base = '/admin/score-events';

function routeList(route: string) {
  if (route === base) return Promise.resolve({ events: [event], teams: directory });
  throw new Error('Unexpected route ' + route);
}

beforeEach(() => {
  native.active = false;
  request.mockReset().mockImplementation(routeList);
  sessionStorage.clear();
  // jsdom omits the browser's top-layer dialog methods.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});

describe('Event results', () => {
  it('uses HTTPS navigation for the template inside the native workspace', () => {
    native.active = true;
    render(Import, { tenantId: 'tenant-a', scope: 'owner:tenant-a', onClose: vi.fn(), onPublished: vi.fn() });
    const link = screen.getByRole('link', { name: 'Download CSV template' });
    expect(link).toHaveAttribute('href', expect.stringMatching(/\/public\/live-scores-template\.csv$/));
    expect(link).not.toHaveAttribute('download');
  });

  it('shows a CSV review, waits for confirmation, and resumes after an interrupted apply', async () => {
    const rows = [{ line: 2, event: event.name, division: 'Middle School', team: 'Robo Hawks', challenge: 'Obstacle Course', score: 120, effects: ['Create directory team', 'Add score 120'] }];
    const partial = { completedTeams: 1, completedEvents: 0, totalTeams: 1, totalEvents: 1, done: false };
    const done = { ...partial, completedEvents: 1, done: true };
    const apply = vi.fn().mockResolvedValueOnce(partial).mockRejectedValueOnce(new Error('Temporary failure')).mockResolvedValueOnce(done);
    request.mockImplementation((route) => {
      if (route === base + '/imports/preview') return Promise.resolve({ id: 'import-1', rows, errors: [], progress: { ...partial, completedTeams: 0 } });
      if (route === base + '/imports/import-1/apply') return apply();
      return routeList(route);
    });
    render(Import, { tenantId: 'tenant-a', scope: 'owner:tenant-a', onClose: vi.fn(), onPublished: vi.fn() });
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('link', { name: 'Download CSV template' })).toHaveAttribute('download', 'live-scores-template.csv');
    expect(dialog.getByRole('link', { name: 'Download CSV template' })).toHaveAttribute('href', '/live-scores-template.csv');
    const file = new File([''], 'results.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', {
      value: async () => 'Event Name,Division Name,Team Name,Challenge Name,Score\nState Tech Games,Middle School,Robo Hawks,Obstacle Course,120',
    });
    await fireEvent.change(dialog.getByLabelText('CSV file'), { target: { files: [file] } });
    expect(await dialog.findByText('Create directory team')).toBeVisible();
    expect(apply).not.toHaveBeenCalled();
    await fireEvent.click(dialog.getByRole('button', { name: 'Publish final scores' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Temporary failure');
    expect(dialog.getByRole('status')).toHaveTextContent('1 of 1 directory teams created');
    await fireEvent.click(dialog.getByRole('button', { name: 'Publish final scores' }));
    expect(await dialog.findByText('Final scores published.')).toBeVisible();
    expect(apply).toHaveBeenCalledTimes(3);
    expect(sessionStorage.length).toBe(0);
  });
});
