import { importDatedRecords, importSpending, spendingKeyword, verticalQueries } from './publicAwards';
import { searchLoanFilings, type LoanFiling } from '../integrations/loans';
import { searchPermits, type BuildingPermit } from '../integrations/permits';
import { searchSpending, type SpendingRecord } from '../integrations/spending';
import type { Workspace } from '../data/workspace';

type FetchImpl = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

export async function importAllVerticals(state: Workspace, asOf: string, sources: { awards: FetchImpl; awardsBase: string; loans: FetchImpl; loansBase: string; permits: FetchImpl; permitsBase: string }) {
  spendingKeyword(state);
  let next = state;
  const take = <T>(rows: T[]) => rows.slice(0, 4);
  const awards = await Promise.all(verticalQueries.map(async query => ({ query, rows: take(await searchSpending(query.keyword, asOf, sources.awards, sources.awardsBase).catch(() => [] as SpendingRecord[])) })));
  for (const batch of awards) next = importSpending(next, batch.rows, asOf, batch.query.vertical).state;
  const loans = await Promise.all(verticalQueries.map(async query => ({ query, rows: take(await searchLoanFilings([query.keyword], asOf, sources.loans, sources.loansBase).catch(() => [] as LoanFiling[])) })));
  for (const batch of loans) next = importDatedRecords(next, batch.rows.map(loan => ({ recordId: loan.filingId, companyName: loan.debtorName, date: loan.date, title: loan.title, sourceUrl: loan.sourceUrl, category: 'money_moving' as const, sourceType: 'loan_filing' as const, registryPrefix: 'loan-debtor', signalPrefix: 'loan' })), asOf, batch.query.vertical).state;
  const permits = await Promise.all(verticalQueries.map(async query => ({ query, rows: take(await searchPermits([query.keyword], asOf, sources.permits, sources.permitsBase).catch(() => [] as BuildingPermit[])) })));
  for (const batch of permits) next = importDatedRecords(next, batch.rows.map(permit => ({ recordId: permit.permitId, companyName: permit.companyName, date: permit.date, title: permit.title, sourceUrl: permit.sourceUrl, category: 'building' as const, sourceType: 'government' as const, registryPrefix: 'permit-contractor', signalPrefix: 'permit' })), asOf, batch.query.vertical).state;
  return { ...next, spendingCheckedOn: asOf, recordsCheckedOn: asOf, verticalsCheckedOn: asOf };
}
