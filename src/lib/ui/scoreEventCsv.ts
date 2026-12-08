import { normalizeCsvHeader, parseCsvRecords } from './csvImport';

export const scoreEventCsvColumns = [
  { label: 'Event Name', key: 'event', required: true },
  { label: 'Division Name', key: 'division', required: false },
  { label: 'Team Name', key: 'team', required: true },
  { label: 'Challenge Name', key: 'challenge', required: false },
  { label: 'Score', key: 'score', required: true },
] as const;

export type ScoreEventCsvRow = Record<(typeof scoreEventCsvColumns)[number]['key'], string> & { line: number };

export const scoreEventCsvTemplate = scoreEventCsvColumns.map(({ label }) => label).join(',') + '\r\n';

export function parseScoreEventCsv(text: string): ScoreEventCsvRow[] {
  const { records, unfinishedQuoteLine } = parseCsvRecords(text);
  if (unfinishedQuoteLine) throw new Error('Close the quoted value on row ' + unfinishedQuoteLine + '.');
  const [header, ...rows] = records;
  const names = header?.values.map(normalizeCsvHeader) ?? [];
  const known = scoreEventCsvColumns.map(({ label }) => normalizeCsvHeader(label));
  const indices = known.map(name => names.indexOf(name));
  if (new Set(names).size !== names.length || names.some(name => !known.includes(name))
      || scoreEventCsvColumns.some(({ required }, index) => required && indices[index] === -1)) {
    throw new Error('Use these CSV headers: Event Name, Team Name, and Score. Division Name and Challenge Name are optional.');
  }
  if (rows.length < 1 || rows.length > 500) {
    throw new Error('Include between 1 and 500 score rows.');
  }
  return rows.map(({ line, values }) => {
    if (values.length !== names.length) {
      throw new Error('Row ' + line + ' needs ' + names.length + ' columns. Keep the commas for blank fields.');
    }
    const [event, division, team, challenge, score] = indices.map(index => values[index] ?? '');
    return {
      line, event, division, team, challenge, score,
    };
  });
}
