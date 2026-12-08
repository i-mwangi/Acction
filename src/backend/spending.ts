import { kvs } from '@forge/kvs';
import api from '@forge/api';
import { readWorkspace, changeWorkspace } from './repository';
import type { UserContext } from './identity';
import { accountIdFromContext } from './identity';
import { applySpending, collapseSpendingDuplicates, spendingKeyword } from '../app/publicAwards';
import { searchSpending } from '../integrations/spending';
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
      if (state.spendingCheckedOn === asOf) {
        if (state !== raw) await changeWorkspace(context, () => state);
        continue;
      }
      const keyword = spendingKeyword(state);
      const records = await searchSpending(keyword, asOf, (url, init) => api.fetch(url, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: typeof init.body === 'string' ? init.body : '' }), 'https://api.usaspending.gov');
      const next = applySpending(state, records, asOf);
      await changeWorkspace(context, () => next.state);
    } catch { /* one workspace should not stop the daily watch */ }
  }
}
