import { normalizeCsvHeader, parseCsvRecords } from './csvImport';

const columns = [
  { label: 'Event Name', key: 'event' },
  { label: 'Division Name', key: 'division' },
  { label: 'Team Name', key: 'team' },
  { label: 'Challenge Name', key: 'challenge' },
  { label: 'Score', key: 'score' },
] as const;

export type ScoreEventCsvRow = Record<(typeof columns)[number]['key'], string> & { line: number };

export const scoreEventCsvTemplate = columns.map(({ label }) => label).join(',') + '\r\n';

export function parseScoreEventCsv(text: string): ScoreEventCsvRow[] {
  const { records, unfinishedQuoteLine } = parseCsvRecords(text);
  if (unfinishedQuoteLine) throw new Error('Close the quoted value on row ' + unfinishedQuoteLine + '.');
  const [header, ...rows] = records;
  const names = header?.values.map(normalizeCsvHeader) ?? [];
  const indices = columns.map(({ label }) => names.indexOf(normalizeCsvHeader(label)));
  if (names.length !== columns.length || indices.includes(-1)) {
    throw new Error('Use these CSV headers: ' + columns.map(({ label }) => label).join(', ') + '.');
  }
  if (rows.length < 1 || rows.length > 500) {
    throw new Error('Include between 1 and 500 score rows.');
  }
  return rows.map(({ line, values }) => {
    if (values.length !== columns.length) {
      throw new Error('Row ' + line + ' needs five columns. Include the final comma when leaving its score blank.');
    }
    return {
      line,
      event: values[indices[0]],
      division: values[indices[1]],
      team: values[indices[2]],
      challenge: values[indices[3]],
      score: values[indices[4]],
    };
  });
}
