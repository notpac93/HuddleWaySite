import type { LiveScoreBoard, ScoreEvent } from '../../../lib/api/LiveScoresApi';
import type { ScoringDivision, ScoringEvent } from '../../../lib/api/ScoreEventsApi';

type Division = { key: string; name: string; boards: LiveScoreBoard[]; results?: ScoringDivision };
type EventGroup = { key: string; name: string; divisions: Division[]; results?: ScoringEvent };

const divisionNameKey = (name?: string | null) => name?.trim().replace(/\s+/g, ' ').toLowerCase() || 'unassigned';

export function groupScoreEvents(boards: LiveScoreBoard[], results: ScoringEvent[], schedule: ScoreEvent[]): EventGroup[] {
  const groups = new Map<string, EventGroup>();
  const byId = new Map(boards.map(board => [board.id, board]));
  const resultsById = new Map(results.map(event => [event.id, event]));
  const scheduleNames = new Map(schedule.map(event => [event.id, event.title]));

  for (const board of boards) {
    const parent = byId.get(board.divisionParentBoardId ?? '') ?? board;
    const eventId = parent.scoringEventId || board.scoringEventId;
    const scheduleId = parent.eventId || board.eventId;
    const key = eventId ? 'event:' + eventId : scheduleId ? 'schedule:' + scheduleId : 'game:' + parent.id;
    let group = groups.get(key);
    if (!group) {
      const event = eventId ? resultsById.get(eventId) : undefined;
      group = {
        key, results: event, divisions: [],
        name: event?.name || parent.scoringEventName || board.scoringEventName || scheduleNames.get(scheduleId ?? '') || parent.title,
      };
      groups.set(key, group);
    }
    const name = divisionNameKey(board.division);
    let division = group.divisions.find(item => divisionNameKey(item.name) === name);
    if (!division) {
      const result = group.results?.divisions.find(item => item.id === board.scoringDivisionId)
        ?? group.results?.divisions.find(item => divisionNameKey(item.name) === name);
      division = { key: result?.id || board.scoringDivisionId || 'division:' + name, name: board.division || '', boards: [], results: result };
      group.divisions.push(division);
    }
    division.boards.push(board);
    for (const inlineName of board.inlineDivisionNames ?? []) {
      if (group.divisions.some(item => divisionNameKey(item.name) === divisionNameKey(inlineName))) continue;
      const result = group.results?.divisions.find(item => divisionNameKey(item.name) === divisionNameKey(inlineName));
      group.divisions.push({ key: result?.id || 'division:' + divisionNameKey(inlineName), name: inlineName || '', boards: [], results: result });
    }
  }

  for (const event of results) {
    const key = 'event:' + event.id;
    let group = groups.get(key);
    if (!group) {
      group = { key, name: event.name, divisions: [], results: event };
      groups.set(key, group);
    }
    for (const division of event.divisions) {
      if (group.divisions.some(item => item.results?.id === division.id)) continue;
      group.divisions.push({ key: division.id, name: division.name, boards: [], results: division });
    }
  }
  return [...groups.values()];
}
