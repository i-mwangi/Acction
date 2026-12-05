import type { Workspace } from '../data/workspace.ts';
import { workspaceView } from './service.ts';
import { verticals } from '../engine/types.ts';
export function commandPreview(state: Workspace, prompt: string, icp: string, asOf: string) {
  if (!prompt.trim() || prompt.length > 2000) throw new Error('Enter a command of up to 2000 characters');
  const view = workspaceView(state, asOf);
  const requested = Number(prompt.match(/\b(\d{1,3})\s+(?:leads|prospects|accounts)\b/i)?.[1] ?? 12);
  const detected = verticals.find(vertical => prompt.toLowerCase().includes(vertical.toLowerCase()));
  const vertical = detected ?? (icp === 'Primary ICP' ? null : icp);
  const accounts = view.accounts.filter(account => (!vertical || account.vertical === vertical) && account.outreachEligible).slice(0, Math.min(100, requested));
  let answer: string;
  if (/set.?up|workspace|decide my icp/i.test(prompt)) answer = 'Start in Knowledge Base: select your Confluence ICP Definition, Sales Playbook and Product Overview. Index explicit rules, review the derived fit scores, then inspect corroborated buying windows in Prospects. Connect Rovo after installing the Forge app.';
  else if (/summari[sz]e|understand my company/i.test(prompt) && !/find|leads|prospects/.test(prompt)) answer = view.knowledge.rules.length ? `Selected context: ${view.knowledge.pages.map(page => page.title).join(', ')}. ${view.knowledge.rules.map(rule => `${rule.key}: ${rule.values.join('; ')}`).join('. ')}.` : 'No ICP rules indexed yet. Open Knowledge Base to select Confluence pages or try the labeled sample workspace.';
  else answer = `${accounts.length} evidence-qualified prospect${accounts.length === 1 ? '' : 's'} available${vertical ? ` in ${vertical}` : ''}${requested > accounts.length ? ` (requested ${requested}; no additional accounts invented)` : ''}. Each has multiple recent operational categories and an open contact window. This local command preview uses deterministic filters; the installed app opens the Rovo Signal Analyst.`;
  return { state: { ...state, recents: [{ prompt, answer, date: asOf }, ...(state.recents ?? [])].slice(0, 20) }, answer, companyIds: accounts.map(account => account.companyId) };
}
