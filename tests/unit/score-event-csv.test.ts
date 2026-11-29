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

  it('flags missing headings, invalid column counts and unfinished quotes', () => {
    expect(() => parseScoreEventCsv('Event,Score\nGames,100')).toThrow(/Use these CSV headers/);
    expect(() => parseScoreEventCsv(scoreEventCsvTemplate + 'Games,Junior,Robo,Relay')).toThrow(/Row 2 needs five columns/);
    expect(() => parseScoreEventCsv(scoreEventCsvTemplate + 'Games,Junior,"Robo,Relay,100')).toThrow(/row 2/);
  });
});
