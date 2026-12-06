import { changeWorkspace, readWorkspace } from './repository';
import type { UserContext } from './repository';
import { workspaceView, draftOutreach, simulateSignal } from '../app/service';
import { ingestSignal } from '../app/workflows';
import type { Signal } from '../engine/types';
const today = () => new Date().toISOString().slice(0, 10);
export async function summarizeIcp(_payload: unknown, context: UserContext) { return (await readWorkspace(context)).knowledge; }
export async function getRankedProspects(payload: { limit?: number; vertical?: string }, context: UserContext) {
  const limit = payload.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Limit must be 1–100');
  const view = workspaceView(await readWorkspace(context), today());
  if (!view.knowledge.rules.length) return { message: 'Confirm your ICP first', accounts: [] as typeof view.accounts };
  return { message: 'Ranked from the confirmed ICP', accounts: view.accounts.filter(account => !payload.vertical || account.vertical === payload.vertical).slice(0, limit) };
}
export async function inspectBuyerTimeline(payload: { companyId: string }, context: UserContext) {
  const account = workspaceView(await readWorkspace(context), today()).accounts.find(account => account.companyId === payload.companyId);
  if (!account) throw new Error('Unknown prospect in your workspace');
  return account;
}
export async function draftSignalOutreach(payload: { companyId: string }, context: UserContext) { return { draft: draftOutreach(await inspectBuyerTimeline(payload, context)), sent: false }; }
export async function simulateIncomingSignal(payload: { companyId: string }, context: UserContext) {
  const state = await changeWorkspace(context, state => simulateSignal(state, payload.companyId, today()));
  return workspaceView(state, today()).accounts.find(account => account.companyId === payload.companyId);
}
export async function ingestOperationalSignal(payload: { signalJson: string; confirmed: boolean }, context: UserContext) {
  if (payload.confirmed !== true) throw new Error('Explicit ingestion confirmation is required');
  if (typeof payload.signalJson !== 'string' || payload.signalJson.length > 10000) throw new Error('Provide a signal JSON object under 10 KB');
  const parsed = JSON.parse(payload.signalJson) as Signal & { companyName?: string; domain?: string };
  const identity = parsed.companyName ? { name: parsed.companyName, domain: parsed.domain } : undefined;
  const state = await changeWorkspace(context, state => ingestSignal(state, parsed, identity));
  return { ingested: state.signals.some(signal => signal.signalId === parsed.signalId), requiresManualReview: state.reviews.some(review => review.status === 'pending' && review.signals.some(signal => signal.signalId === parsed.signalId)), workspaceAccountCount: state.companies.length };
}
