import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyWorkspace, samplePages, sampleWorkspace } from '../src/data/workspace';
import { decideReview, draftOutreach, loadSamples, replaceKnowledge, simulateSignal, workspaceView } from '../src/app/service';
import { calculateFit, fitOptions, prospectingPains } from '../src/engine/fitCalculator';
import type { FitInput } from '../src/engine/fitCalculator';
import { deriveBreakdown, indexKnowledge, proposeFromCustomer, proposeIcp, storageToText } from '../src/engine/knowledge';
const asOf = '2026-12-05';
test('sample live loop promotes Gorvelby without duplicating a signal', () => {
  const state = sampleWorkspace(asOf);
  const before = workspaceView(state, asOf).accounts.find(account => account.companyId === 'comp_gorvelby')!;
  assert.equal(before.tier, 'C'); assert.equal(before.confidence, 'Low');
  const simulated = simulateSignal(state, before.companyId, asOf);
  const after = workspaceView(simulated, asOf).accounts.find(account => account.companyId === before.companyId)!;
  assert.ok(['S', 'A'].includes(after.tier)); assert.equal(after.confidence, 'Medium');
  assert.deepEqual(after.contactWindow, { start: asOf, end: '2027-02-03' });
  assert.equal(after.outreachEligible, true);
  assert.equal(simulateSignal(simulated, before.companyId, asOf).signals.length, simulated.signals.length);
  assert.equal(state.signals.length + 1, simulated.signals.length);
  assert.throws(() => simulateSignal(state, 'comp_sorrelwick', asOf));
});
test('manual review withholds evidence until approved; rejection leaves it withheld', () => {
  const state = sampleWorkspace(asOf);
  assert.equal(state.reviews[0].status, 'pending');
  assert.equal(decideReview(state, state.reviews[0].reviewId, 'rejected').signals.length, state.signals.length);
  const approved = decideReview(state, state.reviews[0].reviewId, 'approved');
  assert.equal(approved.signals.length, state.signals.length + 1);
  assert.equal(approved.signals.at(-1)?.companyId, 'comp_sorrelwick');
  assert.throws(() => decideReview(approved, state.reviews[0].reviewId, 'approved'));
  assert.throws(() => decideReview(state, state.reviews[0].reviewId, 'anything'));
});
test('context changes recalculate dimensions and preserve rule provenance', () => {
  const state = sampleWorkspace(asOf), company = state.companies[0];
  const contacts = state.contacts.filter(contact => contact.companyId === company.companyId);
  const signals = state.signals.filter(signal => signal.companyId === company.companyId);
  const original = deriveBreakdown(company, contacts, signals, state.knowledge, asOf);
  assert.equal(original.breakdown.firmographic, 100);
  assert.equal(original.breakdown.technographic, 100);
  assert.equal(original.breakdown.role, 50);
  assert.equal(original.breakdown.pain, 100);
  assert.ok(original.provenance.every(source => source.pageId && source.pageTitle));
  const changed = replaceKnowledge(state, [{ ...samplePages[0], text: 'Target industries: Legal\nCompany sizes: 1-10\nTarget technologies: unrelated\nBuyer roles: Lawyer\nPain keywords: unrelated' }], asOf);
  const prospect = workspaceView(changed, asOf).accounts.find(account => account.companyId === company.companyId)!;
  for (const key of ['firmographic', 'technographic', 'role', 'pain'] as const) assert.equal(prospect.scoreBreakdown[key], 0);
  assert.equal(changed.knowledge.pages[0].id, samplePages[0].id);
  assert.ok(!('text' in changed.knowledge.pages[0]));
});
test('plain-language notes propose the five ICP fields and ignore unrelated prose', () => {
  const proposed = proposeIcp('We sell refrigeration software to food manufacturers with 50-1000 employees. The buyer is a plant manager. The pain is unplanned downtime.');
  assert.deepEqual(proposed.technologies, ['refrigeration']);
  assert.deepEqual(proposed.sizes, ['50-1000']);
  assert.deepEqual(proposed.roles, ['Plant Manager']);
  assert.deepEqual(proposed.pains, ['unplanned downtime']);
  assert.ok(proposed.industries.includes('Manufacturing') && proposed.industries.includes('Food Production'));
  assert.deepEqual(proposeIcp('Our team likes long relationships.'), { industries: [], sizes: [], technologies: [], roles: [], pains: [] });
  assert.deepEqual(proposeFromCustomer({ vertical: 'Manufacturing', employeeCount: 80, industry: 'Food Production' }, ['Plant Manager']).sizes, ['51-200']);
});
test('indexer strips HTML and ignores unrecognized prose; rejects malformed rules and oversized batches', () => {
  const text = storageToText('<p>Target industries: Manufacturing; Food Production</p><p>Pain keywords: downtime &amp; delays</p>');
  const index = indexKnowledge([{ ...samplePages[0], text }], asOf);
  assert.equal(index.rules.length, 2); assert.equal(index.rules[1].values[0], 'downtime & delays');
  assert.ok(index.warnings.length > 0);
  assert.throws(() => indexKnowledge([{ ...samplePages[0], text: 'Company sizes: a lot' }], asOf));
  assert.throws(() => indexKnowledge([samplePages[0], samplePages[0]], asOf));
  assert.throws(() => indexKnowledge([{ ...samplePages[0], text: 'x'.repeat(1_000_001) }], asOf));
});
test('draft cites dated evidence and URLs and is unavailable to watchlist', () => {
  const view = workspaceView(sampleWorkspace(asOf), asOf);
  assert.throws(() => draftOutreach(view.accounts.find(account => account.companyId === 'comp_gorvelby')!));
  const prospect = view.accounts.find(account => account.companyId === 'comp_sorrelwick')!;
  const draft = draftOutreach(prospect);
  for (const signal of prospect.timeline) { assert.ok(draft.includes(signal.date)); assert.ok(draft.includes(signal.sourceUrl)); }
  assert.ok(draft.includes('Do not send'));
});
test('calculator implements exact weighted values, deduplication and pain cap', () => {
  const maximum: FitInput = { companySize: '11–50', stage: 'Series A', selling: 'Founder-led', dealValue: '$25K–$100K', buyer: 'Founder / CEO', warmAccess: 'Strong network', pains: [...prospectingPains] };
  assert.deepEqual({ score: calculateFit(maximum).score, band: calculateFit(maximum).band }, { score: 100, band: 'S' });
  assert.equal(calculateFit({ ...maximum, pains: [] }).score, 90);
  assert.equal(calculateFit({ ...maximum, pains: [prospectingPains[0], prospectingPains[0]] }).score, 92);
  const minimum = { companySize: '1000+', stage: 'Public', selling: 'Product-led', dealValue: 'Under $5K', buyer: 'Other', warmAccess: 'Mostly cold', pains: [] };
  assert.equal(calculateFit(minimum).score, 44); assert.equal(calculateFit(minimum).band, 'C');
  assert.throws(() => calculateFit({ ...maximum, stage: 'unknown' }));
  assert.throws(() => calculateFit({ ...maximum, pains: ['unknown'] }));
  for (const [key, field] of Object.entries(fitOptions)) for (const [choice, score] of Object.entries(field.options)) {
    const result = calculateFit({ ...maximum, [key]: choice });
    assert.equal(result.score, Math.round(100 - (100 - score) * field.weight));
  }
});
test('calculator produces A and B bands as well as S and C', () => {
  const input: FitInput = { companySize: '1000+', stage: 'Public', selling: 'Sales-led', dealValue: '$25K–$100K', buyer: 'Founder / CEO', warmAccess: 'Strong network', pains: [] };
  assert.equal(calculateFit(input).band, 'A');
  assert.equal(calculateFit({ ...input, dealValue: 'Under $5K' }).band, 'B');
});
test('sample loading is explicit, preserves a real index, and does not overwrite existing accounts', () => {
  const empty = emptyWorkspace();
  assert.equal(workspaceView(empty, asOf).accounts.length, 0);
  const indexed = replaceKnowledge(empty, [{ ...samplePages[0], isSampleData: false }], asOf);
  const loaded = loadSamples(indexed, asOf);
  assert.equal(loaded.knowledge.pages[0].isSampleData, false);
  assert.equal(loadSamples(loaded, asOf).companies.length, loaded.companies.length);
  assert.ok(workspaceView(loaded, asOf).accounts.every(account => account.isSampleData));
});
test('real public records hide the fictional sample companies', () => {
  const loaded = loadSamples(emptyWorkspace(), asOf);
  const real = { ...loaded, companies: [...loaded.companies, { companyId: 'comp_real', name: 'RAP CONTRACTING INC', vertical: 'Manufacturing' as const, isSampleData: false }] };
  const accounts = workspaceView(real, asOf).accounts;
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].name, 'RAP CONTRACTING INC');
  assert.equal(accounts[0].isSampleData, false);
});
test('explicit sample view works alongside saved real leads without replacing them', () => {
  const loaded = loadSamples(emptyWorkspace(), asOf);
  const mixed = { ...loaded, companies: [...loaded.companies, { companyId: 'saved-real', name: 'Saved Real Company', vertical: 'Manufacturing' as const, isSampleData: false }] };
  assert.ok(workspaceView(mixed, asOf, true).accounts.every(account => account.isSampleData));
  assert.equal(workspaceView(mixed, asOf, false).accounts[0].name, 'Saved Real Company');
  assert.equal(mixed.companies.find(company => company.companyId === 'saved-real')?.isSampleData, false);
});
