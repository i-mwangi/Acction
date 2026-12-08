import { kvs } from '@forge/kvs';
import api from '@forge/api';
import { readWorkspace, changeWorkspace } from './repository';
import type { UserContext } from './identity';
import { accountIdFromContext } from './identity';
import { collapseSpendingDuplicates } from '../app/publicAwards';
import { importAllVerticals } from '../app/verticalRecords';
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
      if (state.spendingCheckedOn === asOf && state.recordsCheckedOn === asOf && state.verticalsCheckedOn === asOf) {
        if (state !== raw) await changeWorkspace(context, () => state);
        continue;
      }
      const fetchAward = (url: string, init: RequestInit) => api.fetch(url, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: typeof init.body === 'string' ? init.body : '' });
      const fetchGet = (url: string) => api.fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
      const next = await importAllVerticals(state, asOf, { awards: fetchAward, awardsBase: 'https://api.usaspending.gov', loans: fetchGet, loansBase: 'https://data.ct.gov', permits: fetchGet, permitsBase: 'https://data.austintexas.gov' });
      await changeWorkspace(context, () => next);
    } catch { /* one workspace should not stop the daily watch */ }
  }
}
