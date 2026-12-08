import { emptyWorkspace } from '../data/workspace';
import type { Workspace } from '../data/workspace';
import { confirmIcp, decideReview, draftOutreach, loadSamples, replaceKnowledge, simulateSignal, workspaceView } from '../app/service';
import { samplePages } from '../data/workspace';
import { workflowActions, workflowMutation } from '../app/actions';
import { commandPreview } from '../app/commands';
import { slackDigest } from '../app/workflows';
import { attribution, proposeWeights } from '../app/workflows';
import { applySpending, collapseSpendingDuplicates, importDatedRecords, recordKeywords, spendingKeyword } from '../app/publicAwards';
import { searchSpending } from '../integrations/spending';
import { searchLoanFilings } from '../integrations/loans';
import { searchPermits } from '../integrations/permits';

// A top-level localhost page is an explicit standalone preview; hosted Forge never falls back to local data.
export const isPreview = ['localhost', '127.0.0.1'].includes(location.hostname) && window.self === window.top;
const localKey = 'acction-preview-v2';
function localRead(): Workspace { const stored = localStorage.getItem(localKey); return stored ? JSON.parse(stored) : emptyWorkspace(); }
export async function getSurface() {
  if (isPreview) {
    const surface = new URLSearchParams(location.search).get('surface');
    return surface === 'profile' || surface === 'studio' ? surface : 'home';
  }
  const { view } = await import('@forge/bridge');
  const context = await view.getContext();
  return context.moduleKey === 'acction-icp-studio' ? 'studio' : context.moduleKey === 'acction-buyer-profile' ? 'profile' : 'home';
}
export async function call<T = unknown>(name: string, payload: Record<string, unknown> = {}): Promise<T> {
  // No metadata argument is passed, so Forge returns the resolver body directly.
  if (!isPreview) {
    const { invoke } = await import('@forge/bridge');
    return await invoke<T>(name, payload) as T;
  }
  const asOf = new Date().toISOString().slice(0, 10);
  let state = localRead();
  const folded = collapseSpendingDuplicates(state);
  if (folded !== state) { state = folded; localStorage.setItem(localKey, JSON.stringify(state)); }
  if (workflowActions.includes(name)) {
    state = workflowMutation(state, name, payload, asOf);
    localStorage.setItem(localKey, JSON.stringify(state));
    return { ...workspaceView(state, asOf), issueKey: 'DEMO-1' } as T;
  }
  switch (name) {
    case 'connectHubSpot':
    case 'syncHubSpot':
    case 'disconnectHubSpot': throw new Error('Connect HubSpot in the installed Forge app. Credentials are never stored in this local preview.');
    case 'getWorkspace': break;
    case 'runCommand': {
      const result = commandPreview(state, String(payload.prompt), String(payload.icp), asOf);
      localStorage.setItem(localKey, JSON.stringify(result.state));
      return { ...result, workspace: { ...workspaceView(result.state, asOf), issueKey: 'DEMO-1' }, state: undefined } as T;
    }
    case 'getInsights': return { attribution: attribution(state, payload.sample === true), proposal: proposeWeights(state, payload.sample === true) } as T;
    case 'slackPreview': return slackDigest(state, asOf) as T;
    case 'refreshWarmPaths': throw new Error('Real Teamwork Graph access requires the installed Forge app. No synthetic paths were added.');
    case 'publishMilestones': throw new Error('Publishing requires an installed app and an admin-connected Teamwork Graph connector.');
    case 'verifyGraphConnection': throw new Error('Graph verification requires an installed Forge app and a connected graph connector.');
    case 'loadSamples': state = loadSamples(state, asOf); break;
    case 'simulateSignal': state = simulateSignal(state, String(payload.companyId), asOf); break;
    case 'decideReview': state = decideReview(state, String(payload.reviewId), String(payload.decision)); break;
    case 'indexSamplePages': state = replaceKnowledge(state, samplePages, asOf); break;
    case 'clearIndex': state = replaceKnowledge(state, [], asOf); break;
    case 'confirmIcp': state = confirmIcp(state, payload, asOf); break;
    case 'watchSpending': {
      if (state.recordsCheckedOn === asOf && state.spendingCheckedOn === asOf) return { workspace: { ...workspaceView(state, asOf), issueKey: 'DEMO-1' } } as T;
      const keywords = recordKeywords(state);
      const awards = await searchSpending(keywords[0] ?? spendingKeyword(state), asOf, globalThis.fetch.bind(globalThis), '/spending');
      const extra = keywords.slice(1);
      const more = extra.length ? (await Promise.all(extra.map(keyword => searchSpending(keyword, asOf, globalThis.fetch.bind(globalThis), '/spending')))).flat() : [];
      const seen = new Set<string>();
      const records = [...awards, ...more].filter(record => seen.has(record.awardId) ? false : (seen.add(record.awardId), true)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
      state = { ...applySpending(state, records, asOf).state };
      localStorage.setItem(localKey, JSON.stringify(state));
      const loans = await searchLoanFilings(keywords, asOf, globalThis.fetch.bind(globalThis), '/loans');
      state = importDatedRecords(state, loans.map(loan => ({ recordId: loan.filingId, companyName: loan.debtorName, date: loan.date, title: loan.title, sourceUrl: loan.sourceUrl, category: 'money_moving', sourceType: 'loan_filing', registryPrefix: 'loan-debtor', signalPrefix: 'loan' })), asOf).state;
      localStorage.setItem(localKey, JSON.stringify(state));
      const permits = await searchPermits(keywords, asOf, globalThis.fetch.bind(globalThis), '/permits');
      state = { ...importDatedRecords(state, permits.map(permit => ({ recordId: permit.permitId, companyName: permit.companyName, date: permit.date, title: permit.title, sourceUrl: permit.sourceUrl, category: 'building', sourceType: 'government', registryPrefix: 'permit-contractor', signalPrefix: 'permit' })), asOf).state, recordsCheckedOn: asOf };
      localStorage.setItem(localKey, JSON.stringify(state));
      return { workspace: { ...workspaceView(state, asOf), issueKey: 'DEMO-1' } } as T;
    }
    case 'listPages': return { pages: samplePages.map(page => ({ id: page.id, title: page.title })), hasMore: false, nextCursor: null } as T;
    case 'indexPages': throw new Error('Live Confluence indexing requires the installed Forge app. Use the labeled sample index in this preview.');
    case 'bindIssue': state = { ...state, issueBindings: { ...state.issueBindings, 'DEMO-1': String(payload.companyId) } }; break;
    case 'draftOutreach': {
      const prospect = workspaceView(state, asOf).accounts.find(account => account.companyId === payload.companyId);
      if (!prospect) throw new Error('Unknown company');
      return draftOutreach(prospect) as T;
    }
    default: throw new Error('Unknown action');
  }
  if (name !== 'getWorkspace') localStorage.setItem(localKey, JSON.stringify(state));
  return { ...workspaceView(state, asOf), issueKey: 'DEMO-1' } as T;
}
export async function openSignalAnalyst(prompt: string) {
  if (isPreview) return false;
  const { rovo } = await import('@forge/bridge');
  if (!await rovo.isEnabled()) throw new Error('Rovo is not enabled on this Atlassian site');
  await rovo.open({ type: 'forge', agentKey: 'acction-signal-analyst', agentName: 'Acction Signal Analyst', prompt });
  return true;
}
