import { nameSimilarity, normalizeName, resolveEntity } from '../engine/resolveEntity';
import type { Category, Identity, Signal, Source, Vertical } from '../engine/types';

import type { SpendingRecord } from '../integrations/spending';
import type { Workspace } from '../data/workspace';
import { dateValue } from '../engine/sequenceReasoner';
import { ingestSignal } from './workflows';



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
    for (const value of rule.values) add(value);
  }
  if (!terms.length) throw new Error('Confirm an industry before spending records are watched.');
  return terms.slice(0, 4);
}

export function importSpending(state: Workspace, records: SpendingRecord[], asOf: string, _searchVertical?: Vertical): { state: Workspace; imported: number } {
  return importDatedRecords(state, records.map(record => ({ recordId: record.awardId, companyName: record.recipientName, date: record.date, title: record.title, sourceUrl: record.sourceUrl, category: 'contracts', sourceType: 'contract_award', registryPrefix: 'award', signalPrefix: 'spend' })), asOf);
}

const recordHosts = new Set(['www.usaspending.gov', 'data.ct.gov', 'abc.austintexas.gov']);


export function importDatedRecords(state: Workspace, records: { recordId: string; companyName: string; date: string; title: string; sourceUrl: string; category: Category; sourceType: Source; registryPrefix: string; signalPrefix: string; identity?: Omit<Identity, 'name'> }[], asOf: string, _searchVertical?: Vertical) {
  const today = dateValue(asOf);
  let next = state;
  let imported = 0;
  for (const record of records.slice(0, 8)) {
    const source = new URL(record.sourceUrl);
    if (source.protocol !== 'https:' || !recordHosts.has(source.hostname) || source.username || source.password) throw new Error('Spending source page is not recognized');
    if (!/^[A-Za-z0-9-]{3,40}$/.test(record.recordId) || dateValue(record.date) > today || !normalizeName(record.companyName)) continue;
    const signalId = `${record.signalPrefix}-${record.recordId}`;
    if ([...next.signals, ...next.reviews.flatMap(review => review.signals)].some(signal => signal.signalId === signalId || signal.sourceUrl === source.toString())) continue;
    const incoming = { name: record.companyName, ...record.identity };
    // Legacy name-derived IDs are not independent evidence of company identity.
    const candidates = next.companies.filter(item => !item.isSampleData).map(item => ({ ...item, registryIds: item.registryIds?.filter(id => !/^(?:usa)?spending-recipient:|^loan-debtor:|^permit-contractor:/.test(id)) }));
    const resolution = resolveEntity(incoming, candidates);
    const matched = resolution.status === 'matched' && resolution.candidates[0].similarity >= .88;
    const companyId = matched ? resolution.companyId! : `comp_${crypto.randomUUID()}`;
    const signal: Signal = { signalId, companyId, category: record.category, sourceType: record.sourceType, date: record.date, title: record.title, sourceUrl: source.toString(), isSampleData: false };
    if (!matched && resolution.status !== 'new') {
      const candidate = [...resolution.candidates].sort((a, b) => b.similarity - a.similarity)[0];
      next = { ...next, reviews: [...next.reviews, { reviewId: `public:${signalId}`, incoming, targetCompanyId: candidate.companyId, similarity: candidate.similarity, signals: [{ ...signal, companyId: candidate.companyId }], status: 'pending', isSampleData: false }] };
      continue;
    }
    if (!matched) next = { ...next, companies: [...next.companies, { ...incoming, companyId, vertical: 'Unclassified', isSampleData: false }] };
    next = ingestSignal(next, signal);
    imported += 1;
  }
  return { state: next, imported };
}

export function collapseSpendingDuplicates(state: Workspace): Workspace {
  const seen = new Map<string, Signal>();
  const redirects = new Map<string, string>();
  const signals = state.signals.filter(signal => {
    const award = /^(?:usa|spend)-(.+)$/.exec(signal.signalId)?.[1];
    if (!award) return true;
    const key = `${signal.sourceUrl}|${signal.date}|${signal.title}`;
    const previous = seen.get(key);
    const a = state.companies.find(company => company.companyId === previous?.companyId);
    const b = state.companies.find(company => company.companyId === signal.companyId);
    const identity = (company: NonNullable<typeof a>) => ({ ...company, registryIds: company.registryIds?.filter(id => !/^(?:usa)?spending-recipient:|^loan-debtor:|^permit-contractor:/.test(id)) });
    const anchored = a && b && resolveEntity(identity(a), [identity(b)]).status === 'matched';
    if (previous && a && b && a.isSampleData === b.isSampleData && nameSimilarity(a.name, b.name) >= .88 && (a.companyId === b.companyId || anchored) && !(a.domain && b.domain && a.domain !== b.domain)) {
      if (a.companyId !== b.companyId) redirects.set(b.companyId, a.companyId);
      return false;
    }
    seen.set(key, signal);
    return true;
  });
  if (signals.length === state.signals.length) return state;
  const owner = (id: string) => { const visited = new Set<string>(); while (redirects.has(id) && !visited.has(id)) { visited.add(id); id = redirects.get(id)!; } return id; };
  return {
    ...state,
    companies: state.companies.filter(company => !redirects.has(company.companyId)).map(company => {
      const copies = state.companies.filter(copy => redirects.has(copy.companyId) && owner(copy.companyId) === company.companyId);
      if (!copies.length) return company;
      const combined = copies.reduce((merged, copy) => ({ ...copy, ...Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== undefined)) }), company);
      return { ...combined, registryIds: [...new Set([...(company.registryIds ?? []), ...copies.flatMap(copy => copy.registryIds ?? [])])] };
    }),
    signals: signals.map(signal => ({ ...signal, companyId: owner(signal.companyId) })),
    contacts: state.contacts.map(contact => ({ ...contact, companyId: owner(contact.companyId) })),
    issueBindings: Object.fromEntries(Object.entries(state.issueBindings).map(([key, id]) => [key, owner(id)])),
    reviews: state.reviews.map(review => ({ ...review, targetCompanyId: owner(review.targetCompanyId), signals: review.signals.map(signal => ({ ...signal, companyId: owner(signal.companyId) })) })),
    lists: state.lists?.map(list => ({ ...list, companyIds: [...new Set(list.companyIds.map(owner))] })),
    sequences: state.sequences?.map(sequence => ({ ...sequence, companyIds: [...new Set(sequence.companyIds.map(owner))], haltedCompanyIds: [...new Set(sequence.haltedCompanyIds.map(owner))] })),
    outcomes: state.outcomes?.map(outcome => ({ ...outcome, companyId: owner(outcome.companyId) })),
    enrichmentRequests: state.enrichmentRequests?.map(request => ({ ...request, companyIds: [...new Set(request.companyIds.map(owner))] })),
  };
}

export function applySpending(state: Workspace, records: SpendingRecord[], asOf: string) {
  const imported = importSpending(collapseSpendingDuplicates(state), records, asOf);
  return { state: { ...imported.state, spendingCheckedOn: asOf }, imported: imported.imported };
}
