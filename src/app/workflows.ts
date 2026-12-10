import type { Workspace } from '../data/workspace';
import type { Breakdown, Category, Company, Contact, Signal, Vertical } from '../engine/types';
import { dimensions, verticals } from '../engine/types';
import { defaultWeights } from '../engine/accountScorer';
import { workspaceView } from './service';
import { resolveEntity } from '../engine/resolveEntity';
import { dateValue, sequenceSignals } from '../engine/sequenceReasoner';

const clean = (value: unknown, name: string, max = 200) => { if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`Invalid ${name}`); return value.trim(); };
export function selectedCompanies(state: Workspace, ids: unknown): string[] {
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || ids.some(id => typeof id !== 'string' || !state.companies.some(company => company.companyId === id))) throw new Error('Select existing prospects');
  return [...new Set(ids)] as string[];
}
export function resolvePermit(state: Workspace, input: Record<string, unknown>): Workspace {
  const candidate = state.permitCandidates?.find(item => item.permitId === input.permitId);
  if (!candidate) throw new Error('Permit is no longer awaiting review');
  const remaining = state.permitCandidates!.filter(item => item.permitId !== candidate.permitId);
  const reviewedPermitIds = [...new Set([...(state.reviewedPermitIds ?? []), candidate.permitId])];
  if (input.decision === 'dismiss') return { ...state, permitCandidates: remaining, reviewedPermitIds };
  const company = state.companies.find(item => item.companyId === input.companyId && !item.isSampleData);
  if (!company || input.confirmed !== true) throw new Error('Confirm the actual owner or occupier before linking a permit');
  const signal: Signal = { signalId: `permit-${candidate.permitId}`, companyId: company.companyId, date: candidate.date, title: candidate.title, sourceUrl: candidate.sourceUrl, category: 'building', sourceType: 'government', isSampleData: false };
  return { ...ingestSignal(state, signal), permitCandidates: remaining, reviewedPermitIds };
}
export function addToList(state: Workspace, ids: unknown, name: unknown): Workspace {
  const companyIds = selectedCompanies(state, ids), listName = clean(name, 'list name', 80);
  const lists = [...(state.lists ?? [])];
  const existing = lists.find(list => list.name.toLowerCase() === listName.toLowerCase());
  if (existing) return { ...state, lists: lists.map(list => list.id === existing.id ? { ...list, companyIds: [...new Set([...list.companyIds, ...companyIds])] } : list) };
  return { ...state, lists: [...lists, { id: crypto.randomUUID(), name: listName, companyIds }] };
}
export function createSequence(state: Workspace, ids: unknown, name: unknown): Workspace {
  const companyIds = selectedCompanies(state, ids);
  return { ...state, sequences: [...(state.sequences ?? []), { id: crypto.randomUUID(), name: clean(name, 'sequence name', 80), companyIds, mode: 'draft', dailyCap: 40, stopOnReply: true, stopOnBounce: true, stopOnUnsubscribe: true, paused: true, haltedCompanyIds: [] }] };
}
export function updateSequence(state: Workspace, id: unknown, changes: { mode?: unknown; paused?: unknown; dailyCap?: unknown }): Workspace {
  if (!state.sequences?.some(sequence => sequence.id === id)) throw new Error('Unknown sequence');
  if (changes.mode !== undefined && !['draft', 'auto'].includes(String(changes.mode))) throw new Error('Invalid sequence mode');
  if (changes.dailyCap !== undefined && (!Number.isInteger(changes.dailyCap) || Number(changes.dailyCap) < 1 || Number(changes.dailyCap) > 40)) throw new Error('Daily cap must be between 1 and 40');
  if (changes.paused !== undefined && typeof changes.paused !== 'boolean') throw new Error('Invalid paused setting');
  return { ...state, sequences: state.sequences.map(sequence => sequence.id !== id ? sequence : { ...sequence, mode: (changes.mode ?? sequence.mode) as 'draft' | 'auto', paused: changes.paused === undefined ? sequence.paused : changes.paused as boolean, dailyCap: Number(changes.dailyCap ?? sequence.dailyCap), stopOnReply: true, stopOnBounce: true, stopOnUnsubscribe: true }) };
}
export function stopSequenceOnEvent(state: Workspace, sequenceId: string, companyId: string, event: string): Workspace {
  if (!['reply', 'bounce', 'unsubscribe'].includes(event)) throw new Error('Unknown stop event');
  const sequence = state.sequences?.find(item => item.id === sequenceId && item.companyIds.includes(companyId));
  if (!sequence) throw new Error('Unknown sequence prospect');
  return { ...state, sequences: state.sequences!.map(item => item.id === sequenceId ? { ...item, haltedCompanyIds: [...new Set([...item.haltedCompanyIds, companyId])] } : item) };
}
export function sendingGuard(input: { mode: string; paused: boolean; halted: boolean; dailyCap: number; mailboxSentToday: number; date: Date; timeZone: string; providerConnected: boolean }) {
  if (!input.providerConnected) return { allowed: false, reason: 'Delivery provider not connected' };
  if (input.mode !== 'auto' || input.paused || input.halted) return { allowed: false, reason: 'Draft, paused or stopped sequence' };
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: input.timeZone, weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(input.date);
  const weekday = parts.find(part => part.type === 'weekday')?.value, hour = Number(parts.find(part => part.type === 'hour')?.value);
  if (['Sat', 'Sun'].includes(weekday ?? '') || hour < 9 || hour >= 17) return { allowed: false, reason: 'Outside weekday business hours (09:00–17:00)' };
  if (!Number.isInteger(input.mailboxSentToday) || input.mailboxSentToday < 0 || !Number.isInteger(input.dailyCap) || input.dailyCap < 1 || input.mailboxSentToday >= Math.min(40, input.dailyCap)) return { allowed: false, reason: 'Mailbox daily cap reached or invalid' };
  return { allowed: true, reason: 'Eligible for explicit execution' };
}
export function recordOutcome(state: Workspace, companyId: unknown, result: unknown, lossReason: unknown, asOf: string): Workspace {
  if (!['won', 'lost'].includes(String(result))) throw new Error('Choose Closed Won or Closed Lost');
  const prospect = workspaceView(state, asOf).accounts.find(account => account.companyId === companyId);
  if (!prospect) throw new Error('Unknown prospect');
  const evidence = prospect.timeline.filter(signal => Date.parse(asOf) - Date.parse(signal.date) <= 180 * 86400000);
  const outcome = { id: crypto.randomUUID(), companyId: prospect.companyId, result: result as 'won' | 'lost', date: asOf, categories: [...new Set(evidence.map(signal => signal.category))], signalIds: evidence.map(signal => signal.signalId), lossReason: result === 'lost' ? clean(lossReason, 'loss reason', 500) : '', isSampleData: prospect.isSampleData, dimensionSnapshot: { ...prospect.scoreBreakdown } };
  // One current outcome per company prevents repeated clicks from inflating conversion statistics.
  return { ...state, outcomes: [...(state.outcomes ?? []).filter(outcome => outcome.companyId !== companyId), outcome] };
}
export const categoryLabels: Record<Category, string> = { money_moving: 'Money Moving', building: 'Building', equipment_and_supply: 'Equipment & Supply', contracts: 'Contracts', operations: 'Operations' };
export function attribution(state: Pick<Workspace, 'outcomes'>, sample: boolean) {
  const outcomes = (state.outcomes ?? []).filter(outcome => outcome.isSampleData === sample);
  return Object.entries(categoryLabels).map(([category, label]) => {
    const included = outcomes.filter(outcome => outcome.categories.includes(category as Category));
    const wins = included.filter(outcome => outcome.result === 'won').length;
    return { category, label, wins, losses: included.length - wins, total: included.length, winRate: included.length ? Math.round(wins / included.length * 100) : null };
  });
}
export function proposeWeights(state: Workspace, sample: boolean) {
  const outcomes = (state.outcomes ?? []).filter(outcome => outcome.isSampleData === sample && outcome.dimensionSnapshot);
  const won = outcomes.filter(outcome => outcome.result === 'won'), lost = outcomes.filter(outcome => outcome.result === 'lost');
  const eligible = outcomes.length >= 6 && won.length >= 2 && lost.length >= 2;
  const base = sample ? state.sampleLearnedWeights ?? defaultWeights : state.learnedWeights ?? defaultWeights;
  const raw = { ...base };
  if (eligible) for (const key of dimensions) {
    const mean = (rows: typeof outcomes) => rows.reduce((sum, outcome) => sum + outcome.dimensionSnapshot![key], 0) / rows.length;
    raw[key] = Math.max(.02, Math.min(.40, defaultWeights[key] + Math.max(-.02, Math.min(.02, (mean(won) - mean(lost)) / 100 * .02))));
  }
  const total = dimensions.reduce((sum, key) => sum + raw[key], 0);
  const weights = Object.fromEntries(dimensions.map(key => [key, raw[key] / total])) as Breakdown;
  return { eligible, total: outcomes.length, wins: won.length, losses: lost.length, weights, sample, explanation: 'Requires ≥6 distinct outcomes with ≥2 wins and ≥2 losses. Each weight shifts by at most two percentage points before normalization, based on mean dimension fit among wins versus losses. Associations are not causal proof.' };
}
export function applyLearning(state: Workspace, sample: boolean): Workspace {
  const proposal = proposeWeights(state, sample);
  if (!proposal.eligible) throw new Error('Record at least six outcomes including two wins and two losses before applying learning');
  return { ...state, ...(sample ? { sampleLearnedWeights: proposal.weights } : { learnedWeights: proposal.weights }) };
}
export function addLead(state: Workspace, input: Record<string, unknown>): Workspace {
  const name = clean(input.company, 'company name'), person = clean(input.person, 'person name'), title = clean(input.title, 'job title');
  const domain = clean(input.domain, 'company domain').toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain)) throw new Error('Enter a domain such as company.example');
  const email = clean(input.email, 'work email');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid work email');
  if (!(verticals as readonly unknown[]).includes(input.vertical)) throw new Error('Choose a supported vertical');
  const resolution = resolveEntity({ name, domain }, state.companies);
  if (resolution.status === 'manual_review') throw new Error('Ambiguous company identity; resolve matching records in Manual Review first');
  const companyId = resolution.companyId ?? `comp_${crypto.randomUUID()}`;
  const isSampleData = domain.endsWith('.example') || domain === 'example.com' || email.toLowerCase().endsWith('.example');
  const newCompany: Company = { companyId, name, domain, vertical: input.vertical as Vertical, isSampleData };
  const contact: Contact = { contactId: crypto.randomUUID(), companyId, name: person, title, email, emailVerified: false, phone: typeof input.phone === 'string' ? input.phone.slice(0, 50) : undefined, isSampleData };
  return { ...state, companies: resolution.companyId ? state.companies : [...state.companies, newCompany], contacts: state.contacts.some(existing => existing.companyId === companyId && existing.email.toLowerCase() === email.toLowerCase()) ? state.contacts : [...state.contacts, contact] };
}
const evidenceTypes = {
  loan: { category: 'money_moving', sourceType: 'loan_filing', equipmentArrived: false },
  permit: { category: 'building', sourceType: 'government', equipmentArrived: false },
  customs: { category: 'equipment_and_supply', sourceType: 'customs', equipmentArrived: true },
  supplier: { category: 'contracts', sourceType: 'contract_award', equipmentArrived: false },
} as const;
export function addEvidence(state: Workspace, input: Record<string, unknown>, asOf: string): Workspace {
  const kind = evidenceTypes[input.kind as keyof typeof evidenceTypes];
  if (!kind) throw new Error('Choose a loan, permit, customs shipment, or supplier switch');
  const companyId = clean(input.companyId, 'company');
  const company = state.companies.find(item => item.companyId === companyId);
  if (!company) throw new Error('Unknown company');
  const date = clean(input.date, 'evidence date', 10);
  if (dateValue(date) > dateValue(asOf)) throw new Error('Evidence date cannot be in the future');
  const sourceUrl = clean(input.sourceUrl, 'source URL', 500);
  if (!/^https:\/\//.test(sourceUrl)) throw new Error('Source URL must start with https://');
  const host = new URL(sourceUrl).hostname;
  const signal: Signal = { signalId: `evidence-${crypto.randomUUID()}`, companyId, date, title: clean(input.title, 'evidence title', 500), sourceUrl, isSampleData: company.isSampleData || host.endsWith('.example'), ...kind };
  return ingestSignal(state, signal);
}
export function ingestSignal(state: Workspace, signal: Signal, identity?: { name: string; domain?: string }): Workspace {
  // Validate before deduplication so malformed replays cannot bypass validation.
  sequenceSignals(signal.companyId, [signal], signal.date);
  if (typeof signal.signalId !== 'string' || !signal.signalId.trim() || signal.signalId.length > 200 || typeof signal.title !== 'string' || !signal.title.trim() || signal.title.length > 500 || !/^https:\/\//.test(signal.sourceUrl) || typeof signal.isSampleData !== 'boolean') throw new Error('Signal needs an ID, title, HTTPS source and sample flag');
  const source = new URL(signal.sourceUrl);
  if (source.username || source.password) throw new Error('Source URL must not contain credentials');
  signal = { ...signal, isSampleData: signal.isSampleData || source.hostname.endsWith('.example') };
  if (state.signals.some(existing => existing.signalId === signal.signalId) || state.reviews.some(review => review.signals.some(existing => existing.signalId === signal.signalId))) return state;
  let companyId = signal.companyId;
  if (identity) {
    const resolution = resolveEntity(identity, state.companies);
    if (resolution.status === 'manual_review') {
      const candidate = resolution.candidates[0];
      if (!candidate) throw new Error('No review target');
      return { ...state, reviews: [...state.reviews, { reviewId: crypto.randomUUID(), incoming: identity, targetCompanyId: candidate.companyId, similarity: candidate.similarity, signals: [signal], status: 'pending', isSampleData: signal.isSampleData }] };
    }
    if (!resolution.companyId) throw new Error('Add the company before ingesting signals');
    companyId = resolution.companyId;
  }
  if (!state.companies.some(company => company.companyId === companyId)) throw new Error('Unknown canonical company');
  return { ...state, signals: [...state.signals, { ...signal, companyId }] };
}
export function slackDigest(state: Workspace, asOf: string) {
  const accounts = workspaceView(state, asOf).accounts.filter(account => account.outreachEligible);
  const text = `Buying signals · ${asOf}\n${accounts.slice(0, 20).map(account => `${account.isSampleData ? '[Sample Data] ' : ''}${account.name} · Tier ${account.tier} · ${account.icpScore}/100\n${account.reasonToBuy}\nWindow: ${account.contactWindow!.start} – ${account.contactWindow!.end}`).join('\n\n') || 'No corroborated open buying windows.'}`;
  return { channelPreview: '#buying-signals', payload: { text }, accountCount: accounts.length, sent: false };
}
