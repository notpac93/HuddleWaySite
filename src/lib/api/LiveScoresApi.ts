import { backendClient } from './backendClient';
import { createIdempotencyKey } from './BackendApi';
import type { RosterPlayerLink } from './LiveScoreRosterApi';

export type LiveScorePlayer = { id: string; name: string; points: number; rosterLink?: RosterPlayerLink | null };

export interface LiveScoreBoard {
  id: string;
  tenantId: string;
  title: string;
  names: string[];
  players?: LiveScorePlayer[][];
  hasRosterLinks?: boolean;
  scores: number[];
  status: 'draft' | 'live' | 'final';
  display: 'duel' | 'bars';
  eventId?: string | null;
  scoringEventId?: string | null;
  scoringEventName?: string | null;
  scoringDivisionId?: string | null;
  division?: string | null;
  primaryChallengeName?: string | null;
  divisionBoardIds?: string[];
  divisionParentBoardId?: string;
  inlineDivisionNames?: (string | null)[];
  revision: number;
  rosterRevision?: number;
  started: boolean;
  importedFromCsv?: boolean;
  rosterFromHistory?: boolean;
}
export interface ScoreEvent { id: string; title: string }

export function scoreBoardTeamLimit(board?: Pick<LiveScoreBoard, 'importedFromCsv' | 'rosterFromHistory'>): number {
  return board?.importedFromCsv || board?.rosterFromHistory ? 500 : 50;
}

function validBoard(board: LiveScoreBoard, tenantId: string): boolean {
  return Boolean(board && board.tenantId === tenantId && typeof board.id === 'string' && typeof board.title === 'string'
    && ['draft', 'live', 'final'].includes(board.status) && ['duel', 'bars'].includes(board.display)
    && (board.division == null || typeof board.division === 'string')
    && (board.primaryChallengeName == null || typeof board.primaryChallengeName === 'string')
    && (board.rosterRevision === undefined || (Number.isInteger(board.rosterRevision) && board.rosterRevision > 0 && board.rosterRevision <= board.revision))
    && Number.isInteger(board.revision) && board.revision >= 0 && Array.isArray(board.names) && Array.isArray(board.scores)
    && board.names.length >= (board.primaryChallengeName !== undefined ? 0 : board.importedFromCsv || board.rosterFromHistory || board.rosterRevision || board.divisionBoardIds || board.divisionParentBoardId ? 1 : 2)
    && board.names.length <= scoreBoardTeamLimit(board) && board.names.length === board.scores.length
    && board.names.every(name => typeof name === 'string') && board.scores.every(score => Number.isInteger(score) && score >= 0));
}
export const liveScoresApi = {
  async list(tenantId: string) {
    const result = await backendClient.request<{ boards: LiveScoreBoard[] }>('/admin/live-scores', { query: { tenantId } });
    if (!Array.isArray(result.boards) || result.boards.some(board => !validBoard(board, tenantId))) throw new Error('Scores could not be loaded.');
    return result.boards;
  },
  async importFinal(tenantId: string, values: {
    operationId: string; title: string; eventId: string | null; division: string | null;
    names: string[]; scores: number[]; teamIds: string[];
  }) {
    const result = await backendClient.request<{ board: LiveScoreBoard }>('/admin/live-scores/import-final', {
      method: 'POST', body: { ...values, tenantId },
    });
    if (!validBoard(result.board, tenantId) || result.board.status !== 'final' || !result.board.importedFromCsv) {
      throw new Error('Past scores could not be verified.');
    }
    return result.board;
  },
  async save(tenantId: string, values: Record<string, unknown>, boardId?: string) {
    const result = await backendClient.request<{ board: LiveScoreBoard }>(
      `/admin/live-scores${boardId ? `/${encodeURIComponent(boardId)}` : ''}`,
      { method: 'POST', body: { ...values, tenantId, operationId: createIdempotencyKey('live-score').replace(/[^\w-]/g, '-') } },
    );
    if (!validBoard(result.board, tenantId) || (boardId && result.board.id !== boardId)) throw new Error('Score update could not be verified.');
    return result.board;
  },
};
