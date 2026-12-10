import { collapseSpendingDuplicates, importDatedRecords, importSpending, recordKeywords } from './publicAwards';
import { searchLoanFilings, type LoanFiling } from '../integrations/loans';
import { searchPermits, type BuildingPermit } from '../integrations/permits';
import { searchSpending, type SpendingRecord } from '../integrations/spending';
import type { Workspace } from '../data/workspace';

type FetchImpl = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
type Sources = { awards: FetchImpl; awardsBase: string; loans: FetchImpl; loansBase: string; permits: FetchImpl; permitsBase: string };
export interface PublicRecordBatch {
  scope: string; date: string; awards: SpendingRecord[]; loans: LoanFiling[]; permits: BuildingPermit[];
  succeeded: { awards: boolean; loans: boolean; permits: boolean }; errors: string[];
}
export const recordScope = (state: Workspace) => JSON.stringify(recordKeywords(state));
export function publicRecordsCurrent(state: Workspace, asOf: string) {
  return state.publicRecordChecks?.scope === recordScope(state) && state.publicRecordChecks.date === asOf && !state.publicRecordChecks.errors.length;
}

// Fetch outside the write lock; apply the batch against the latest workspace inside it.
export async function fetchPublicRecords(state: Workspace, asOf: string, sources: Sources): Promise<PublicRecordBatch> {
  const terms = recordKeywords(state);
  const errors: string[] = [];
  async function collect<T>(label: string, work: () => Promise<T[]>): Promise<{ rows: T[]; ok: boolean }> {
    try { return { rows: await work(), ok: true }; }
    catch { errors.push(`${label} unavailable; retry the public-record check.`); return { rows: [], ok: false }; }
  }
  const [awards, loans, permits] = await Promise.all([
    collect('US contract awards', async () => (await Promise.all(terms.map(term => searchSpending(term, asOf, sources.awards, sources.awardsBase)))).flat()),
    collect('Connecticut UCC filings', () => searchLoanFilings(terms, asOf, sources.loans, sources.loansBase)),
    collect('Austin permits', () => searchPermits(terms, asOf, sources.permits, sources.permitsBase)),
  ]);
  return { scope: recordScope(state), date: asOf, awards: awards.rows, loans: loans.rows, permits: permits.rows, succeeded: { awards: awards.ok, loans: loans.ok, permits: permits.ok }, errors };
}

export function applyPublicRecords(current: Workspace, batch: PublicRecordBatch): Workspace {
  // A user changed/cleared the ICP during the fetch: discard the obsolete search.
  if (!current.knowledge.rules.length || recordScope(current) !== batch.scope) return current;
  let next = collapseSpendingDuplicates(current);
  next = importSpending(next, batch.awards, batch.date).state;
  next = importDatedRecords(next, batch.loans.map(loan => ({ recordId: loan.filingId, companyName: loan.debtorName, date: loan.date, title: loan.title, sourceUrl: loan.sourceUrl, category: 'money_moving', sourceType: 'loan_filing', registryPrefix: 'ucc', signalPrefix: 'loan', identity: { registryIds: [`ct-ucc:${loan.filingId}`] } })), batch.date).state;
  const permits = [...(next.permitCandidates ?? [])];
  for (const permit of batch.permits) if (!next.reviewedPermitIds?.includes(permit.permitId) && !permits.some(item => item.permitId === permit.permitId) && ![...next.signals, ...next.reviews.flatMap(review => review.signals)].some(signal => signal.sourceUrl === permit.sourceUrl)) permits.push(permit);
  return { ...next, permitCandidates: permits.slice(-100), publicRecordChecks: { date: batch.date, scope: batch.scope, errors: batch.errors }, spendingCheckedOn: batch.succeeded.awards ? batch.date : undefined, recordsCheckedOn: batch.succeeded.loans && batch.succeeded.permits ? batch.date : undefined, verticalsCheckedOn: batch.errors.length ? undefined : batch.date };
}
export async function importAllVerticals(state: Workspace, asOf: string, sources: Sources) {
  return applyPublicRecords(state, await fetchPublicRecords(state, asOf, sources));
}
