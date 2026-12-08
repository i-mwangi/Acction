import { kvs } from '@forge/kvs';
import api from '@forge/api';
import { readWorkspace, changeWorkspace } from './repository';
import type { UserContext } from './identity';
import { accountIdFromContext } from './identity';
import { applySpending, collapseSpendingDuplicates, importDatedRecords, recordKeywords } from '../app/publicAwards';
import { searchSpending } from '../integrations/spending';
import { searchLoanFilings } from '../integrations/loans';
import { searchPermits } from '../integrations/permits';
import type { Workspace } from '../data/workspace';

const watchersKey = 'spending:watchers';

export async function rememberSpendingWatch(context: UserContext, state: Workspace) {
  if (!state.knowledge.rules.length) return;
  const id = accountIdFromContext(context);
  const current = (await kvs.get<string[]>(watchersKey)) ?? [];
  if (current.includes(id)) return;
  await kvs.set(watchersKey, [...current, id].slice(-500));
}

export async function watch() {
  const ids = (await kvs.get<string[]>(watchersKey)) ?? [];
  const asOf = new Date().toISOString().slice(0, 10);
  for (const accountId of ids) {
    try {
      const context = { accountId };
      const raw = await readWorkspace(context);
      const state = collapseSpendingDuplicates(raw);
      if (state.spendingCheckedOn === asOf && state.recordsCheckedOn === asOf) {
        if (state !== raw) await changeWorkspace(context, () => state);
        continue;
      }
      const keywords = recordKeywords(state);
      let next = state;
      const fetchAward = (url: string, init: RequestInit) => api.fetch(url, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: typeof init.body === 'string' ? init.body : '' });
      const batches = await Promise.all(keywords.map(keyword => searchSpending(keyword, asOf, fetchAward, 'https://api.usaspending.gov')));
      const seen = new Set<string>();
      const records = batches.flat().filter(record => seen.has(record.awardId) ? false : (seen.add(record.awardId), true)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
      next = applySpending(next, records, asOf).state;
      const fetchGet = (url: string) => api.fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
      const loans = await searchLoanFilings(keywords, asOf, fetchGet, 'https://data.ct.gov');
      next = importDatedRecords(next, loans.map(loan => ({ recordId: loan.filingId, companyName: loan.debtorName, date: loan.date, title: loan.title, sourceUrl: loan.sourceUrl, category: 'money_moving' as const, sourceType: 'loan_filing' as const, registryPrefix: 'loan-debtor', signalPrefix: 'loan' })), asOf).state;
      try {
        const permits = await searchPermits(keywords, asOf, fetchGet, 'https://data.austintexas.gov');
        next = { ...importDatedRecords(next, permits.map(permit => ({ recordId: permit.permitId, companyName: permit.companyName, date: permit.date, title: permit.title, sourceUrl: permit.sourceUrl, category: 'building' as const, sourceType: 'government' as const, registryPrefix: 'permit-contractor', signalPrefix: 'permit' })), asOf).state, recordsCheckedOn: asOf };
      } catch { /* awards and loan filings are kept; permits are tried again on the next run */ }
      await changeWorkspace(context, () => next);
    } catch { /* one workspace should not stop the daily watch */ }
  }
}
