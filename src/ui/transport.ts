import { emptyWorkspace } from '../data/workspace';
import type { Workspace } from '../data/workspace';
import { confirmIcp, decideReview, draftOutreach, loadSamples, replaceKnowledge, simulateSignal, workspaceView } from '../app/service';
import { samplePages } from '../data/workspace';
import { workflowActions, workflowMutation } from '../app/actions';
import { commandPreview } from '../app/commands';
import { slackDigest } from '../app/workflows';
import { attribution, proposeWeights } from '../app/workflows';
import { collapseSpendingDuplicates } from '../app/publicAwards';
import { applyPublicRecords, fetchPublicRecords, publicRecordsCurrent } from '../app/verticalRecords';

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
    return { ...workspaceView(state, asOf, payload.sampleView === true), issueKey: 'DEMO-1' } as T;
  }
  switch (name) {
    case 'connectHubSpot':
    case 'syncHubSpot':
    case 'disconnectHubSpot': throw new Error('Connect HubSpot in the installed Forge app. Credentials are never stored in this local preview.');
    case 'updateDiscoveryCap': throw new Error('PDL cap changes require the installed Forge app.');
    case 'enrichPeople': throw new Error('Live PDL person enrichment requires the installed Forge app.');
    case 'connectDiscovery':
    case 'disconnectDiscovery': throw new Error('Connect People Data Labs in the installed Forge app. API keys are never stored in this preview.');
    case 'getWorkspace': break;
    case 'runCommand': {
      if (payload.sampleView === true) { const result = commandPreview({ ...state, companies: state.companies.filter(c => c.isSampleData) }, String(payload.prompt), String(payload.icp), asOf); state = { ...state, recents: result.state.recents }; localStorage.setItem(localKey, JSON.stringify(state)); return { ...result, state: undefined, answer: 'Sample Data · ' + result.answer, workspace: { ...workspaceView(state, asOf, true), issueKey: 'DEMO-1' } } as T; }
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
      if (publicRecordsCurrent(state, asOf)) return { workspace: { ...workspaceView(state, asOf, payload.sampleView === true), issueKey: 'DEMO-1' } } as T;
      const batch = await fetchPublicRecords(state, asOf, { awards: globalThis.fetch.bind(globalThis), awardsBase: '/spending', loans: globalThis.fetch.bind(globalThis), loansBase: '/loans', permits: globalThis.fetch.bind(globalThis), permitsBase: '/permits' });
      state = applyPublicRecords(localRead(), batch);
      localStorage.setItem(localKey, JSON.stringify(state));
      return { workspace: { ...workspaceView(state, asOf, payload.sampleView === true), issueKey: 'DEMO-1' } } as T;
    }
    case 'listPages': return { pages: samplePages.map(page => ({ id: page.id, title: page.title })), hasMore: false, nextCursor: null } as T;
    case 'indexPages': throw new Error('Live Confluence indexing requires the installed Forge app. Use the labeled sample index in this preview.');
    case 'bindIssue': state = { ...state, issueBindings: { ...state.issueBindings, 'DEMO-1': String(payload.companyId) } }; break;
    case 'draftOutreach': {
      const prospect = workspaceView(state, asOf, payload.sampleView === true).accounts.find(account => account.companyId === payload.companyId);
      if (!prospect) throw new Error('Unknown company');
      return draftOutreach(prospect) as T;
    }
    default: throw new Error('Unknown action');
  }
  if (name !== 'getWorkspace') localStorage.setItem(localKey, JSON.stringify(state));
  return { ...workspaceView(state, asOf, payload.sampleView === true), issueKey: 'DEMO-1' } as T;
}
export async function openSignalAnalyst(prompt: string) {
  if (isPreview) return false;
  const { rovo } = await import('@forge/bridge');
  if (!await rovo.isEnabled()) throw new Error('Rovo is not enabled on this Atlassian site');
  await rovo.open({ type: 'forge', agentKey: 'acction-signal-analyst', agentName: 'Acction Signal Analyst', prompt });
  return true;
}
