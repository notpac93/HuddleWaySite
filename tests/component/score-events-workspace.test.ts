import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/api/backendClient', () => ({ backendClient: { request } }));

import Workspace from '../../src/components/crm/live-scores/ScoreEventsWorkspace.svelte';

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
  request.mockReset().mockImplementation(routeList);
  sessionStorage.clear();
  // jsdom omits the browser's top-layer dialog methods.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});

describe('Event results', () => {
  it('creates an event with multiple divisions from an empty workspace', async () => {
    request.mockImplementation((route) => route === base + '/mutations'
      ? Promise.resolve({ eventId: 'new-event', withdrawn: 0 })
      : Promise.resolve({ events: [], teams: [] }));
    render(Workspace, { tenantId: 'tenant-a', scope: 'owner:tenant-a' });
    await waitFor(() => expect(screen.queryByText('Loading scoring events…')).toBeNull());
    expect(screen.queryByText('No scoring events yet.')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: '+ New event' }));
    const dialog = within(screen.getByRole('dialog'));
    await fireEvent.input(dialog.getByLabelText('Event name'), { target: { value: 'Spring Open' } });
    await fireEvent.input(dialog.getByLabelText('Division 1'), { target: { value: 'Junior' } });
    await fireEvent.input(dialog.getByLabelText('Division 2'), { target: { value: 'Senior' } });
    await fireEvent.click(dialog.getByRole('button', { name: 'Create event' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith(base + '/mutations', {
      method: 'POST', body: expect.objectContaining({ action: 'event.add', name: 'Spring Open', divisions: ['Junior', 'Senior'] }),
    }));
  });

  it('shows zero, submits the withdrawal count and leaves the team in the directory', async () => {
    request.mockImplementation((route) => route === base + '/mutations'
      ? Promise.resolve({ eventId: event.id, withdrawn: 1 })
      : routeList(route));
    render(Workspace, { tenantId: 'tenant-a', scope: 'owner:tenant-a' });
    expect(await screen.findByRole('cell', { name: '0' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Delete team Circuit Breakers' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/withdraws 1 published score/)).toBeVisible();
    expect(dialog.getByText(/stays in the program’s Teams directory/)).toBeVisible();
    await fireEvent.click(dialog.getByRole('button', { name: 'Delete team' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith(base + '/mutations', {
      method: 'POST',
      body: expect.objectContaining({
        tenantId: 'tenant-a', eventId: event.id, revision: 4, action: 'team.remove',
        divisionId: 'division-1', teamId: 'membership-1', withdrawn: 1, operationId: expect.any(String),
      }),
    }));
  });

  it('lets the owner explicitly create a directory team and attach it to a division', async () => {
    request.mockImplementation((route) => route === base + '/mutations'
      ? Promise.resolve({ eventId: event.id, createdId: 'new-membership', withdrawn: 0 })
      : routeList(route));
    render(Workspace, { tenantId: 'tenant-a', scope: 'owner:tenant-a' });
    await fireEvent.click(await screen.findByRole('button', { name: '+ Add team' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('option', { name: 'Robo Hawks' })).toBeVisible();
    expect(dialog.queryByRole('option', { name: 'Circuit Breakers' })).toBeNull();
    await fireEvent.click(dialog.getByRole('button', { name: 'Create team' }));
    await fireEvent.input(dialog.getByLabelText('Team name'), { target: { value: 'Byte Builders' } });
    await fireEvent.click(dialog.getByRole('button', { name: 'Add team' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith(base + '/mutations', {
      method: 'POST', body: expect.objectContaining({ action: 'team.add', name: 'Byte Builders', divisionId: 'division-1' }),
    }));
  });

  it('moves an existing team into the division being managed and keeps its scores', async () => {
    const source = event.divisions[0];
    const destination = { id: 'division-2', name: 'Elementary', teams: [] };
    const current = { ...event, divisions: [source, destination] };
    const updated = { ...current, revision: 5, divisions: [{ ...source, teams: [] }, { ...destination, teams: source.teams }] };
    let moved = false;
    request.mockImplementation((route) => {
      if (route === base + '/mutations') {
        moved = true;
        return Promise.resolve({ eventId: event.id, withdrawn: 0 });
      }
      return Promise.resolve({ events: [moved ? updated : current], teams: directory });
    });
    render(Workspace, { tenantId: 'tenant-a', scope: 'owner:tenant-a' });
    await fireEvent.click(await screen.findByRole('button', { name: 'Manage teams in Elementary' }));
    const view = within(screen.getByRole('region', { name: 'Manage division teams' }));
    expect(view.queryByRole('region', { name: 'Teams in Middle School' })).toBeNull();
    await fireEvent.click(view.getByRole('button', { name: 'Move team here' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Move a team to Elementary' }));
    await fireEvent.change(dialog.getByLabelText('Team to move'), { target: { value: 'membership-1' } });
    await fireEvent.click(dialog.getByRole('button', { name: 'Move team' }));
    expect(await view.findByRole('row', { name: /Obstacle Course 0/ })).toBeVisible();
    expect(request).toHaveBeenCalledWith(base + '/mutations', {
      method: 'POST', body: expect.objectContaining({ action: 'team.move', divisionId: source.id,
        teamId: 'membership-1', destinationDivisionId: destination.id, revision: 4 }),
    });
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
    render(Workspace, { tenantId: 'tenant-a', scope: 'owner:tenant-a', showImport: true });
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('link', { name: 'Download CSV template' })).toHaveAttribute('download', 'live-scores-template.csv');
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
