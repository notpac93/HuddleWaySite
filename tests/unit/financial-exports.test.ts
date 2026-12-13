import { parse } from 'papaparse';
import { describe, expect, it } from 'vitest';
import type { FinancialOperationRow } from '../../src/lib/api/BackendApi';
import { buildFinancialExport } from '../../src/lib/services/financialExports';

const payment: FinancialOperationRow = {
  key: 'internal-key',
  kind: 'transaction',
  label: 'Morgan, "Mo"',
  context: 'Winter League',
  teamIds: ['falcons'],
  status: 'paid',
  statusLabel: 'Paid',
  date: null,
  dateLabel: 'Dec 13, 2026',
  amountCents: 12345,
  currency: 'USD',
  detail: 'First line\nSecond line',
};

describe('financial CSV reports', () => {
  it('uses readable columns, decimal amounts, and team names', () => {
    const report = buildFinancialExport([payment], new Map([['falcons', 'Falcons']]));
    const parsed = parse<string[]>(report, { skipEmptyLines: true });

    expect(parsed.errors).toEqual([]);
    expect(parsed.data).toEqual([
      ['Date', 'Record', 'Context', 'Team', 'Status', 'Amount', 'Currency', 'Details'],
      ['Dec 13, 2026', 'Morgan, "Mo"', 'Winter League', 'Falcons', 'Paid', '123.45', 'USD', 'First line\nSecond line'],
    ]);
    expect(report).not.toContain('internal-key');
  });

  it('neutralizes formula-like text and preserves negative and unknown amounts', () => {
    const rows = [
      { ...payment, label: '  =1+1', context: '@example', amountCents: -5 },
      { ...payment, label: 'Pending review', amountCents: null, currency: null, teamIds: [] },
    ];
    const { data } = parse<string[]>(buildFinancialExport(rows, new Map()), { skipEmptyLines: true });
    expect(data[1].slice(1, 6)).toEqual(["'  =1+1", "'@example", 'Unassigned', 'Paid', '-0.05']);
    expect(data[2].slice(5, 7)).toEqual(['', '']);
  });
});
