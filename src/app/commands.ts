import type { Workspace } from '../data/workspace';
import { workspaceView } from './service';
import { verticals } from '../engine/types';
import { discoveryFilters, matchesDiscovery } from './discovery';
export const selectedIcp = (prompt: string, icp: string) => verticals.find(vertical => prompt.toLowerCase().includes(vertical.toLowerCase())) ?? icp;
export function commandPreview(state: Workspace, prompt: string, icp: string, asOf: string) {
  if (!prompt.trim() || prompt.length > 2000) throw new Error('Enter a command of up to 2000 characters');
  const view = workspaceView(state, asOf);
  const requested = Number(prompt.match(/\b(\d{1,3})\s+(?:leads|prospects|accounts)\b/i)?.[1] ?? 12);
  const detected = verticals.find(vertical => prompt.toLowerCase().includes(vertical.toLowerCase()));
  const vertical = detected ?? (icp === 'Primary ICP' ? null : icp);
  const accounts = view.accounts.filter(account => {
    if (account.isSampleData) return !vertical || account.vertical === vertical;
    try { return matchesDiscovery(account, discoveryFilters(state, selectedIcp(prompt, icp))); } catch { return false; }
  }).slice(0, Math.min(100, requested));
  const intent: 'discover' | 'summary' | 'setup' = /set.?up|workspace|decide my icp/i.test(prompt) ? 'setup' : /summari[sz]e|understand my company/i.test(prompt) && !/find|leads|prospects/i.test(prompt) ? 'summary' : 'discover';
  const qualified = accounts.filter(account => account.outreachEligible).length;
  const icpConfirmed = view.knowledge.rules.length > 0;
  let answer: string;
  let companyIds = accounts.map(account => account.companyId);
  if (intent === 'discover' && !icpConfirmed) {
    answer = 'Confirm your ICP first. Describe what you sell and confirm the proposed industries, sizes, technologies, roles, and pains. No prospects are ranked until then.';
    companyIds = [];
  } else if (/set.?up|workspace|decide my icp/i.test(prompt)) answer = 'Describe what you sell in the notes box, or select Confluence pages and read them into the proposal. Confirm the five fields before ranking. Labeled page rules still score accounts after you index them.';
  else if (/summari[sz]e|understand my company/i.test(prompt) && !/find|leads|prospects/.test(prompt)) answer = view.knowledge.rules.length ? `Selected context: ${view.knowledge.pages.map(page => page.title).join(', ')}. ${view.knowledge.rules.map(rule => `${rule.key}: ${rule.values.join('; ')}`).join('. ')}.` : 'No ICP rules indexed yet. Open Knowledge Base to select Confluence pages or try the labeled sample workspace.';
  else answer = `${accounts.length} evidence-qualified prospect${accounts.length === 1 ? '' : 's'} available${vertical ? ` in ${vertical}` : ''}${requested > accounts.length ? ` (requested ${requested}; no additional accounts invented)` : ''}. Each has multiple recent operational categories and an open contact window. Results are ranked from stored company profiles and dated evidence.`;
  if (intent === 'discover' && icpConfirmed && (qualified !== accounts.length || accounts.length === 0)) answer = `${accounts.length} stored prospects match${vertical ? ` in ${vertical}` : ''}; ${qualified} have corroborated buying evidence. Other records remain on the watchlist. Requested ${requested}; missing accounts and contact details were not invented.`;
  if (intent === 'discover' && icpConfirmed && accounts.length === 0) answer = `No stored companies match the selected ICP. Requested ${requested}; no company profiles or buying evidence were invented. Use Show all leads to inspect other stored companies.`;
  return { intent, requested, state: { ...state, recents: [{ prompt, answer, date: asOf, intent, icp, companyIds }, ...(state.recents ?? [])].slice(0, 20) }, answer, companyIds };
}
