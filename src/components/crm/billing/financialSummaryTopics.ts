import type { FinancialSummary } from '../../../lib/api/BackendApi';
import type { PortalIconName } from '../../../lib/ui/portalIcons';

export const financialSummaryMetrics = {
  gross: { label: 'Gross income', icon: 'financials' },
  successful: { label: 'Successful payments', icon: 'check' },
  customers: { label: 'Customers', icon: 'profile' },
  payments: { label: 'All payments', icon: 'documents' },
} satisfies Record<string, { label: string; icon: PortalIconName }>;

export type FinancialSummaryMetric = keyof typeof financialSummaryMetrics;
export type FinancialSummaryTopic = FinancialSummaryMetric | { key?: string; name: string };

export function financialSummaryTopicLabel(topic: FinancialSummaryTopic): string {
  return typeof topic === 'string' ? financialSummaryMetrics[topic].label : topic.name;
}

export function financialSummaryValue(
  metric: FinancialSummaryMetric,
  summary: FinancialSummary | undefined,
  money: (cents: number, currency: string) => string,
): string | number {
  if (!summary) return 'Unavailable';
  switch (metric) {
    case 'gross':
      return summary.grossAvailable === false
        ? 'Unavailable'
        : summary.grossIncome.map(({ amountCents, currency }) => money(amountCents, currency)).join(' · ') || 'No payments';
    case 'successful': return summary.successfulPayments;
    case 'customers': return summary.customers;
    case 'payments': return summary.allPayments;
  }
}
