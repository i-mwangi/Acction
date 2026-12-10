import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyWorkspace } from '../src/data/workspace';
import { confirmIcp, decideReview } from '../src/app/service';
import { importSpending, importDatedRecords, collapseSpendingDuplicates } from '../src/app/publicAwards';
import { applyPublicRecords, fetchPublicRecords, publicRecordsCurrent } from '../src/app/verticalRecords';
import { resolvePermit } from '../src/app/workflows';

const date = '2026-12-10';
const start = () => confirmIcp(emptyWorkspace(), { industries: 'Manufacturing', pains: 'line commissioning' }, date);
const award = { awardId: 'AWARD123', recipientName: 'Acme LLC', date, title: 'Payment processing equipment contract', sourceUrl: 'https://www.usaspending.gov/award/AWARD123' };
const permit = { permitId: 'PERMIT123', contractorName: 'Installer LLC', date, title: 'Refrigeration expansion', sourceUrl: 'https://abc.austintexas.gov/permit/123' };
const ok = async () => ({ ok: true, status: 200, json: async () => [] });
const sources = { awards: async () => ({ ok: true, status: 200, json: async () => ({ results: [] }) }), awardsBase: '/awards', loans: ok, loansBase: '/loans', permits: ok, permitsBase: '/permits' };

test('public records hold name-only and legacy name-ID matches for review, with repeat-safe decisions', () => {
  const state = start();
  state.companies.push({ companyId: 'existing', name: 'Acme LLC', domain: 'other-business.com', registryIds: ['spending-recipient:acme'], vertical: 'Manufacturing', isSampleData: false });
  const held = importSpending(state, [award], date).state;
  assert.equal(held.signals.length, 0); assert.equal(held.reviews.length, 1);
  assert.equal(held.reviews[0].status, 'pending');
  assert.equal(importSpending(held, [award], date).state.reviews.length, 1);
  const approved = decideReview(held, held.reviews[0].reviewId, 'approved');
  assert.equal(approved.signals[0].companyId, 'existing');
  assert.equal(importSpending(approved, [award], date).state.signals.length, 1);
  const rejected = decideReview(held, held.reviews[0].reviewId, 'rejected');
  assert.equal(importSpending(rejected, [award], date).state.signals.length, 0);
});

test('a true anchor plus name permits attachment; imported companies never acquire a search-derived industry', () => {
  const state = start();
  state.companies.push({ companyId: 'existing', name: 'Acme LLC', streetAddress: '10 Main Street', vertical: 'Healthcare', isSampleData: false });
  const attached = importDatedRecords(state, [{ recordId: 'UCC123', companyName: 'Acme LLC', date, title: 'UCC', sourceUrl: 'https://data.ct.gov/ucc/123', category: 'money_moving', sourceType: 'loan_filing', registryPrefix: 'ucc', signalPrefix: 'loan', identity: { streetAddress: '10 Main Street' } }], date).state;
  assert.equal(attached.signals[0].companyId, 'existing'); assert.equal(attached.companies[0].vertical, 'Healthcare');
  const fresh = importSpending(start(), [award], date, 'Fintech').state;
  assert.equal(fresh.companies[0].vertical, 'Unclassified'); assert.equal(fresh.companies[0].industry, undefined);
  const sample = start(); sample.companies.push({ companyId: 'sample', name: 'Acme LLC', vertical: 'Manufacturing', isSampleData: true });
  assert.notEqual(importSpending(sample, [award], date).state.signals[0].companyId, 'sample');
});

test('failed source checks are visible and retryable, and malformed responses fail rather than report empty success', async () => {
  const state = start();
  const fail = async () => { throw new Error('offline'); };
  const batch = await fetchPublicRecords(state, date, { ...sources, awards: fail, loans: fail, permits: fail });
  const failed = applyPublicRecords(state, batch);
  assert.equal(failed.publicRecordChecks?.errors.length, 3);
  assert.equal(failed.spendingCheckedOn, undefined); assert.equal(failed.recordsCheckedOn, undefined);
  assert.equal(publicRecordsCurrent(failed, date), false);
  const retried = applyPublicRecords(failed, await fetchPublicRecords(failed, date, sources));
  assert.equal(publicRecordsCurrent(retried, date), true);
  const mixed = applyPublicRecords(state, await fetchPublicRecords(state, date, { ...sources, permits: fail }));
  assert.equal(mixed.spendingCheckedOn, date); assert.equal(mixed.recordsCheckedOn, undefined);
  const malformed = async () => ({ ok: true, status: 200, json: async () => ({ unexpected: true }) });
  const malformedResult = await fetchPublicRecords(state, date, { ...sources, awards: malformed, loans: malformed, permits: malformed });
  assert.equal(malformedResult.errors.length, 3);
});

test('refresh uses only confirmed ICP phrases and applies to latest state without overwriting concurrent work', async () => {
  const state = start(), queries: string[] = [];
  const batch = await fetchPublicRecords(state, date, { ...sources, awards: async (_url, init) => { queries.push(...JSON.parse(String(init.body)).filters.keywords); return sources.awards(); } });
  assert.deepEqual(queries, ['Manufacturing', 'line commissioning']);
  batch.awards = [award];
  const latest = { ...state, recents: [{ prompt: 'new work', answer: 'saved during fetch', date }], companies: [{ companyId: 'new-company', name: 'User Added', vertical: 'Healthcare' as const, isSampleData: false }] };
  const result = applyPublicRecords(latest, batch);
  assert.equal(result.recents![0].prompt, 'new work'); assert.ok(result.companies.some(company => company.companyId === 'new-company'));
  const changed = confirmIcp(latest, { industries: 'Insurance' }, date);
  assert.equal(applyPublicRecords(changed, batch), changed);
  const cleared = { ...latest, knowledge: emptyWorkspace().knowledge };
  assert.equal(applyPublicRecords(cleared, batch), cleared);
});

test('permits remain unassigned until actual buyer confirmation and dismissed permits stay dismissed', async () => {
  const state = start();
  const batch = await fetchPublicRecords(state, date, sources); batch.permits = [permit];
  let next = applyPublicRecords(state, batch);
  assert.equal(next.companies.length, 0); assert.equal(next.signals.length, 0); assert.equal(next.permitCandidates?.length, 1);
  next = { ...next, companies: [{ companyId: 'buyer', name: 'Actual Buyer', vertical: 'Manufacturing', isSampleData: false }] };
  assert.throws(() => resolvePermit(next, { permitId: permit.permitId, companyId: 'buyer' }), /Confirm/);
  const linked = resolvePermit(next, { permitId: permit.permitId, companyId: 'buyer', confirmed: true });
  assert.equal(linked.signals[0].companyId, 'buyer'); assert.equal(linked.permitCandidates?.length, 0);
  assert.equal(applyPublicRecords(linked, batch).permitCandidates?.length, 0);
  const dismissed = resolvePermit(next, { permitId: permit.permitId, decision: 'dismiss' });
  assert.equal(applyPublicRecords(dismissed, batch).permitCandidates?.length, 0);
});

test('duplicate repair retains contacts and all company references; names alone never collapse companies', () => {
  let state = importSpending(start(), [award], date).state;
  state.companies[0].domain = 'acme.test';
  const original = state.companies[0].companyId;
  state.companies.push({ ...state.companies[0], companyId: 'copy' });
  state.signals.push({ ...state.signals[0], signalId: 'usa-AWARD123', companyId: 'copy' });
  state.contacts.push({ contactId: 'person', companyId: 'copy', name: 'Pat', email: '', emailVerified: false, title: 'COO', isSampleData: false });
  state.issueBindings['DEMO-1'] = 'copy'; state.lists = [{ id: 'list', name: 'List', companyIds: ['copy', original] }];
  state.sequences = [{ id: 'seq', name: 'Sequence', companyIds: ['copy'], haltedCompanyIds: ['copy'], mode: 'draft', paused: true, dailyCap: 40, stopOnReply: true, stopOnBounce: true, stopOnUnsubscribe: true }];
  state.outcomes = [{ id: 'outcome', companyId: 'copy', result: 'won', date, categories: ['contracts'], signalIds: [], lossReason: '', isSampleData: false }];
  const repaired = collapseSpendingDuplicates(state);
  assert.equal(repaired.companies.length, 1); assert.equal(repaired.contacts[0].companyId, original);
  assert.equal(repaired.issueBindings['DEMO-1'], original); assert.deepEqual(repaired.lists![0].companyIds, [original]);
  assert.equal(repaired.sequences![0].haltedCompanyIds[0], original); assert.equal(repaired.outcomes![0].companyId, original);
  const sameName = { ...state, signals: [state.signals[0]] };
  assert.equal(collapseSpendingDuplicates(sameName).companies.length, 2);
  const noAnchor = { ...state, companies: state.companies.map(company => ({ ...company, domain: undefined, registryIds: ['spending-recipient:acme'] })) };
  assert.equal(collapseSpendingDuplicates(noAnchor).companies.length, 2, 'even duplicated source links do not justify merging on name alone');
});
