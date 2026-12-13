import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { beforeEach, expect, it, vi } from 'vitest';
import ScoreTeamPlayers from '../../src/components/crm/live-scores/ScoreTeamPlayers.svelte';
import { tenantIdStore } from '../../src/lib/authStore';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/api/backendClient', () => ({ backendClient: { request } }));
vi.mock('../../src/lib/authStore', async () => {
  const { writable } = await import('svelte/store');
  return { tenantIdStore: writable('tenant-a') };
});

beforeEach(() => { tenantIdStore.set('tenant-a'); request.mockReset(); });

it('focuses pinned search, searches all pages with matching-team results first, and highlights the exact linked player', async () => {
  request.mockResolvedValueOnce({ tenantId:'tenant-a', next:null, players:[] })
  .mockResolvedValueOnce({ tenantId:'tenant-a', next:'second', players:[
    {registrationId:'other', participantId:'two', name:'Maya Brooks', displayName:'Maya B.', teamNames:['Hawks']},
    {registrationId:'extra', participantId:'three', name:'Aiden Mills', displayName:'Aiden M.', teamNames:['Eagles Blue']},
  ] }).mockResolvedValueOnce({ tenantId:'tenant-a', next:null, players:[
    {registrationId:'preferred', participantId:'one', name:'Maya Brooks', displayName:'Maya B.', teamNames:['  EAGLES  BLUE ']},
  ] });
  const onChange = vi.fn();
  const props = { players: [], team:'Eagles Blue', onChange };
  const { rerender } = render(ScoreTeamPlayers, props);
  await fireEvent.click(screen.getByRole('button', { name:'Add player' }));
  const dialog = within(screen.getByRole('dialog', { name:'Link player' }));
  const input = dialog.getByRole('searchbox', { name:'Search roster' });
  expect(input).toHaveFocus();
  await fireEvent.input(input, { target:{ value:'maya bro' } });
  expect(await dialog.findByRole('heading', { name:'Suggested' })).toBeVisible();
  expect(dialog.queryByText('Aiden Mills')).not.toBeInTheDocument();
  const matches = dialog.getAllByRole('button', { name:/Maya Brooks/ });
  expect(matches.map(item => item.textContent)).toEqual([expect.stringMatching(/EAGLES/), expect.stringMatching(/Hawks/)]);
  expect(request).toHaveBeenCalledWith('/admin/live-score-roster/players', { query:{ tenantId:'tenant-a', after:'second' } });
  expect(request.mock.calls[0][1]).toEqual({ query:{ tenantId:'tenant-a', teamName:'Eagles Blue' } });
  await fireEvent.click(matches[0]);
  const players = onChange.mock.calls[0][0];
  expect(players).toEqual([expect.objectContaining({ name:'Maya B.', rosterLink:{ registrationId:'preferred', participantId:'one' } })]);
  await rerender({ ...props, players });
  const marker = screen.getByRole('button', { name:/Linked to roster/ });
  expect(marker.closest('.linked')).toBeVisible();
  expect(screen.queryByRole('dialog', { name:'Link player' })).not.toBeInTheDocument();
});
