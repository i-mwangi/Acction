import { kvs } from '@forge/kvs';
import { emptyWorkspace } from '../data/workspace';
import type { Workspace } from '../data/workspace';
import { accountIdFromContext } from './identity';
import type { UserContext } from './identity';
import { requireAppLicense } from './licensing';
export type { UserContext } from './identity';
const key = (context: UserContext) => {
  requireAppLicense();
  return `workspace:v1:${accountIdFromContext(context)}`;
};
export async function readWorkspace(context: UserContext): Promise<Workspace> { return await kvs.get<Workspace>(key(context)) ?? emptyWorkspace(); }
export async function changeWorkspace(context: UserContext, change: (state: Workspace) => Workspace): Promise<Workspace> {
  const workspaceKey = key(context), lock = `${workspaceKey}:write-lock`, owner = crypto.randomUUID();
  try { await kvs.set(lock, owner, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 1, unit: 'MINUTES' } }); }
  catch { throw new Error('Another workspace update is in progress. Refresh and retry.'); }
  try {
    const state = change(await readWorkspace(context));
    if (new TextEncoder().encode(JSON.stringify(state)).length > 200_000) throw new Error('Demo workspace storage limit reached');
    await kvs.set(workspaceKey, state);
    return state;
  } finally { if (await kvs.get(lock) === owner) await kvs.delete(lock); }
}
