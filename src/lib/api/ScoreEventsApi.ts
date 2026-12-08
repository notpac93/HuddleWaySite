import { backendClient } from './backendClient';
import type { ScoreEventCsvRow } from '../ui/scoreEventCsv';

import type { LiveScoreBoard } from './LiveScoresApi';

type ChallengePlayers = NonNullable<LiveScoreBoard['players']>[number];
export type ScoringChallenge = { id: string; name: string; score: number | null; players?: ChallengePlayers };
export type DirectoryTeam = { id: string; name: string };
export type CopiedScore = { id: string; title: string; score: number; challenge: boolean; sourceName: string; date: string | null };
export type ScoringTeam = DirectoryTeam & { directoryId: string | null; score?: number | null; challenges: ScoringChallenge[]; copiedScores?: CopiedScore[] };
export type ScoringDivision = { id: string; name: string; teams: ScoringTeam[]; emptyChallenges?: string[] };
export type ScoringEvent = { id: string; name: string; revision: number; divisions: ScoringDivision[] };
export type PastGame = { id: string; name: string; date: string | null };
export type GameCopyPreview = { event: ScoringEvent; fingerprint: string };

type EditPath = { eventId: string; revision: number };
type DivisionPath = EditPath & { divisionId: string };
type TeamPath = DivisionPath & { teamId: string };
type ChallengePath = TeamPath & { challengeId: string };
export type DivisionScores = {
  id?: string;
  name: string;
  teams: { id?: string; name: string; score?: number | null }[];
  challenges: { name: string; previousName?: string; scores: (number | null)[]; included?: boolean[]; players?: ChallengePlayers[] }[];
};

export type ScoreEventCommand =
  | { action: 'event.add'; name: string; divisions?: string[] }
  | (EditPath & { action: 'event.save_divisions'; name: string; divisions: DivisionScores[] })
  | (EditPath & ({ action: 'event.rename' | 'division.add'; name: string } | { action: 'event.remove'; withdrawn: number }))
  | (DivisionPath & (
    | { action: 'division.rename'; name: string }
    | { action: 'division.remove'; withdrawn: number }
    | { action: 'team.add'; directoryId: string }
    | { action: 'team.add'; name: string }
  ))
  | (TeamPath & (
    | { action: 'team.remove'; withdrawn: number }
    | { action: 'team.move'; destinationDivisionId: string }
    | { action: 'team.score.set'; score: number }
    | { action: 'challenge.add'; name: string }
  ))
  | (ChallengePath & (
    | { action: 'challenge.rename'; name: string }
    | { action: 'challenge.remove'; withdrawn: number }
    | { action: 'score.set'; score: number }
    | { action: 'score.clear' }
  ));

export type ScoreImportProgress = {
  completedTeams: number;
  completedEvents: number;
  totalTeams: number;
  totalEvents: number;
  done: boolean;
};

export type ScoreImportReview = {
  id: string | null;
  rows: (Omit<ScoreEventCsvRow, 'score'> & { score: number | null; effects: string[] })[];
  errors: { line: number | null; message: string }[];
  progress: ScoreImportProgress | null;
};

const base = '/admin/score-events';
const importPath = (id: string) => base + '/imports/' + encodeURIComponent(id);

export const scoreEventsApi = {
  pastGames: (tenantId: string, offset = 0) =>
    backendClient.request<{ games: PastGame[]; nextOffset: number | null }>(base + '/copy/sources', { query: { tenantId, offset: String(offset) } }),
  previewCopy: (tenantId: string, sources: string[], includeScores: boolean) =>
    backendClient.request<GameCopyPreview>(base + '/copy/preview', { method: 'POST', body: { tenantId, sources, includeScores } }),
  applyCopy: (tenantId: string, values: {
    operationId: string; name: string; sources: string[]; includeScores: boolean; removedTeamIds: string[];
    fingerprint: string; scheduleEventId: string | null;
  }) => backendClient.request<{ eventId: string }>(base + '/copy/apply', { method: 'POST', body: { tenantId, ...values } }),
  list: (tenantId: string) =>
    backendClient.request<{ events: ScoringEvent[]; teams: DirectoryTeam[] }>(base, { query: { tenantId } }),
  mutate: (tenantId: string, operationId: string, command: ScoreEventCommand) =>
    backendClient.request<{ eventId: string; withdrawn: number; createdId?: string }>(base + '/mutations', {
      method: 'POST', body: { ...command, tenantId, operationId },
    }),
  preview: (tenantId: string, rows: ScoreEventCsvRow[]) =>
    backendClient.request<ScoreImportReview>(base + '/imports/preview', { method: 'POST', body: { tenantId, rows } }),
  getImport: (tenantId: string, id: string) =>
    backendClient.request<ScoreImportReview>(importPath(id), { query: { tenantId } }),
  apply: (tenantId: string, id: string) =>
    backendClient.request<ScoreImportProgress>(importPath(id) + '/apply', { method: 'POST', body: { tenantId } }),
};

export function publishedScoreCount(item: ScoringEvent | ScoringDivision | ScoringTeam | ScoringChallenge): number {
  if ('divisions' in item) return item.divisions.reduce((sum, division) => sum + publishedScoreCount(division), 0);
  if ('teams' in item) return item.teams.reduce((sum, team) => sum + publishedScoreCount(team), 0);
  if ('challenges' in item) return Number(item.score != null) + (item.copiedScores?.length ?? 0) + item.challenges.reduce((sum, challenge) => sum + publishedScoreCount(challenge), 0);
  return item.score === null ? 0 : 1;
}
