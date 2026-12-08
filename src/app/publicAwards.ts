import { normalizeName } from '../engine/resolveEntity';
import type { Signal, Vertical } from '../engine/types';
import { verticals } from '../engine/types';
import type { PublicAward } from '../integrations/usaspending';
import type { Workspace } from '../data/workspace';
import { dateValue } from '../engine/sequenceReasoner';
import { ingestSignal } from './workflows';

export function awardKeyword(state: Workspace) {
  if (!state.knowledge.rules.length) throw new Error('Confirm your ICP before checking public awards.');
  const industry = state.knowledge.rules.find(rule => rule.key === 'industries')?.values[0];
  if (!industry) throw new Error('Confirm an industry before checking public awards.');
  return industry;
}

export function importContractAwards(state: Workspace, awards: PublicAward[], vertical: string, asOf: string): { state: Workspace; imported: number } {
  awardKeyword(state);
  if (!(verticals as readonly string[]).includes(vertical)) throw new Error('Choose a supported vertical');
  const today = dateValue(asOf);
  let next = state;
  let imported = 0;
  for (const award of awards.slice(0, 8)) {
    const source = new URL(award.sourceUrl);
    if (source.protocol !== 'https:' || source.hostname !== 'www.usaspending.gov' || source.username || source.password) throw new Error('Award source must be a USAspending page');
    if (!/^[A-Za-z0-9-]{3,40}$/.test(award.awardId) || dateValue(award.date) > today || !normalizeName(award.recipientName)) continue;
    const signalId = `usa-${award.awardId}`;
    if (next.signals.some(signal => signal.signalId === signalId)) continue;
    const registryId = `usaspending-recipient:${normalizeName(award.recipientName)}`;
    let company = next.companies.find(item => item.registryIds?.includes(registryId));
    if (!company) {
      company = { companyId: `comp_${crypto.randomUUID()}`, name: award.recipientName, vertical: vertical as Vertical, isSampleData: false, registryIds: [registryId] };
      next = { ...next, companies: [...next.companies, company] };
    }
    const signal: Signal = { signalId, companyId: company.companyId, category: 'contracts', sourceType: 'contract_award', date: award.date, title: award.title, sourceUrl: source.toString(), isSampleData: false };
    next = ingestSignal(next, signal);
    imported += 1;
  }
  return { state: next, imported };
}
