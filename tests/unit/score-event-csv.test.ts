import { describe, expect, it } from 'vitest';
import { parseScoreEventCsv, scoreEventCsvTemplate } from '../../src/lib/ui/scoreEventCsv';

describe('live scoring CSV template', () => {
  it('reads BOM, quotes, blank scores and zero with accurate source lines', () => {
    expect(parseScoreEventCsv('\uFEFF' + scoreEventCsvTemplate + 'Games,Junior,"Build, Inc.",Relay,\r\n\r\nGames,Junior,Other,Relay,0'))
      .toEqual([
        { line: 2, event: 'Games', division: 'Junior', team: 'Build, Inc.', challenge: 'Relay', score: '' },
        { line: 4, event: 'Games', division: 'Junior', team: 'Other', challenge: 'Relay', score: '0' },
      ]);
  });

  it('accepts team score files without division or challenge columns', () => {
    expect(parseScoreEventCsv('Team Name,Score,Event Name\nRobo Hawks,12,Showcase'))
      .toEqual([{ line: 2, event: 'Showcase', division: '', team: 'Robo Hawks', challenge: '', score: '12' }]);
    expect(() => parseScoreEventCsv('Event Name,Team Name,Score,Score\nGames,Robo,1,2')).toThrow(/Use these CSV headers/);
  });

  it('flags missing headings, invalid column counts and unfinished quotes', () => {
    expect(() => parseScoreEventCsv('Event,Score\nGames,100')).toThrow(/Use these CSV headers/);
    expect(() => parseScoreEventCsv(scoreEventCsvTemplate + 'Games,Junior,Robo,Relay')).toThrow(/Row 2 needs 5 columns/);
    expect(() => parseScoreEventCsv(scoreEventCsvTemplate + 'Games,Junior,"Robo,Relay,100')).toThrow(/row 2/);
  });
});
