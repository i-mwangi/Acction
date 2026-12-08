import { normalizeName } from '../engine/resolveEntity';
import type { Category, Signal, Source, Vertical } from '../engine/types';
import { verticals } from '../engine/types';
import type { SpendingRecord } from '../integrations/spending';
import type { Workspace } from '../data/workspace';
import { dateValue } from '../engine/sequenceReasoner';
import { ingestSignal } from './workflows';

const spendingHosts = new Set(['www.usaspending.gov']);

const skippedWords = new Set(['production', 'services', 'systems', 'equipment', 'company', 'industry', 'business', 'management', 'solutions', 'control', 'controls']);

export function spendingKeyword(state: Workspace) {
  const [keyword] = recordKeywords(state);
  if (!keyword) throw new Error('Confirm an industry before spending records are watched.');
  return keyword;
}

export function recordKeywords(state: Workspace) {
  if (!state.knowledge.rules.length) throw new Error('Confirm your ICP before spending records are watched.');
  const terms: string[] = [];
  const seen = new Set<string>();
  const add = (value: string) => {
    const term = value.replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    const key = term.toLowerCase();
    if (term.length < 4 || term.length > 40 || seen.has(key)) return;
    seen.add(key);
    terms.push(term);
  };
  const rules = [...state.knowledge.rules.filter(rule => rule.key === 'industries'), ...state.knowledge.rules.filter(rule => rule.key === 'pains')];
  for (const rule of rules) {
    for (const value of rule.values) {
      for (const word of value.split(/[^A-Za-z0-9]+/)) {
        if (!skippedWords.has(word.toLowerCase())) add(word);
      }
    }
  }
  if (!terms.length) throw new Error('Confirm an industry before spending records are watched.');
  return terms.slice(0, 4);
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

export function importSpending(state: Workspace, records: SpendingRecord[], asOf: string, vertical: Vertical = spendingVertical(spendingKeyword(state))): { state: Workspace; imported: number } {
  const industry = vertical;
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
      company = { companyId: `comp_${crypto.randomUUID()}`, name: record.recipientName, vertical, industry, isSampleData: false, registryIds: [registryId] };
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

const recordHosts = new Set(['www.usaspending.gov', 'data.ct.gov', 'abc.austintexas.gov']);

export const verticalQueries: { vertical: Vertical; keyword: string }[] = [
  { vertical: 'Manufacturing', keyword: 'Manufacturing' },
  { vertical: 'Fintech', keyword: 'payment' },
  { vertical: 'Legal/Notary', keyword: 'Legal' },
  { vertical: 'Insurance', keyword: 'Insurance' },
  { vertical: 'Healthcare', keyword: 'health' },
  { vertical: 'Tech Infrastructure', keyword: 'infrastructure' },
];

export function importDatedRecords(state: Workspace, records: { recordId: string; companyName: string; date: string; title: string; sourceUrl: string; category: Category; sourceType: Source; registryPrefix: string; signalPrefix: string }[], asOf: string, vertical: Vertical = spendingVertical(spendingKeyword(state))) {
  const industry = vertical;
  const today = dateValue(asOf);
  let next = state;
  let imported = 0;
  for (const record of records.slice(0, 8)) {
    const source = new URL(record.sourceUrl);
    if (source.protocol !== 'https:' || !recordHosts.has(source.hostname) || source.username || source.password) throw new Error('Spending source page is not recognized');
    if (!/^[A-Za-z0-9-]{3,40}$/.test(record.recordId) || dateValue(record.date) > today || !normalizeName(record.companyName)) continue;
    const signalId = `${record.signalPrefix}-${record.recordId}`;
    const recipient = normalizeName(record.companyName);
    if (next.signals.some(signal => signal.signalId === signalId || signal.sourceUrl === source.toString())) continue;
    const registryId = `${record.registryPrefix}:${recipient}`;
    let company = next.companies.find(item => !item.isSampleData && (item.registryIds?.includes(registryId) || normalizeName(item.name) === recipient));
    if (!company) {
      company = { companyId: `comp_${crypto.randomUUID()}`, name: record.companyName, vertical, industry, isSampleData: false, registryIds: [registryId] };
      next = { ...next, companies: [...next.companies, company] };
    } else if (!company.registryIds?.includes(registryId)) {
      const registryIds = [...(company.registryIds ?? []), registryId];
      company = { ...company, registryIds };
      next = { ...next, companies: next.companies.map(item => item.companyId === company!.companyId ? company! : item) };
    }
    const signal: Signal = { signalId, companyId: company.companyId, category: record.category, sourceType: record.sourceType, date: record.date, title: record.title, sourceUrl: source.toString(), isSampleData: false };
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
