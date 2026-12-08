import { normalizeName } from '../engine/resolveEntity';
import type { Signal, Vertical } from '../engine/types';
import { verticals } from '../engine/types';
import type { SpendingRecord } from '../integrations/spending';
import type { Workspace } from '../data/workspace';
import { dateValue } from '../engine/sequenceReasoner';
import { ingestSignal } from './workflows';

const spendingHosts = new Set(['www.usaspending.gov']);

export function spendingKeyword(state: Workspace) {
  if (!state.knowledge.rules.length) throw new Error('Confirm your ICP before spending records are watched.');
  const industry = state.knowledge.rules.find(rule => rule.key === 'industries')?.values[0];
  if (!industry) throw new Error('Confirm an industry before spending records are watched.');
  return industry;
}

export function spendingVertical(industry: string): Vertical {
  const named = verticals.find(item => industry.toLowerCase().includes(item.toLowerCase()));
  if (named) return named;
  if (/health/i.test(industry)) return 'Healthcare';
  if (/insur/i.test(industry)) return 'Insurance';
  if (/fintech|bank|payment/i.test(industry)) return 'Fintech';
  if (/legal|notary/i.test(industry)) return 'Legal/Notary';
  if (/infrastructure|data.?cent/i.test(industry)) return 'Tech Infrastructure';
  return 'Manufacturing';
}

export function importSpending(state: Workspace, records: SpendingRecord[], asOf: string): { state: Workspace; imported: number } {
  const vertical = spendingVertical(spendingKeyword(state));
  const today = dateValue(asOf);
  let next = state;
  let imported = 0;
  for (const record of records.slice(0, 8)) {
    const source = new URL(record.sourceUrl);
    if (source.protocol !== 'https:' || !spendingHosts.has(source.hostname) || source.username || source.password) throw new Error('Spending source page is not recognized');
    if (!/^[A-Za-z0-9-]{3,40}$/.test(record.awardId) || dateValue(record.date) > today || !normalizeName(record.recipientName)) continue;
    const signalId = `spend-${record.awardId}`;
    const recipient = normalizeName(record.recipientName);
    if (next.signals.some(signal => signal.signalId === signalId || signal.signalId === `usa-${record.awardId}` || signal.sourceUrl === source.toString())) continue;
    const registryId = `spending-recipient:${recipient}`;
    let company = next.companies.find(item => item.registryIds?.some(id => id === registryId || id === `usaspending-recipient:${recipient}`) || normalizeName(item.name) === recipient);
    if (!company) {
      company = { companyId: `comp_${crypto.randomUUID()}`, name: record.recipientName, vertical, industry: spendingKeyword(state), isSampleData: false, registryIds: [registryId] };
      next = { ...next, companies: [...next.companies, company] };
    } else if (!company.registryIds?.includes(registryId)) {
      const registryIds = [...(company.registryIds ?? []), registryId];
      company = { ...company, registryIds };
      next = { ...next, companies: next.companies.map(item => item.companyId === company!.companyId ? company! : item) };
    }
    const signal: Signal = { signalId, companyId: company.companyId, category: 'contracts', sourceType: 'contract_award', date: record.date, title: record.title, sourceUrl: source.toString(), isSampleData: false };
    next = ingestSignal(next, signal);
    imported += 1;
  }
  return { state: next, imported };
}

export function collapseSpendingDuplicates(state: Workspace): Workspace {
  const seen = new Set<string>();
  const signals = state.signals.filter(signal => {
    const award = /^(?:usa|spend)-(.+)$/.exec(signal.signalId)?.[1];
    if (!award) return true;
    if (seen.has(award)) return false;
    seen.add(award);
    return true;
  });
  const kept = new Map<string, string>();
  const drop = new Set<string>();
  for (const company of state.companies) {
    const spending = company.registryIds?.some(id => id.startsWith('spending-recipient:') || id.startsWith('usaspending-recipient:'));
    if (!spending) continue;
    const name = normalizeName(company.name);
    const existing = kept.get(name);
    if (!existing) kept.set(name, company.companyId);
    else drop.add(company.companyId);
  }
  if (signals.length === state.signals.length && drop.size === 0) return state;
  const owner = (companyId: string) => drop.has(companyId) ? kept.get(normalizeName(state.companies.find(company => company.companyId === companyId)?.name ?? '')) ?? companyId : companyId;
  return {
    ...state,
    companies: state.companies.filter(company => !drop.has(company.companyId)),
    signals: signals.map(signal => ({ ...signal, companyId: owner(signal.companyId) })),
    contacts: state.contacts.filter(contact => !drop.has(contact.companyId)).map(contact => ({ ...contact, companyId: owner(contact.companyId) })),
  };
}

export function applySpending(state: Workspace, records: SpendingRecord[], asOf: string) {
  const imported = importSpending(collapseSpendingDuplicates(state), records, asOf);
  return { state: { ...imported.state, spendingCheckedOn: asOf }, imported: imported.imported };
}
