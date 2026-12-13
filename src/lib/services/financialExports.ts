import type { FinancialOperationRow, FinancialOperationView } from '../api/BackendApi';

export const financialExportViews = [
  { id: 'transactions', label: 'Transactions' },
  { id: 'deposits', label: 'Deposits' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'invoices', label: 'Invoices' },
] as const satisfies ReadonlyArray<{ id: FinancialOperationView; label: string }>;

export const financialExportColumns = ['Date', 'Record', 'Context', 'Team', 'Status', 'Amount', 'Currency', 'Details'];

export function financialTeam(row: FinancialOperationRow, names: ReadonlyMap<string, string>) {
  return (row.teamIds ?? []).map((id) => names.get(id)).filter(Boolean).join(', ') || 'Unassigned';
}

export function financialExportCells(row: FinancialOperationRow, teamNames: ReadonlyMap<string, string>) {
  const cents = row.amountCents;
  const amount = cents !== null && Number.isSafeInteger(cents) ? cents / 100 : null;
  return [
    row.dateLabel, row.label, row.context, financialTeam(row, teamNames), row.statusLabel,
    amount, row.currency, row.detail,
  ] as const;
}

function csvCell(value: string | number | null) {
  if (typeof value === 'number') return value.toFixed(2);
  const text = String(value ?? '').replaceAll('\0', '');
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function buildFinancialExport(rows: FinancialOperationRow[], teamNames: ReadonlyMap<string, string>) {
  const lines = [financialExportColumns, ...rows.map((row) => financialExportCells(row, teamNames))];
  return lines.map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
