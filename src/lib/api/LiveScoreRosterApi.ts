import { backendClient } from './backendClient';
import type { LiveScoreBoard, LiveScorePlayer } from './LiveScoresApi';

export type RosterPlayerLink = { registrationId: string; participantId: string };
export type ScoreRosterCandidate = RosterPlayerLink & { name: string; displayName: string; teamNames: string[] };
export type ScoreRosterGame = {
  boardId: string; title: string; team: string; division: string | null;
  status: 'live' | 'final'; points: number; date: string | null;
};

const base = '/admin/live-score-roster';
const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
export const rosterLinkKey = (link: RosterPlayerLink) => JSON.stringify([link.registrationId, link.participantId]);

export function rankRoster(players: ScoreRosterCandidate[], team: string, search: string, excluded: Set<string>) {
  const teamKey = nameKey(team);
  const query = nameKey(search);
  const matching = players.filter(player => !excluded.has(rosterLinkKey(player)) && query.split(' ').every(term => nameKey(player.name).includes(term)));
  const sorted = matching.sort((a, b) =>
    Number(nameKey(b.name).startsWith(query)) - Number(nameKey(a.name).startsWith(query)) ||
    a.name.localeCompare(b.name) || rosterLinkKey(a).localeCompare(rosterLinkKey(b)));
  const suggested: ScoreRosterCandidate[] = [];
  const others: ScoreRosterCandidate[] = [];
  for (const player of sorted) {
    (teamKey && player.teamNames.some(name => nameKey(name) === teamKey) ? suggested : others).push(player);
  }
  return { suggested, others };
}

export const liveScoreRosterApi = {
  async page(tenantId: string, after?: string, options: { registrationId?: string; teamName?: string } = {}) {
    const reply = await backendClient.request<{ tenantId: string; players: ScoreRosterCandidate[]; next: string | null }>(`${base}/players`, {query: {tenantId, ...(after ? {after} : {}), ...options}});
    if (reply.tenantId !== tenantId || !Array.isArray(reply.players) || reply.next === after) throw new Error('Roster unavailable');
    return reply;
  },
  async board(tenantId: string, board: LiveScoreBoard): Promise<LiveScoreBoard> {
    if (!board.hasRosterLinks) return board;
    const reply = await backendClient.request<{ tenantId: string; boardId: string; links: Array<RosterPlayerLink & { playerId: string }> }>(`${base}/links`, {query: {tenantId, boardId: board.id}});
    if (reply.tenantId !== tenantId || reply.boardId !== board.id) throw new Error('Player links unavailable');
    const links = new Map(reply.links.map(({playerId, registrationId, participantId}) => [playerId, {registrationId, participantId}]));
    return { ...board, players: board.players?.map(team => team.map((player): LiveScorePlayer => ({...player, rosterLink: links.get(player.id)}))) };
  },
  async stats(tenantId: string, registrationId: string, participantId: string) {
    const reply = await backendClient.request<{ tenantId: string; games: ScoreRosterGame[]; truncated: boolean }>(`${base}/stats`, {query: {tenantId, registrationId, participantId}});
    if (reply.tenantId !== tenantId || !Array.isArray(reply.games)) throw new Error('Stats unavailable');
    return reply;
  },
};
