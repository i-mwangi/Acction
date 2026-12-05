import { kvs } from '@forge/kvs';
import { emptyWorkspace } from '../data/workspace.ts';
import type { Workspace } from '../data/workspace.ts';
export interface UserContext { accountId?: string; moduleKey?: string; extension?: { issue?: { key?: string } } }
const key = (context: UserContext) => { if (!context.accountId) throw new Error('Authenticated account context is required'); return `workspace:v1:${context.accountId}`; };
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
