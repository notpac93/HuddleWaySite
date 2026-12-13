import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { URL as FileURL } from 'node:url';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from 'svelte';
import { get } from 'svelte/store';
const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn() }));
const scoreEventsRequest = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/api/LiveScoresApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../src/lib/api/LiveScoresApi')>(), liveScoresApi: api,
}));
vi.mock('../../src/lib/api/backendClient', () => ({ backendClient: { request: scoreEventsRequest } }));
vi.mock('../../src/lib/authStore', async () => {
  const { writable } = await import('svelte/store');
  return { tenantIdStore: writable('tenant-a'), activeTenantRole: writable('owner'), userStore: writable({ uid: 'user-a' }) };
});
vi.mock('../../src/lib/services/DataStore', async () => {
  const { writable } = await import('svelte/store');
  return { eventsStore: writable([{ id: 'event-1', title: 'U14 basketball' }]) };
});
import Workspace from '../../src/components/crm/LiveScoresWorkspace.svelte';
import { eventsStore } from '../../src/lib/services/DataStore';
import { tenantIdStore, activeTenantRole } from '../../src/lib/authStore';
import type { Writable } from 'svelte/store';
import type { LiveScoreBoard } from '../../src/lib/api/LiveScoresApi';
import { parseScoreEventCsv, scoreEventCsvTemplate } from '../../src/lib/ui/scoreEventCsv';
const tenant = tenantIdStore as Writable<string>;
const role = activeTenantRole as Writable<string>;
async function chooseAdd(dialog: ReturnType<typeof within>, name: string) {
  const trigger = dialog.queryByRole('button', { name: '+ Add' });
  if (trigger) {
    await fireEvent.click(trigger);
    const action = dialog.getByRole('button', { name });
    await fireEvent.pointerDown(action, { pointerType: 'touch' });
    // iOS can move focus off the trigger before it dispatches the tap's click.
    await fireEvent.focusOut(trigger, { relatedTarget: dialog.getByLabelText('Event name') });
    expect(action).toBeVisible();
    await fireEvent.pointerUp(action, { pointerType: 'touch' });
    await fireEvent.click(action);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    return;
  }
  const summary = dialog.getByText(/^\+ Add/);
  await fireEvent.click(summary);
  const details = summary.closest('details');
  if (details) details.open = true;
  await fireEvent.click(dialog.getByRole('button', { name, exact: true }));
}
async function nameAddedItem(dialog: ReturnType<typeof within>, kind: 'Division' | 'Team' | 'Challenge', name: string) {
  await chooseAdd(dialog, `Add ${kind.toLowerCase()}`);
  const form = within(dialog.getByRole('group', { name: `New ${kind.toLowerCase()}` }));
  const field = form.getByRole('textbox', { name: `${kind} name` });
  expect(field).toHaveFocus();
  await fireEvent.input(field, { target: { value: name } });
  await fireEvent.click(form.getByRole('button', { name: 'Done' }));
  expect(dialog.getByRole('button', { name: '+ Add' })).toBeEnabled();
}
async function addGuest(team: ReturnType<typeof within>, name: string) {
  await fireEvent.click(team.getByRole('button', { name: 'Add player' }));
  const picker = within(await screen.findByRole('dialog', { name: 'Link player' }));
  expect(picker.getByRole('searchbox', { name: 'Search roster' })).toHaveFocus();
  await fireEvent.click(picker.getByRole('button', { name: 'Guest player' }));
  const guest = within(screen.getByRole('dialog', { name: 'Guest player' }));
  await fireEvent.input(guest.getByLabelText('Public player name'), { target: { value: name } });
  await fireEvent.click(guest.getByRole('button', { name: 'Add guest' }));
}
function board(values = {}): LiveScoreBoard {
  return { id: 'game-1', tenantId: 'tenant-a', title: 'U14 basketball', names: ['HuddleWay', 'Westside'], scores: [0, 0], display: 'duel', status: 'draft', revision: 0, started: false, ...values };
}
beforeEach(() => { tenant.set('tenant-a'); role.set('owner'); api.list.mockReset().mockResolvedValue([]); api.save.mockReset(); });
afterEach(() => vi.restoreAllMocks());
describe('Live Scores workspace', () => {
  beforeEach(() => { scoreEventsRequest.mockReset().mockResolvedValue({ events: [], teams: [] }); });

  // The end-to-end test requires the parent HuddleWay checkout alongside the website.
  const scoreServerHarness = new FileURL('../../../backend/test/support/score_event_harness.js', import.meta.url);
  it.skipIf(!existsSync(scoreServerHarness))('imports a detailed CSV through the owner UI and publishes only the listed challenge entries', async () => {
    const require = createRequire(import.meta.url);
    const { harness } = require('../../../backend/test/support/score_event_harness.js');
    const server = harness();
    const csv = readFileSync(new FileURL('../fixtures/live-scores-challenges.csv', import.meta.url), 'utf8');
    const template = readFileSync(new FileURL('../../public/live-scores-template.csv', import.meta.url), 'utf8');
    const backendTemplate = await server.request('GET /public/live-scores-template.csv', { actor: null });
    expect(csv.split(/\r?\n/)[0]).toBe(template.trim());
    expect(backendTemplate.data).toBe(scoreEventCsvTemplate);
    expect(template.trim()).toBe(scoreEventCsvTemplate.trim());

    const rows = parseScoreEventCsv(csv);
    const rejected = await server.preview([...rows,
      { ...rows[0], line: 23, challenge: 'robot run' },
      { ...rows[0], line: 24, team: 'Invalid Score Team', score: '1000000' },
    ]);
    expect(rejected.data.id).toBeNull();
    expect(rejected.data.errors).toEqual([
      { line: 23, message: expect.stringContaining('Duplicate challenge') },
      { line: 24, message: expect.stringContaining('0 to 999999') },
    ]);
    expect(server.state.createTeamCalls).toBe(0);

    scoreEventsRequest.mockImplementation(async (path, options) => {
      if (path === '/admin/score-events') return (await server.get()).data;
      if (path === '/admin/score-events/imports/preview') return (await server.preview(options.body.rows)).data;
      const id = path?.match(/^\/admin\/score-events\/imports\/([\w-]+)\/apply$/)?.[1];
      if (!id) throw new Error('Unexpected route ' + path);
      const result = await server.apply(id);
      if (result.status !== 200) throw new Error(result.data.error);
      return result.data;
    });
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };

    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: 'Import CSV' }));
    const dialog = within(await screen.findByRole('dialog'));
    const file = new File([csv], 'live-scores-challenges.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', { value: async () => csv });
    await fireEvent.change(dialog.getByLabelText('CSV file'), { target: { files: [file] } });
    const table = within(await dialog.findByRole('table'));
    expect(table.getAllByRole('columnheader').map(cell => cell.textContent)).toEqual([
      'Row', 'Event Name', 'Division Name', 'Team Name', 'Challenge Name', 'Score', 'Changes',
    ]);
    expect(table.getAllByRole('row')).toHaveLength(22);
    expect(table.getByRole('row', { name: /Elementary Byte Builders, Jr\. No challenge 57/ })).toBeVisible();
    const zero = within(table.getByRole('row', { name: /^3 CSV QA Robotics Invitational Elementary Circuit Cats Robot Run 0/ }));
    expect(zero.getByText('Add team to challenge')).toBeVisible();
    expect(await server.publicResults()).toEqual([]);
    await fireEvent.click(dialog.getByRole('button', { name: 'Publish final scores' }));
    expect(await dialog.findByText('Final scores published.')).toBeVisible();
    await fireEvent.click(dialog.getByRole('button', { name: 'Done' }));

    await fireEvent.click(await screen.findByRole('button', { name: 'CSV QA Robotics Invitational' }));
    const game = await screen.findByRole('article', { name: 'CSV QA Robotics Invitational' });
    const assertChallenge = (name: string, expected: [string, string][]) => {
      const section = within(game).getByRole('region', { name });
      const teams = [...section.querySelectorAll('.score-result-team')].map(node => [
        node.querySelector('.score-team-name')?.textContent, node.querySelector('strong')?.textContent,
      ]);
      expect(teams).toEqual(expected);
    };
    assertChallenge('Robot Run', [['Byte Builders, Jr.', '24'], ['Circuit Cats', '0'], ['Pixel Owls', '—']]);
    assertChallenge('Design Review', [['Byte Builders, Jr.', '18'], ['Pixel Owls', '20']]);
    assertChallenge('Skills Relay', [['Byte Builders, Jr.', '15'], ['Circuit Cats', '11']]);
    assertChallenge('Team scores', [['Byte Builders, Jr.', '57'], ['Scorekeepers', '8']]);
    expect(within(game).getAllByRole('heading').map(heading => heading.textContent)).toEqual([
      'Team scores', 'Challenges', 'Robot Run', 'Design Review', 'Skills Relay',
    ]);
    await fireEvent.click(within(game).getByRole('button', { name: 'Middle School' }));
    assertChallenge('Robot Run', [['Byte Builders, Jr.', '41'], ['Logic Lynx', '39']]);
    assertChallenge('Precision Course', [['Logic Lynx', '22']]);
    expect(within(game).queryByRole('region', { name: 'Skills Relay' })).toBeNull();
    await fireEvent.click(within(game).getByRole('button', { name: 'High School' }));
    assertChallenge('Design Review', [['Robo Ravens', '999999']]);
    assertChallenge('Endurance Test', [['Robo Ravens', '0'], ['Cyber Sparrows', '—']]);
    await fireEvent.click(screen.getByRole('button', { name: 'CSV QA Skills Showcase' }));
    const showcase = within(screen.getByRole('article', { name: 'CSV QA Skills Showcase' }));
    await fireEvent.click(showcase.getByRole('button', { name: 'Unassigned' }));
    expect(within(showcase.getByRole('region', { name: 'Precision Course' })).getByText('Open Entry')).toBeVisible();

    const published = await server.publicResults();
    expect(published).toHaveLength(13);
    expect(published).toContainEqual(expect.objectContaining({
      scoringEventName: 'CSV QA Robotics Invitational', division: 'Elementary', title: 'Robot Run',
      names: ['Byte Builders, Jr.', 'Circuit Cats'], scores: [24, 0], status: 'final',
    }));
    expect(published).toContainEqual(expect.objectContaining({
      scoringEventName: 'CSV QA Skills Showcase', division: 'Unassigned', title: 'Precision Course',
      names: ['Open Entry'], scores: [0],
    }));
    const replay = await server.preview(rows);
    expect(replay.data.rows.every(({ effects }: { effects: string[] }) => effects.join() === 'No change')).toBe(true);
    expect(replay.data.progress.totalTeams).toBe(0);
  });

  it('labels a score-only division without adding a Teams or challenge heading', async () => {
    scoreEventsRequest.mockResolvedValue({ events: [{
      id: 'scores', name: 'Skills results', revision: 1, divisions: [{
        id: 'junior', name: 'Junior',
        teams: [{ id: 'hawks', name: 'Hawks', directoryId: null, score: 0, challenges: [] }],
      }],
    }], teams: [] });
    render(Workspace);
    const game = within(await screen.findByRole('article', { name: 'Skills results' }));
    const scores = within(game.getByRole('region', { name: 'Team scores' }));
    expect(scores.getByText('Hawks')).toBeVisible();
    expect(scores.getByText('0')).toBeVisible();
    expect(game.queryByRole('heading', { name: 'Teams' })).toBeNull();
    expect(game.queryByRole('heading', { name: 'Challenge 1' })).toBeNull();
  });

  it('scores the selected team in a named live challenge without changing the main game', async () => {
    api.list.mockResolvedValue([board({ status: 'live', started: true, scores: [6, 1], division: 'Middle School', scoringEventId: 'game-scores' })]);
    const teams = [
      { id: 'hw', name: 'HuddleWay', score: 6, challenges: [{ id: 'challenge-hw', name: 'Challenge 2', score: null as number | null }] },
      { id: 'ws', name: 'Westside', score: 1, challenges: [{ id: 'challenge-ws', name: 'Challenge 2', score: null as number | null }] },
    ];
    const event = { id: 'game-scores', name: 'U14 basketball', revision: 4, divisions: [{ id: 'ms', name: 'Middle School', teams }] };
    scoreEventsRequest.mockImplementation(async (path, options) => {
      if (path?.endsWith('/mutations')) {
        teams[1].challenges[0].score = options.body.score;
        event.revision++;
        return { eventId: event.id };
      }
      return { events: [structuredClone(event)], teams: [] };
    });
    render(Workspace);
    const challenge = within(await screen.findByRole('region', { name: 'Challenge 2' }));
    expect(screen.getByRole('heading', { name: 'Challenge 1' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Teams' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Team scores' })).toBeNull();
    const footer = screen.getByRole('contentinfo', { name: 'Live game actions' });
    expect(challenge.queryByRole('button', { name: 'Finish' })).toBeNull();
    await fireEvent.click(within(footer).getByRole('button', { name: 'Finish' }));
    expect(within(footer).getByRole('button', { name: 'End game' })).toBeVisible();
    await fireEvent.click(within(footer).getByRole('button', { name: 'Keep live' }));
    await fireEvent.click(challenge.getByRole('button', { name: 'Select Westside' }));
    for (const [points, total] of [[1, 1], [2, 3], [3, 6]]) {
      await fireEvent.click(challenge.getByRole('button', { name: `Add ${points} point${points === 1 ? '' : 's'}` }));
      await waitFor(() => expect(challenge.getByRole('button', { name: 'Select Westside' })).toHaveTextContent(String(total)));
    }
    expect(scoreEventsRequest).toHaveBeenCalledWith('/admin/score-events/mutations', expect.objectContaining({
      body: expect.objectContaining({ action: 'score.set', eventId: 'game-scores', revision: 6,
        divisionId: 'ms', teamId: 'ws', challengeId: 'challenge-ws', score: 6 }),
    }));
    expect(challenge.getByRole('button', { name: 'Select HuddleWay' })).toHaveTextContent('—');
    expect(api.save).not.toHaveBeenCalled();
  });

  it('adds and saves an empty division without opening it or leaving the current division', async () => {
    const game = board({ division: 'Middle School', status: 'live', started: true });
    api.list.mockResolvedValue([game]);
    api.save.mockResolvedValue({ ...game, inlineDivisionNames: ['Middle School', 'Elementary'] });
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: 'Edit U14 basketball' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Game details' }));
    await nameAddedItem(dialog, 'Division', 'Elementary');
    expect(dialog.getByRole('button', { name: 'Elementary' })).toHaveAttribute('aria-pressed', 'false');
    expect(dialog.getByRole('region', { name: 'Middle School' })).toBeVisible();
    expect(dialog.queryByText('No teams assigned')).toBeNull();
    await fireEvent.click(dialog.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const card = within(screen.getByRole('article', { name: 'U14 basketball' }));
    expect(card.getByRole('button', { name: 'Elementary' })).toHaveAttribute('aria-pressed', 'false');
    expect(card.getByRole('button', { name: 'Middle School' })).toHaveAttribute('aria-pressed', 'true');
    expect(api.save).toHaveBeenCalledWith('tenant-a', expect.objectContaining({
      scoringEvent: expect.objectContaining({ inlineDivisions: expect.arrayContaining([{ name: 'Elementary', teams: [] }]) }),
    }), game.id);
  });

  it('opens a ready-to-fill page, adds teams from the right menu and previews past games on request', async () => {
    scoreEventsRequest.mockImplementation(async (path, options) => {
      if (path?.endsWith('/sources')) return { games: [
        { id: 'event:fall', name: 'Fall qualifier', date: null },
        { id: 'event:spring', name: 'Spring qualifier', date: null },
      ], nextOffset: null };
      if (path?.endsWith('/preview')) return { fingerprint: 'reviewed', event: { id: 'preview', divisions: [
        { id: 'elementary', name: 'Elementary', teams: [
          { id: 'falcons', name: 'Falcons', challenges: [
            { id: 'robotics', name: 'Robotics', score: null },
            { id: 'design', name: 'Design Review', score: null },
          ], copiedScores: options.body.includeScores ? [
            { id: 'zero', title: 'Robotics', score: 0, challenge: true, sourceName: 'Fall qualifier', date: null },
            { id: 'spring', title: 'Robotics', score: 12, challenge: true, sourceName: 'Spring qualifier', date: null },
          ] : [],
          },
          { id: 'owls', name: 'Owls', challenges: [] },
          { id: 'hawks', name: 'Hawks', challenges: [] },
        ] },
      ] } };
      if (path?.endsWith('/apply')) return { eventId: 'championship' };
      return { events: [], teams: [] };
    });
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: '+ New game' }));
    expect(await screen.findByRole('heading', { name: 'New game' })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'No' })).toHaveAttribute('aria-pressed', 'true');
    expect(scoreEventsRequest.mock.calls.some(([path]) => path?.endsWith('/sources'))).toBe(false);
    await fireEvent.input(screen.getByLabelText('Game name'), { target: { value: 'Championship' } });
    const menu = screen.getByText(/\+ Add/).closest('details')!;
    menu.open = true;
    await fireEvent.click(within(menu).getByRole('button', { name: 'Add team' }));
    expect(screen.getByRole('textbox', { name: 'Team 3' })).toBeVisible();
    await fireEvent.input(screen.getByLabelText('Team 3'), { target: { value: 'Temporary team' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Remove Temporary team' }));
    expect(screen.queryByRole('textbox', { name: 'Team 3' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Fall qualifier' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Spring qualifier' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const choice = within(await screen.findByRole('group', { name: 'Include scores?' }));
    await fireEvent.click(choice.getByRole('button', { name: 'No' }));
    expect(await screen.findByRole('heading', { name: 'Preview' })).toBeVisible();
    expect(screen.getByText('No scores', { exact: true })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Change games' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Robotics' })).getByText('—')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Remove Owls' }));
    expect(screen.queryByText('Owls')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Include scores?' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('checkbox', { name: 'Fall qualifier' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Spring qualifier' })).toBeChecked();
    await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await fireEvent.click(within(screen.getByRole('group', { name: 'Include scores?' })).getByRole('button', { name: 'Yes' }));
    expect(await screen.findByRole('heading', { name: 'Preview' })).toBeVisible();
    expect(screen.queryByText('Scores included', { exact: true })).toBeNull();
    expect(screen.getByRole('button', { name: 'Elementary' })).toHaveAttribute('aria-pressed', 'true');
    const robotics = within(screen.getByRole('region', { name: 'Robotics' }));
    expect(robotics.getByText('0')).toBeVisible();
    expect(robotics.getByText('12')).toBeVisible();
    expect(robotics.getAllByRole('button', { name: 'Remove Falcons' })).toHaveLength(2);
    await fireEvent.click(within(screen.getByRole('region', { name: 'Design Review' })).getByRole('button', { name: 'Remove Falcons' }));
    expect(screen.queryByText('Falcons')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Robotics' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Hawks' })).toBeDisabled();
    expect(screen.getByLabelText('Game name')).toHaveValue('Championship');
    expect(screen.queryByText('Owls')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Create game' }));
    await waitFor(() => expect(scoreEventsRequest).toHaveBeenCalledWith('/admin/score-events/copy/apply', expect.objectContaining({
      body: expect.objectContaining({
        includeScores: true, sources: ['event:fall', 'event:spring'], removedTeamIds: ['owls', 'falcons'], name: 'Championship',
      }),
    })));
  });

  it('nests division choices inside one event card and scores the selected division', async () => {
    const parent = board({ title: 'Testing', scoringEventId: 'event-a', scoringEventName: 'Testing',
      division: 'Middle School', divisionBoardIds: ['child'], status: 'live', started: true });
    const child = board({ id: 'child', title: 'Testing', scoringEventId: 'event-a', division: 'Elementary',
      divisionParentBoardId: parent.id, status: 'live', started: true, names: ['Owls', 'Hawks'] });
    const other = board({ id: 'other', title: 'Robotics Showcase', division: 'Junior', names: ['Circuit Cats', 'Robo Hawks'] });
    api.list.mockResolvedValue([parent, child, other]);
    api.save.mockResolvedValue({ ...child, scores: [0, 1], revision: 1 });
    render(Workspace);
    const eventRow = within(await screen.findByRole('navigation', { name: 'Events' }));
    expect(eventRow.getAllByRole('button').map(button => button.textContent?.trim())).toEqual(['Testing', 'Robotics Showcase']);
    const card = screen.getByRole('article', { name: 'Testing' });
    const divisionRow = within(within(card).getByRole('group', { name: 'Divisions' }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(within(card).getByRole('heading', { name: 'Teams' })).toBeVisible();
    await fireEvent.click(divisionRow.getByRole('button', { name: 'Elementary' }));
    expect(within(card).queryByRole('button', { name: 'Select HuddleWay' })).toBeNull();
    await fireEvent.click(within(card).getByRole('button', { name: 'Select Hawks' }));
    await fireEvent.click(within(card).getByRole('button', { name: 'Add 1 point' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('tenant-a', expect.objectContaining({ action: 'score', participant: 1, delta: 1 }), 'child'));
    await fireEvent.click(within(card).getByRole('button', { name: 'Edit Testing' }));
    expect(within(await screen.findByRole('dialog')).getByLabelText('Division name')).toHaveValue('Elementary');
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await fireEvent.click(eventRow.getByRole('button', { name: 'Robotics Showcase' }));
    expect(screen.getByRole('article', { name: 'Robotics Showcase' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Middle School' })).toBeNull();
  });

  it('renames a division inline, adds an optional player, and removes a final team in the draft', async () => {
    const final = board({ title: 'Testing', division: 'Middle School', status: 'final', started: true, scores: [6, 1] });
    api.list.mockResolvedValue([final]);
    api.save.mockResolvedValue({ ...final, title: 'State Tech Games' });
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: 'Edit Testing' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Final score' }));
    const middle = within(dialog.getByRole('region', { name: 'Middle School' }));
    expect(middle.getAllByLabelText('Team name')[0]).toHaveValue('HuddleWay');
    await fireEvent.input(middle.getByLabelText('Division name'), { target: { value: 'Junior High' } });
    const huddleway = within(dialog.getByRole('region', { name: 'HuddleWay' }));
    await addGuest(huddleway, 'Jordan R.');
    expect(huddleway.getByLabelText('HuddleWay player 1 public name')).toHaveValue('Jordan R.');
    await fireEvent.click(dialog.getByRole('button', { name: 'Remove Westside' }));
    expect(api.save).not.toHaveBeenCalled();
    await fireEvent.input(dialog.getByLabelText('Event name'), { target: { value: 'State Tech Games' } });
    await nameAddedItem(dialog, 'Division', 'Elementary');
    expect(dialog.getByRole('button', { name: 'Elementary' })).toHaveAttribute('aria-pressed', 'false');
    expect(dialog.getByRole('button', { name: 'Junior High' })).toHaveAttribute('aria-pressed', 'true');
    expect(dialog.queryByText('No teams assigned')).toBeNull();
    await fireEvent.click(dialog.getByRole('button', { name: 'Elementary' }));
    const elementary = within(await dialog.findByRole('region', { name: 'Elementary' }));
    await nameAddedItem(dialog, 'Team', 'Robo Hawks');
    expect(api.save).not.toHaveBeenCalled();
    expect(elementary.queryByRole('button', { name: /Move team/ })).toBeNull();
    await fireEvent.click(dialog.getByRole('button', { name: 'Junior High' }));
    expect(within(dialog.getByRole('region', { name: 'Junior High' })).getByLabelText('Team name')).toHaveValue('HuddleWay');
    expect(dialog.queryByRole('region', { name: 'Elementary' })).toBeNull();
    await fireEvent.click(dialog.getByRole('button', { name: 'Elementary' }));
    expect(within(dialog.getByRole('region', { name: 'Elementary' })).getByLabelText('Team name')).toHaveValue('Robo Hawks');
    await fireEvent.click(dialog.getByRole('button', { name: 'Save final' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('tenant-a', expect.objectContaining({
      action: 'edit', title: 'State Tech Games',
      scoringEvent: {
        unifiedName: true,
        inlineDivisions: [
          expect.objectContaining({ name: 'Junior High', teams: [expect.objectContaining({
            name: 'HuddleWay', score: 6, players: [expect.objectContaining({ name: 'Jordan R.', points: 0 })],
          })] }),
          expect.objectContaining({ name: 'Elementary', teams: [
            expect.objectContaining({ name: 'Robo Hawks' }),
          ] }),
        ],
      },
    }), 'game-1'));
  });

  it('keeps division creation out of the editor role’s game setup', async () => {
    role.set('editor');
    api.list.mockResolvedValue([board({ status: 'live', started: true })]);
    await tick();
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: 'Edit U14 basketball' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.queryByText(/^\+ Add$/)).toBeNull();
    expect(scoreEventsRequest).not.toHaveBeenCalled();
  });

  it('gives editors the inline new-game page while retaining their existing scoring permission', async () => {
    role.set('editor');
    api.save.mockResolvedValue(board());
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: '+ New game' }));
    await screen.findByRole('heading', { name: 'New game' });
    expect(screen.queryByText('Use History?')).toBeNull();
    expect(screen.queryByText('Add division')).toBeNull();
    await fireEvent.input(screen.getByLabelText('Game name'), { target: { value: 'Editor game' } });
    await fireEvent.input(screen.getByLabelText('Team 1'), { target: { value: 'HuddleWay' } });
    await fireEvent.input(screen.getByLabelText('Team 2'), { target: { value: 'Westside' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Create game' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('tenant-a', {
      title: 'Editor game', eventId: null, display: 'duel', division: '', names: ['HuddleWay', 'Westside'],
    }, undefined));
  });

  it('renders imported results in the same event card and keeps one creation action', async () => {
    scoreEventsRequest.mockResolvedValue({ events: [{ id: 'imported', name: 'Imported Finals', revision: 1,
      divisions: [{ id: 'division', name: 'Middle School', teams: [
        { id: 'team', directoryId: 'team', name: 'Circuit Breakers', score: 0, challenges: [] },
      ] }],
    }], teams: [] });
    HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
    HTMLDialogElement.prototype.close ??= function () { this.open = false; };
    render(Workspace);
    const card = within(await screen.findByRole('article', { name: 'Imported Finals' }));
    expect(card.getByRole('button', { name: 'Middle School' })).toBeVisible();
    expect(card.getByText('Circuit Breakers')).toBeVisible();
    expect(card.getByText('0')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Scoring events' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Live boards' })).toBeNull();
    expect(screen.queryByRole('button', { name: /New event|All games/ })).toBeNull();
    expect(screen.getByRole('button', { name: '+ New game' }).parentElement).toBe(screen.getByRole('button', { name: 'Import CSV' }).parentElement);
    await fireEvent.click(card.getByRole('button', { name: 'Edit Imported Finals' }));
    expect(await screen.findByRole('dialog', { name: 'Edit final results' })).toBeVisible();
  });

  it('confirms a legacy editor removal inside the pencil editor', async () => {
    role.set('editor');
    HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
    HTMLDialogElement.prototype.close ??= function () { this.open = false; };
    const final = board({ status: 'final', started: true, scores: [8, 5], revision: 3 });
    api.list.mockResolvedValue([final]);
    api.save.mockResolvedValue({ ...final, names: ['HuddleWay'], scores: [8], display: 'bars', revision: 4, rosterRevision: 4 });
    render(Workspace);
    expect(screen.queryByRole('button', { name: 'Remove team' })).toBeNull();
    await fireEvent.click(await screen.findByRole('button', { name: 'Edit U14 basketball' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Remove Westside' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Remove team from game' }));
    expect(dialog.getByText(/Westside and its score of 5/)).toBeVisible();
    expect(api.save).not.toHaveBeenCalled();
    await fireEvent.click(dialog.getByRole('button', { name: 'Remove team' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('tenant-a', { action: 'removeTeam', participant: 1, revision: 3 }, 'game-1'));
    expect(await screen.findByRole('button', { name: 'HuddleWay, 8 points' })).toBeVisible();
  });
  it('starts a game directly and can retry a failed start without placing a card', async () => {
    api.list.mockResolvedValue([board()]);
    api.save.mockRejectedValueOnce(new Error('Starting failed'));
    api.save.mockResolvedValue(board({ status: 'live', started: true }));
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: '● Start live' }));
    expect(await screen.findByText('Starting failed')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: '● Start live' }));
    await screen.findByRole('button', { name: 'Add 1 point' });
    expect(api.save).toHaveBeenCalledTimes(2);
    expect(api.save).toHaveBeenLastCalledWith('tenant-a', { action: 'start' }, 'game-1');
  });

  it('keeps the empty state visible during background polls and receives new games', async () => {
    let poll!: () => void;
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const originalInterval = window.setInterval.bind(window);
    vi.spyOn(window, 'setInterval').mockImplementation((handler, delay, ...args) => {
      if (delay === 3000) poll = handler as () => void;
      return originalInterval(handler, delay, ...args) as unknown as ReturnType<typeof setInterval>;
    });
    render(Workspace);
    const emptyState = await screen.findByRole('heading', { name: 'Start your first game' });
    api.list.mockClear();
    let resolveRefresh!: (value: LiveScoreBoard[]) => void;
    api.list.mockImplementationOnce(() => new Promise(resolve => resolveRefresh = resolve));
    poll(); await tick();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Loading scores…')).toBeNull();
    expect(emptyState).toBeVisible();
    resolveRefresh([board()]);
    await screen.findByRole('button', { name: '● Start live' });
    expect(screen.queryByRole('heading', { name: 'Start your first game' })).toBeNull();
  });
  it('shows loading again when switching to a different program', async () => {
    render(Workspace);
    await screen.findByRole('heading', { name: 'Start your first game' });
    let resolveNew!: (value: LiveScoreBoard[]) => void;
    api.list.mockImplementationOnce(() => new Promise(resolve => resolveNew = resolve));
    tenant.set('tenant-b');
    await tick();
    await screen.findByText('Loading scores…');
    expect(screen.queryByRole('heading', { name: 'Start your first game' })).toBeNull();
    resolveNew([]);
    await screen.findByRole('heading', { name: 'Start your first game' });
  });
  it('creates a game with the exact linked roster identity and a separate public name', async () => {
    scoreEventsRequest.mockImplementation(async path => path === '/admin/live-score-roster/players'
      ? {tenantId:'tenant-a', next:null, players:[
        {registrationId:'roster-maya', participantId:'maya-1', name:'Maya Brooks', displayName:'Maya B.', teamNames:['Eagles Blue']},
      ]} : {events:[], teams:[]});
    api.save.mockResolvedValue(board({ names:['Eagles Blue', 'Away'], hasRosterLinks:true }));
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name:'+ New game' }));
    const form = within(await screen.findByRole('region', { name:'New game' }));
    await fireEvent.input(form.getByLabelText('Game name'), { target:{ value:'Season game' } });
    await fireEvent.input(form.getByLabelText('Team 1'), { target:{ value:'Eagles Blue' } });
    await fireEvent.input(form.getByLabelText('Team 2'), { target:{ value:'Away' } });
    await fireEvent.click(form.getAllByRole('button', { name:'Add player' })[0]);
    const picker = within(screen.getByRole('dialog', { name:'Link player' }));
    await fireEvent.click(await picker.findByRole('button', { name:/Maya Brooks/ }));
    expect(form.getByRole('button', { name:/Linked to roster/ })).toBeVisible();
    await fireEvent.click(form.getByRole('button', { name:'Create game' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('tenant-a', expect.objectContaining({
      scoringEvent: expect.objectContaining({ inlineDivisions: [expect.objectContaining({
        teams: [{name:'Eagles Blue', players:[expect.objectContaining({
          name:'Maya B.', rosterLink:{registrationId:'roster-maya', participantId:'maya-1'},
        })]}, {name:'Away'}],
      })] }),
    }), undefined));
  });

  it('opens new game inside the main pane and returns to the score list', async () => {
    const shell = document.createElement('div');
    shell.className = 'crm-ui-shell-root';
    const pane = document.createElement('main');
    shell.appendChild(pane); document.body.appendChild(shell);
    const view = render(Workspace, { target: pane });
    await screen.findByRole('heading', { name: 'Start your first game' });
    await fireEvent.click(screen.getAllByRole('button', { name: /New game/ })[0]);
    expect(pane.contains(await screen.findByRole('heading', { name: 'New game' }))).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Live Scores' })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    view.unmount(); shell.remove();
  });
  it('creates a standalone game, starts it explicitly and scores the selected team', async () => {
    let game = board();
    api.save.mockImplementation(async (_tenant, values) => {
      if (values.action === 'start') game = { ...game, status: 'live', started: true, revision: game.revision + 1 };
      else if (values.action === 'score') { const scores = [...game.scores]; scores[values.participant] += values.delta; game = { ...game, scores, revision: game.revision + 1 }; }
      return game;
    });
    render(Workspace);
    await screen.findByRole('heading', { name: 'Start your first game' });
    await fireEvent.click(screen.getAllByRole('button', { name: /New game/ })[0]);
    await screen.findByRole('heading', { name: 'New game' });
    const form = within(screen.getByRole('region', { name: 'New game' }));
    await fireEvent.input(form.getByLabelText('Game name'), { target: { value: 'Pickup game' } });
    await fireEvent.input(form.getByLabelText('Team 1'), { target: { value: 'HuddleWay' } });
    await fireEvent.input(form.getByLabelText('Team 2'), { target: { value: 'Westside' } });
    await fireEvent.click(form.getByRole('button', { name: 'Create game' }));
    await screen.findByRole('button', { name: '● Start live' });
    expect(api.save).toHaveBeenCalledWith('tenant-a', expect.objectContaining({ eventId: null, display: 'duel', scoringEvent: expect.objectContaining({ inlineDivisions: [expect.objectContaining({ teams: [expect.objectContaining({ name: 'HuddleWay' }), expect.objectContaining({ name: 'Westside' })] })] }) }), undefined);
    expect(api.save.mock.calls.some(c => c[1].action === 'start')).toBe(false);
    await fireEvent.click(screen.getByRole('button', { name: '● Start live' }));
    await screen.findByRole('button', { name: 'Add 1 point' });
    expect(api.save).toHaveBeenLastCalledWith('tenant-a', { action: 'start' }, 'game-1');
    expect(screen.queryByRole('dialog')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Select Westside' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Add 2 points' }));
    await waitFor(() => expect(api.save).toHaveBeenLastCalledWith('tenant-a', { action: 'score', participant: 1, delta: 2 }, 'game-1'));
    await waitFor(() => expect(screen.getByRole('button', { name: /Undo/ })).not.toBeDisabled());
    await fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    await waitFor(() => expect(api.save).toHaveBeenLastCalledWith('tenant-a', { action: 'score', participant: 1, delta: -2 }, 'game-1'));
  });
  it('opens an event-linked setup and switches to Bars for three participants', async () => {
    api.save.mockResolvedValue(board({ eventId: 'event-1', display: 'bars', names: ['One', 'Two', 'Three'], scores: [0, 0, 0] }));
    render(Workspace, { launch: { token: 1, scope: 'user-a:tenant-a', event: { id: 'event-1', title: 'U14 basketball' } } });
    await screen.findByRole('heading', { name: 'New game' });
    const form = within(screen.getByRole('region', { name: 'New game' }));
    expect(form.getByLabelText('Game name')).toHaveValue('U14 basketball');
    await chooseAdd(form, 'Add team');
    for (const [index, name] of ['One', 'Two', 'Three'].entries()) {
      await fireEvent.input(form.getByLabelText('Team ' + (index + 1)), { target: { value: name } });
    }
    await fireEvent.click(form.getByRole('button', { name: 'Create game' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('tenant-a', expect.objectContaining({ eventId: 'event-1', display: 'bars' }), undefined));
  });
  it('lets an owner add a ninth team to an existing final and save it', async () => {
    const names = Array.from({ length: 8 }, (_, i) => `Team ${i + 1}`);
    const final = board({ names, scores: names.map((_, i) => i), status: 'final', started: true, display: 'bars' });
    api.list.mockResolvedValue([final]);
    api.save.mockResolvedValue({ ...final, names: [...names, 'Robo Hawks'], scores: [...final.scores, 0] });
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: 'Edit U14 basketball' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Final score' }));
    await nameAddedItem(dialog, 'Team', 'Robo Hawks');
    expect(dialog.getAllByLabelText('Team name')[8]).toHaveValue('Robo Hawks');
    await fireEvent.click(dialog.getByRole('button', { name: 'Save final' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('tenant-a', expect.objectContaining({
      action: 'edit', scoringEvent: expect.objectContaining({ inlineDivisions: [expect.objectContaining({
        teams: [...names.map((name, score) => expect.objectContaining({ name, score })), expect.objectContaining({ name: 'Robo Hawks' })],
      })] }),
    }), final.id));
    expect(await screen.findByText('Robo Hawks')).toBeVisible();
  });
  it('shows every team in challenge results and focuses the new challenge name', async () => {
    const results = { id: 'scores', name: 'Robotics Meet', revision: 4, divisions: [{
      id: 'junior', name: 'Elementary', teams: [
        { id: 'kimball', name: 'Kimball Team', directoryId: 'team-k', challenges: [{ id: 'obstacle-k', name: 'Obstacle Course', score: 22 }] },
        { id: 'hawks', name: 'Henrie Hawks', directoryId: 'team-h', challenges: [{ id: 'obstacle-h', name: 'Obstacle Course', score: 31 }] },
      ],
    }] };
    scoreEventsRequest.mockImplementation(async (path) => path === '/admin/score-events/mutations'
      ? { eventId: 'scores', withdrawn: 0 } : { events: [results], teams: [] });
    render(Workspace);
    const current = within(await screen.findByRole('region', { name: 'Obstacle Course' }));
    expect(screen.queryByRole('combobox', { name: 'Team' })).toBeNull();
    expect(current.getByText('22')).toBeVisible();
    expect(current.getByText('Henrie Hawks')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit Robotics Meet' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit final results' }));
    await nameAddedItem(dialog, 'Challenge', 'Precision Run');
    const newChallenge = within(dialog.getByRole('region', { name: 'Precision Run' }));
    expect(newChallenge.getAllByLabelText('Team name').map(input => (input as HTMLInputElement).value)).toEqual(['Kimball Team', 'Henrie Hawks']);
    await fireEvent.input(newChallenge.getAllByRole('spinbutton')[0], { target: { value: '0' } });
    await fireEvent.click(dialog.getByRole('button', { name: 'Save final' }));
    await waitFor(() => expect(scoreEventsRequest).toHaveBeenCalledWith('/admin/score-events/mutations', {
      method: 'POST', body: expect.objectContaining({ action: 'event.save_divisions', eventId: 'scores', revision: 4,
        divisions: [expect.objectContaining({ challenges: [
          expect.objectContaining({ name: 'Obstacle Course', scores: [22, 31] }),
          expect.objectContaining({ name: 'Precision Run', scores: [0, null] }),
        ] })],
      }),
    }));
  });
  it('edits each challenge roster independently and keeps the first challenge title on save', async () => {
    const game = board({ division: 'Middle School', scores: [6, 1], status: 'live', started: true,
      players: [[{ id: 'scored-player', name: 'Alex', points: 3 }], []] });
    api.list.mockResolvedValue([game]);
    api.save.mockResolvedValue(game);
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: 'Edit U14 basketball' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Game details' }));
    const challenge = (name: string) => within(dialog.getByRole('region', { name }));
    await fireEvent.input(challenge('Challenge 1').getByLabelText('Challenge name'), { target: { value: 'Qualifying' } });
    await nameAddedItem(dialog, 'Challenge', 'Finals');
    await nameAddedItem(dialog, 'Challenge', 'Practice');
    await nameAddedItem(dialog, 'Team', 'Demo Owls');
    expect(challenge('Qualifying').getByRole('region', { name: 'Demo Owls' })).toBeVisible();
    await fireEvent.click(challenge('Finals').getByRole('button', { name: 'Remove Demo Owls' }));
    expect(challenge('Finals').queryByRole('region', { name: 'Demo Owls' })).toBeNull();
    expect(challenge('Qualifying').getByRole('region', { name: 'Demo Owls' })).toBeVisible();
    await fireEvent.click(challenge('Qualifying').getByRole('button', { name: 'Remove Westside' }));
    expect(challenge('Finals').getByRole('region', { name: 'Westside' })).toBeVisible();
    const primaryTeam = within(challenge('Qualifying').getByRole('region', { name: 'HuddleWay' }));
    await fireEvent.click(primaryTeam.getByRole('button', { name: 'Remove player Alex' }));
    const finalsTeam = within(challenge('Finals').getByRole('region', { name: 'HuddleWay' }));
    await addGuest(finalsTeam, 'Jordan');
    await fireEvent.input(finalsTeam.getByRole('spinbutton'), { target: { value: '7' } });
    await fireEvent.click(challenge('Practice').getByRole('button', { name: 'Remove challenge Practice' }));
    expect(dialog.queryByRole('region', { name: 'Practice' })).toBeNull();
    await fireEvent.click(dialog.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('tenant-a', expect.objectContaining({
      scoringEvent: expect.objectContaining({ inlineDivisions: [expect.objectContaining({
        primaryChallengeName: 'Qualifying',
        teams: [expect.objectContaining({ name: 'HuddleWay', score: 6, players: [] }), expect.objectContaining({ name: 'Demo Owls' })],
        challenges: [expect.objectContaining({ name: 'Finals', included: [true, true, false], scores: [7, null, null],
          players: [[expect.objectContaining({ name: 'Jordan' })], [], []] })],
      })] }),
    }), game.id));
  });

  it('keeps the game editor isolated and focuses a new challenge in an unnamed division', async () => {
    api.list.mockResolvedValue([board()]);
    const shell = document.createElement('div');
    shell.className = 'crm-ui-shell-root';
    document.body.append(shell);
    const { unmount } = render(Workspace, { target: shell });
    try {
      await fireEvent.click(await screen.findByRole('button', { name: 'Edit U14 basketball' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Game details' }));
      expect(shell).toHaveClass('score-editor-open');
      await chooseAdd(dialog, 'Add challenge');
      expect(dialog.getByLabelText('Division name')).toBeVisible();
      const field = within(dialog.getByRole('group', { name: 'New challenge' })).getByLabelText('Challenge name');
      expect(field).toHaveFocus();
      await fireEvent.input(field, { target: { value: 'Challenge 2' } });
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      await fireEvent(field, enter);
      expect(enter.defaultPrevented).toBe(true);
      expect(dialog.getByRole('region', { name: 'Challenge 2' })).toBeVisible();
      expect(api.save).not.toHaveBeenCalled();
      await fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
      expect(shell).not.toHaveClass('score-editor-open');
    } finally {
      unmount();
      shell.remove();
    }
  });
  it('creates a STEM game under its selected event and division', async () => {
    tenant.set('stem-it-up-sports');
    api.save.mockResolvedValue(board({ tenantId: 'stem-it-up-sports', title: 'Build a Robot', division: 'Elementary' }));
    render(Workspace, { launch: { token: 1, scope: 'user-a:stem-it-up-sports', event: { id: 'event-1', title: 'BOLT' } } });
    await screen.findByRole('heading', { name: 'New game' });
    const form = within(screen.getByRole('region', { name: 'New game' }));
    expect(form.getByLabelText('Game name')).toHaveValue('U14 basketball');
    expect(form.queryByLabelText('Add player name (optional)')).toBeNull();
    await fireEvent.input(form.getByLabelText('Game name'), { target: { value: 'Build a Robot' } });
    await fireEvent.input(form.getByLabelText('Division name'), { target: { value: '  Elementary  ' } });
    await fireEvent.input(form.getByLabelText('Team 1'), { target: { value: 'Circuit Cats' } });
    await fireEvent.input(form.getByLabelText('Team 2'), { target: { value: 'Robots' } });
    await fireEvent.click(form.getByRole('button', { name: 'Create game' }));
    expect(within(await screen.findByRole('article', { name: 'Build a Robot' })).getByRole('button', { name: 'Elementary' })).toBeVisible();
    expect(api.save).toHaveBeenCalledWith('stem-it-up-sports', expect.objectContaining({ title: 'Build a Robot', eventId: 'event-1', scoringEvent: expect.objectContaining({ inlineDivisions: [expect.objectContaining({ name: 'Elementary' })] }) }), undefined);
    expect(api.save.mock.calls[0][1].scoringEvent.inlineDivisions[0].teams[0]).not.toHaveProperty('players');
  });
  it('edits a STEM challenge division without exposing or replacing legacy players', async () => {
    tenant.set('stem-it-up-sports');
    const live = board({ tenantId: 'stem-it-up-sports', title: 'Robotics', scoringEventName: 'Robotics', scoringEventId: 'robotics', division: 'Middle School', eventId: 'event-1',
      status: 'live', started: true, players: [[{ id: 'p1', name: 'Legacy Player', points: 0 }], []] });
    api.list.mockResolvedValue([live]);
    api.save.mockResolvedValue({ ...live, division: 'Elementary' });
    render(Workspace);
    await fireEvent.click(await screen.findByRole('button', { name: 'Select HuddleWay' }));
    expect(screen.queryByRole('button', { name: /Legacy Player/ })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit Robotics' }));
    const form = within(await screen.findByRole('dialog'));
    expect(form.getByLabelText('Division name')).toHaveValue('Middle School');
    expect(form.queryByLabelText('Add player name (optional)')).toBeNull();
    await fireEvent.input(form.getByLabelText('Division name'), { target: { value: 'Elementary' } });
    await fireEvent.click(form.getByRole('button', { name: 'Save' }));
    expect(within(await screen.findByRole('article', { name: 'Robotics' })).getByRole('button', { name: 'Elementary' })).toBeVisible();
    expect(api.save).toHaveBeenCalledWith('stem-it-up-sports', expect.objectContaining({ action: 'edit', eventId: 'event-1', scoringEvent: expect.objectContaining({ inlineDivisions: [expect.objectContaining({ name: 'Elementary' })] }) }), 'game-1');
    expect(api.save.mock.calls[0][1].scoringEvent.inlineDivisions[0].teams[0]).not.toHaveProperty('players');
  });
  it('reuses a linked game and keeps display settings out of live scoring', async () => {
    api.list.mockResolvedValue([board({ eventId: 'event-1', status: 'live', started: true })]);
    render(Workspace, { launch: { token: 1, scope: 'user-a:tenant-a', event: { id: 'event-1', title: 'U14 basketball' } } });
    await screen.findByRole('button', { name: 'Add 1 point' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /Bars/ })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit U14 basketball' }));
    const setup = within(await screen.findByRole('dialog'));
    expect(setup.queryByLabelText('Participants')).toBeNull();
    expect(setup.queryByRole('button', { name: /Bars/ })).toBeNull();
    expect(setup.getAllByLabelText('Team name')[0]).toHaveValue('HuddleWay');
    api.save.mockResolvedValue(board({ status: 'live', started: true, division: 'Varsity', eventId: 'event-1', scores: [8, 0], revision: 1 }));
    await fireEvent.input(screen.getByLabelText('Division name'), { target: { value: 'Varsity' } });
    await fireEvent.input(setup.getAllByLabelText('Score')[0], { target: { value: '8' } });
    await fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(api.save).toHaveBeenLastCalledWith('tenant-a', expect.objectContaining({
      action: 'edit', revision: 0, eventId: 'event-1', scoringEvent: expect.objectContaining({ inlineDivisions: [expect.objectContaining({ name: 'Varsity', teams: [expect.objectContaining({ score: 8 }), expect.objectContaining({ score: 0 })] })] }),
    }), 'game-1'));
  });
  it('opens a linked final result and corrects scores and names without a restart control', async () => {
    const final = board({ eventId: 'event-1', status: 'final', started: true, scores: [4, 3], revision: 3 });
    api.list.mockResolvedValue([final]);
    api.save.mockResolvedValue({ ...final, names: ['HuddleWay U14', 'Westside'], scores: [4, 6], revision: 4 });
    render(Workspace, { launch: { token: 1, scope: 'user-a:tenant-a', event: { id: 'event-1', title: 'U14 basketball' } } });
    await screen.findByRole('button', { name: 'Edit U14 basketball' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /Start live/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add 1 point' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Edit U14 basketball' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByRole('heading', { name: 'Final score' })).toBeVisible();
    expect(screen.queryByLabelText('Participants')).toBeNull();
    expect(dialog.getAllByLabelText('Final score')[0]).toHaveValue(4);
    await fireEvent.input(dialog.getAllByLabelText('Team name')[0], { target: { value: 'HuddleWay U14' } });
    await fireEvent.input(dialog.getAllByLabelText('Final score')[1], { target: { value: '6' } });
    await fireEvent.click(dialog.getByRole('button', { name: 'Save final' }));
    await waitFor(() => expect(api.save).toHaveBeenLastCalledWith('tenant-a', expect.objectContaining({ action: 'edit', revision: 3, scoringEvent: expect.objectContaining({ inlineDivisions: [expect.objectContaining({ teams: [expect.objectContaining({ name: 'HuddleWay U14', score: 4 }), expect.objectContaining({ name: 'Westside', score: 6 })] })] }) }), 'game-1'));
    await screen.findByRole('button', { name: 'Westside, 6 points' });
    expect(screen.queryByRole('button', { name: /Start live/ })).toBeNull();
    expect(api.save).toHaveBeenCalledTimes(1);
  });
  it('drops a late response from a previous program', async () => {
    let resolveOld!: (value: LiveScoreBoard[]) => void;
    api.list.mockImplementation((id: string) => id === 'tenant-a' ? new Promise(resolve => resolveOld = resolve) : Promise.resolve([]));
    render(Workspace);
    await waitFor(() => expect(api.list).toHaveBeenCalledWith('tenant-a'));
    tenant.set('tenant-b');
    await waitFor(() => expect(api.list).toHaveBeenCalledWith('tenant-b'));
    resolveOld([board({ title: 'Private old game' })]);
    await screen.findByRole('heading', { name: 'Start your first game' });
    expect(screen.queryByText('Private old game')).toBeNull();
    expect(get(tenant)).toBe('tenant-b');
  });
  it('does not load scoring controls for a viewer', async () => {
    role.set('viewer'); render(Workspace);
    await screen.findByText('Live Scores is unavailable for this account.');
    expect(api.list).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /New game/ })).toBeNull();
  });
});
