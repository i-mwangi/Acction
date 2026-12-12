import { enrichPeople } from './people';
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { readWorkspace, changeWorkspace } from './repository';
import { emptyWorkspace } from '../data/workspace';
import type { Workspace } from '../data/workspace';
import { confirmIcp, decideReview, draftOutreach, loadSamples, replaceKnowledge, simulateSignal, workspaceView } from '../app/service';
import { storageToText } from '../engine/knowledge';
import type { KnowledgePage } from '../engine/knowledge';
import { workflowActions, workflowMutation } from '../app/actions';
import { attribution, proposeWeights, slackDigest } from '../app/workflows';
import { commandPreview } from '../app/commands';
import { refreshWarmPaths, publishMilestones, verifyGraphConnection } from './graph';
import { requireAppLicense } from './licensing';
import { connectHubSpot, syncHubSpot, disconnectHubSpot, syncHubSpotIfConnected } from './hubspot';
import { rememberSpendingWatch, refreshPublicRecords } from './spending';
import { connectDiscovery, disconnectDiscovery, discoverIfConnected, updateDiscoveryCap } from './discovery';

const resolver = new Resolver();
type Request = { payload: Record<string, unknown>; context: { accountId?: string; moduleKey?: string; extension?: { issue?: { key?: string } } } };
const today = () => new Date().toISOString().slice(0, 10);
const text = (value: unknown) => { if (typeof value !== 'string' || !value.trim() || value.length > 200) throw new Error('Invalid identifier'); return value; };
const read = (request: Request) => readWorkspace(request.context);
const mutate = async (request: Request, change: (state: Workspace) => Workspace) => response(request, await changeWorkspace(request.context, change));
function response(request: Request, state: Workspace) {
  return { ...workspaceView(state, today(), request.payload.sampleView === true), issueKey: request.context.extension?.issue?.key ?? null };
}
resolver.define('getWorkspace', async (request: Request) => {
  const state = await read(request);
  await rememberSpendingWatch(request.context, state);
  return response(request, state);
});
resolver.define('loadSamples', async (request: Request) => mutate(request, state => loadSamples(state, today())));
resolver.define('simulateSignal', async (request: Request) => mutate(request, state => simulateSignal(state, text(request.payload.companyId), today())));
resolver.define('decideReview', async (request: Request) => mutate(request, state => decideReview(state, text(request.payload.reviewId), text(request.payload.decision))));
resolver.define('bindIssue', async (request: Request) => {
  const issueKey = request.context.extension?.issue?.key;
  if (!issueKey || request.context.moduleKey !== 'acction-buyer-profile') throw new Error('Open Buyer evidence inside a Jira issue to link it');
  const companyId = text(request.payload.companyId);
  return mutate(request, state => {
    if (!state.companies.some(company => company.companyId === companyId)) throw new Error('Unknown company');
    return { ...state, issueBindings: { ...state.issueBindings, [issueKey]: companyId } };
  });
});
resolver.define('draftOutreach', async (request: Request) => {
  const state = await read(request);
  const prospect = workspaceView(state, today(), request.payload.sampleView === true).accounts.find(account => account.companyId === request.payload.companyId);
  if (!prospect) throw new Error('Unknown company');
  return draftOutreach(prospect);
});
resolver.define('listPages', async (request: Request) => {
  const cursor = request.payload.cursor;
  if (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 4000)) throw new Error('Invalid page cursor');
  // Deliberately request as the viewing user, never elevate private-page access to the app identity.
  const path = cursor ? route`/wiki/api/v2/pages?limit=100&cursor=${cursor}` : route`/wiki/api/v2/pages?limit=100`;
  const response = await api.asUser().requestConfluence(path, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Confluence page access failed (${response.status}). Connect Confluence and grant page read access.`);
  const body = await response.json();
  const nextCursor = body._links?.next ? new URL(body._links.next, 'https://confluence.invalid').searchParams.get('cursor') : null;
  return { pages: body.results.map((page: { id: string; title: string }) => ({ id: page.id, title: page.title })), hasMore: !!nextCursor, nextCursor };
});
resolver.define('indexPages', async (request: Request) => {
  const ids = request.payload.pageIds;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 20 || ids.some(id => typeof id !== 'string' || !/^\d+$/.test(id)) || new Set(ids).size !== ids.length) throw new Error('Select 1–20 unique numeric page IDs');
  const pages: KnowledgePage[] = [];
  let bytes = 0;
  for (const id of ids) {
    const response = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${id}?body-format=storage`, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Cannot read selected page ${id} (${response.status}); previous index was kept.`);
    const page = await response.json();
    const text = storageToText(page.body?.storage?.value ?? '');
    bytes += new TextEncoder().encode(text).length;
    if (bytes > 1_000_000) throw new Error('Selected pages exceed the 1 MB indexing batch limit');
    pages.push({ id: String(page.id), title: page.title, version: page.version?.number ?? 1, text, isSampleData: false });
  }
  return mutate(request, state => replaceKnowledge(state, pages, today()));
});
resolver.define('clearIndex', async (request: Request) => mutate(request, state => replaceKnowledge(state, [], today())));
resolver.define('watchSpending', async (request: Request) => ({ workspace: response(request, await refreshPublicRecords(request.context)) }));
resolver.define('confirmIcp', async (request: Request) => {
  const state = await changeWorkspace(request.context, current => confirmIcp(current, request.payload, today()));
  await rememberSpendingWatch(request.context, state);
  return response(request, state);
});
resolver.define('readPages', async (request: Request) => {
  const ids = request.payload.pageIds;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 20 || ids.some(id => typeof id !== 'string' || !/^\d+$/.test(id)) || new Set(ids).size !== ids.length) throw new Error('Select 1–20 unique numeric page IDs');
  const chunks: string[] = [];
  for (const id of ids) {
    const pageResponse = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${id}?body-format=storage`, { headers: { Accept: 'application/json' } });
    if (!pageResponse.ok) throw new Error(`Cannot read selected page ${id} (${pageResponse.status}).`);
    const page = await pageResponse.json();
    chunks.push(`${page.title}\n${storageToText(page.body?.storage?.value ?? '')}`);
  }
  const text = chunks.join('\n\n');
  if (text.length > 20_000) throw new Error('Selected pages exceed 20,000 characters. Choose fewer pages.');
  return { text };
});
for (const action of workflowActions) resolver.define(action, async (request: Request) => mutate(request, state => workflowMutation(state, action, request.payload, today())));
resolver.define('getInsights', async (request: Request) => { const state = await read(request); return { attribution: attribution(state, request.payload.sample === true), proposal: proposeWeights(state, request.payload.sample === true) }; });
resolver.define('slackPreview', async (request: Request) => slackDigest(await read(request), today()));
resolver.define('connectHubSpot', async (request: Request) => response(request, await connectHubSpot(request.context, request.payload)));
resolver.define('syncHubSpot', async (request: Request) => response(request, await syncHubSpot(request.context)));
resolver.define('disconnectHubSpot', async (request: Request) => response(request, await disconnectHubSpot(request.context)));
import { configureProspeo, completeBuyer } from './prospeo';
resolver.define('configureProspeo', async (r:Request)=>response(r,await configureProspeo(r.context,r.payload)));
resolver.define('completeBuyer', async (r:Request)=>response(r,await completeBuyer(r.context,text(r.payload.companyId))));
resolver.define('connectDiscovery', async (request: Request) => response(request, await connectDiscovery(request.context, request.payload)));
resolver.define('updateDiscoveryCap', async (request: Request) => response(request, await updateDiscoveryCap(request.context, request.payload)));
resolver.define('enrichPeople', async (request: Request) => { const result = await enrichPeople(request.context, request.payload); return { workspace: response(request, result.state), message: result.message, retryAfterMs:result.retryAfterMs, attempted:result.attempted, enriched:result.enriched, stopped:result.stopped, details:result.details }; });
resolver.define('disconnectDiscovery', async (request: Request) => response(request, await disconnectDiscovery(request.context)));
resolver.define('runCommand', async (request: Request) => {
  const prompt = request.payload.prompt, icp = request.payload.icp;
  if (typeof prompt !== 'string' || typeof icp !== 'string') throw new Error('Prompt and ICP are required');
  if (request.payload.sampleView === true) {
    const state = await read(request);
    const result = commandPreview({ ...state, companies: state.companies.filter(company => company.isSampleData) }, prompt, icp, today());
    return { intent: result.intent, requested: result.requested, answer: 'Sample Data · ' + result.answer, companyIds: result.companyIds, workspace: response(request, await changeWorkspace(request.context, current => ({ ...current, recents: result.state.recents }))) };
  }
  let syncWarning = '';
  if (/find|leads|prospects|accounts/i.test(prompt)) {
    try { await syncHubSpotIfConnected(request.context); }
    catch { syncWarning = 'HubSpot sync was unavailable. Showing previously stored results. '; }
    try { syncWarning += await discoverIfConnected(request.context, prompt, icp); }
    catch (error) { syncWarning += `${error instanceof Error ? error.message : 'Worldwide discovery was unavailable.'} Showing stored results. `; }
  }
  const state = await changeWorkspace(request.context, state => {
    const result = commandPreview(state, prompt, icp, today());
    return { ...result.state, recents: result.state.recents.map((recent, index) => index === 0 ? { ...recent, answer: syncWarning + result.answer } : recent) };
  });
  const result = commandPreview(state, prompt, icp, today());
  return { intent: result.intent, requested: result.requested, answer: syncWarning + result.answer, companyIds: result.companyIds, workspace: response(request, state) };
});
resolver.define('refreshWarmPaths', async (request: Request) => response(request, await refreshWarmPaths(request.context, text(request.payload.companyId), String(request.payload.documentAri))));
resolver.define('publishMilestones', async (request: Request) => response(request, await publishMilestones(request.context, text(request.payload.companyId))));
resolver.define('verifyGraphConnection', async (request: Request) => response(request, await verifyGraphConnection(request.context, request.payload.confirmed)));
const resolve = resolver.getDefinitions();
export const handler = async (...args: Parameters<typeof resolve>) => {
  requireAppLicense();
  return resolve(...args);
};
