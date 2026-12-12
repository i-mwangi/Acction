import { evaluateProspect } from '../engine/prospect';
import { dateValue } from '../engine/sequenceReasoner';
import { confirmedIcpPage, deriveBreakdown, fieldsFromInput, indexKnowledge } from '../engine/knowledge';
import type { KnowledgePage } from '../engine/knowledge';
import { sampleWorkspace } from '../data/workspace';
import type { Workspace } from '../data/workspace';
import { addVerticalSamples } from '../data/verticals';
import { mergeEnrichment } from './discovery';

export function workspaceView(state: Workspace, asOf: string, showSamples = false) {
  const live = state.companies.some(company => !company.isSampleData);
  const companies = (showSamples ? state.companies.filter(company => company.isSampleData) : live ? state.companies.filter(company => !company.isSampleData) : state.companies).map(company => {
    const contacts = state.contacts.filter(contact => contact.companyId === company.companyId);
    const signals = state.signals.filter(signal => signal.companyId === company.companyId);
    const derived = deriveBreakdown(company, contacts, signals, state.knowledge, asOf);
    return { ...evaluateProspect(company, signals, derived.breakdown, asOf, company.isSampleData ? state.sampleLearnedWeights : state.learnedWeights), asOf, contacts, provenance: derived.provenance, usesSampleKnowledge: derived.usesSampleKnowledge };
  });
  const order = ['S', 'A', 'B', 'C'];
  companies.sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier) || b.icpScore - a.icpScore || a.name.localeCompare(b.name));
  return { prospeo: state.prospeo && {mobile:state.prospeo.mobile}, prospeoUsage:state.prospeoUsage, discovery: state.discovery, publicRecordChecks: state.publicRecordChecks, permitCandidates: state.permitCandidates ?? [], hubspot: state.hubspot, accounts: companies, reviews: showSamples ? state.reviews.filter(review => review.isSampleData) : live ? state.reviews.filter(review => !review.isSampleData) : state.reviews, knowledge: state.knowledge, asOf, spendingCheckedOn: state.spendingCheckedOn, recordsCheckedOn: state.recordsCheckedOn, verticalsCheckedOn: state.verticalsCheckedOn, issueBindings: state.issueBindings, lists: state.lists ?? [], sequences: state.sequences ?? [], outcomes: state.outcomes ?? [], learnedWeights: state.learnedWeights, sampleLearnedWeights: state.sampleLearnedWeights, recents: state.recents ?? [], enrichmentRequests: state.enrichmentRequests ?? [] };
}
export type WorkspaceView = ReturnType<typeof workspaceView>;
export type Prospect = WorkspaceView['accounts'][number];
export function simulateSignal(state: Workspace, companyId: string, asOf: string): Workspace {
  dateValue(asOf);
  if (companyId !== 'comp_gorvelby' || !state.companies.some(company => company.companyId === companyId && company.isSampleData)) throw new Error('Simulation is available only for the Gorvelby sample account');
  const signalId = 'gorvelby-simulated-customs';
  if (state.signals.some(signal => signal.signalId === signalId)) return state;
  return { ...state, signals: [...state.signals, { signalId, companyId, date: asOf, category: 'equipment_and_supply', title: 'Freezing production equipment landed via customs', sourceType: 'customs', sourceUrl: 'https://records.example/customs/gorvelby-demo', equipmentArrived: true, isSampleData: true }] };
}
export function decideReview(state: Workspace, reviewId: string, decision: string): Workspace {
  if (!['approved', 'rejected'].includes(decision)) throw new Error('Invalid review decision');
  const review = state.reviews.find(item => item.reviewId === reviewId);
  if (!review || review.status !== 'pending') throw new Error('Review is no longer pending');
  if (!state.companies.some(company => company.companyId === review.targetCompanyId)) throw new Error('Review target no longer exists');
  return {
    ...state,
    reviews: state.reviews.map(item => item.reviewId === reviewId ? { ...item, status: decision as 'approved' | 'rejected' } : item),
    companies: decision === 'approved' && review.enrichment ? state.companies.map(company => company.companyId === review.targetCompanyId ? mergeEnrichment(company, review.enrichment!) : company) : state.companies,
    signals: decision === 'approved' ? [...state.signals, ...review.signals.map(signal => ({ ...signal, companyId: review.targetCompanyId, isSampleData: signal.isSampleData || review.isSampleData }))] : state.signals,
  };
}
export function draftOutreach(prospect: Prospect) {
  if (!prospect.outreachEligible) throw new Error('A corroborated progression and open contact window are required to draft outreach');
  const evidence = prospect.timeline.filter(signal => dateValue(prospect.asOf) - dateValue(signal.date) <= 180 * 86_400_000);
  const citations = evidence.map((signal, i) => `[${i + 1}] ${signal.date} — ${signal.title}\n${signal.sourceUrl}`);
  return `Subject: ${prospect.name} — operational readiness\n\nHello ${prospect.contacts[0]?.name ?? 'team'},\n\n${evidence.map((signal, i) => `Your dated operational record shows “${signal.title}” on ${signal.date} [${i + 1}].`).join(' ')}\n\nWould a brief conversation about your current commissioning and operational priorities be useful?\n\nSources\n${citations.join('\n\n')}${prospect.isSampleData ? '\n\nSample Data — fictional company, contacts and evidence. Do not send.' : ''}`;
}
export function replaceKnowledge(state: Workspace, pages: KnowledgePage[], asOf: string): Workspace {
  return { ...state, knowledge: indexKnowledge(pages, asOf) };
}
export function confirmIcp(state: Workspace, input: Record<string, unknown>, asOf: string): Workspace {
  const knowledge = indexKnowledge([confirmedIcpPage(fieldsFromInput(input))], asOf);
  if (!knowledge.rules.length) throw new Error('Add an industry, size, technology, role, or pain before confirming');
  return { ...state, knowledge };
}
export function loadSamples(state: Workspace, asOf: string): Workspace {
  const sample = addVerticalSamples(sampleWorkspace(asOf), asOf);
  return {
    ...state,
    companies: [...state.companies, ...sample.companies.filter(company => !state.companies.some(existing => existing.companyId === company.companyId))],
    signals: [...state.signals, ...sample.signals.filter(signal => !state.signals.some(existing => existing.companyId === signal.companyId && existing.signalId === signal.signalId))],
    contacts: [...state.contacts, ...sample.contacts.filter(contact => !state.contacts.some(existing => existing.contactId === contact.contactId))],
    reviews: [...state.reviews, ...sample.reviews.filter(review => !state.reviews.some(existing => existing.reviewId === review.reviewId))],
    knowledge: state.knowledge.pages.length ? state.knowledge : sample.knowledge,
  };
}
