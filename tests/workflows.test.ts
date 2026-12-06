import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyWorkspace } from '../src/data/workspace';
import { confirmIcp, loadSamples, workspaceView } from '../src/app/service';
import { addEvidence, addLead, addToList, applyLearning, attribution, createSequence, ingestSignal, proposeWeights, recordOutcome, sendingGuard, slackDigest, stopSequenceOnEvent, updateSequence } from '../src/app/workflows';
import { importCsv, exportCsv, parseCsv } from '../src/app/csv';
import { commandPreview } from '../src/app/commands';
import { collaborationPaths, milestoneDocuments, verificationMilestone } from '../src/integrations/graphSupport';
import { dimensions } from '../src/engine/types';
const asOf = '2026-12-05';
const seed = () => loadSamples(emptyWorkspace(), asOf);

test('graph verification is a private labeled marker separate from prospect evidence', () => {
  const marker = verificationMilestone('viewer-a', '2026-12-05T00:00:00Z');
  assert.match(marker.displayName, /Sample Data/);
  assert.match(marker['atlassian:document'].content.text, /not a real account or buying signal/);
  assert.equal(marker.id, 'acction-verification-viewer-a');
  assert.deepEqual(marker.permissions, [{ accessControls: [{ principals: [{ type: 'USER', atlassianAccountId: 'viewer-a' }] }] }]);
  assert.throws(() => verificationMilestone('', '2026-12-05T00:00:00Z'));
  assert.throws(() => milestoneDocuments(workspaceView(seed(), asOf).accounts[0], 'viewer-a', '2026-12-05T00:00:00Z'));
});
test('multi-vertical pack is idempotent and all seeded entities and evidence are labeled', () => {
  const state = seed();
  assert.equal(new Set(state.companies.map(company => company.vertical)).size, 6);
  assert.equal(state.companies.length, 9);
  assert.equal(loadSamples(state, asOf).companies.length, 9);
  assert.ok(state.companies.every(company => company.isSampleData));
  assert.ok(state.contacts.every(contact => contact.isSampleData && !contact.emailVerified));
  assert.ok(state.signals.every(signal => signal.isSampleData));
});
test('sample pack can be loaded after adding a lead without replacing existing work', () => {
  const state = addLead(emptyWorkspace(), { company: 'Real Foods', domain: 'real-foods.com', vertical: 'Manufacturing', person: 'Pat', title: 'Plant Manager', email: 'pat@real-foods.com' });
  const loaded = loadSamples(state, asOf);
  assert.equal(loaded.companies.length, 10);
  assert.equal(loaded.companies.filter(company => company.isSampleData).length, 9);
  assert.deepEqual(loaded.companies[0], state.companies[0]);
  assert.ok(loaded.companies.some(company => company.companyId === 'comp_gorvelby'));
  assert.equal(loadSamples(loaded, asOf).signals.length, loaded.signals.length);
});
test('bulk lists deduplicate; sequences start paused and draft-only', () => {
  const state = seed(), ids = state.companies.slice(0, 2).map(company => company.companyId);
  let next = addToList(state, ids, 'Priority');
  next = addToList(next, ids, 'priority');
  assert.equal(next.lists?.length, 1); assert.equal(next.lists?.[0].companyIds.length, 2);
  next = createSequence(next, ids, 'Expansion outreach');
  const sequence = next.sequences![0];
  assert.equal(sequence.mode, 'draft'); assert.equal(sequence.paused, true); assert.equal(sequence.dailyCap, 40);
  assert.throws(() => updateSequence(next, sequence.id, { dailyCap: 41 }));
  assert.throws(() => updateSequence(next, sequence.id, { dailyCap: 0 }));
  next = updateSequence(next, sequence.id, { mode: 'auto', paused: false, dailyCap: 20 });
  assert.ok(next.sequences![0].stopOnReply && next.sequences![0].stopOnBounce && next.sequences![0].stopOnUnsubscribe);
  for (const event of ['reply', 'bounce', 'unsubscribe']) assert.ok(stopSequenceOnEvent(next, sequence.id, ids[0], event).sequences![0].haltedCompanyIds.includes(ids[0]));
  assert.throws(() => addToList(state, ['other'], 'List'));
});
test('sending guard enforces provider, business hours and per-mailbox cap', () => {
  const input = { mode: 'auto', paused: false, halted: false, dailyCap: 40, mailboxSentToday: 0, date: new Date('2026-12-07T09:00:00Z'), timeZone: 'Africa/Nairobi', providerConnected: true };
  assert.equal(sendingGuard(input).allowed, true);
  assert.equal(sendingGuard({ ...input, providerConnected: false }).allowed, false);
  assert.equal(sendingGuard({ ...input, mailboxSentToday: 40 }).allowed, false);
  assert.equal(sendingGuard({ ...input, dailyCap: 10, mailboxSentToday: 10 }).allowed, false);
  assert.equal(sendingGuard({ ...input, date: new Date('2026-12-05T09:00:00Z') }).allowed, false);
  assert.equal(sendingGuard({ ...input, date: new Date('2026-12-07T17:00:00Z') }).allowed, false);
  assert.equal(sendingGuard({ ...input, halted: true }).allowed, false);
});
test('outcomes snapshot categories and scores; repeated close does not inflate attribution', () => {
  let state = seed(); const companyId = 'comp_sorrelwick';
  state = recordOutcome(state, companyId, 'won', '', asOf);
  const snapshot = structuredClone(state.outcomes![0]);
  assert.ok(snapshot.categories.includes('equipment_and_supply'));
  state = { ...state, signals: [] };
  assert.deepEqual(state.outcomes![0], snapshot);
  state = recordOutcome(state, companyId, 'lost', 'Budget deferred', asOf);
  assert.equal(state.outcomes?.length, 1);
  assert.equal(attribution(state, true).reduce((sum, row) => sum + row.wins, 0), 0);
  assert.throws(() => recordOutcome(state, companyId, 'lost', '', asOf));
});
test('learning needs sufficient outcomes and sample weights never overwrite real weights', () => {
  let state = seed();
  assert.equal(proposeWeights(state, true).eligible, false);
  assert.throws(() => applyLearning(state, true));
  for (const [index, company] of state.companies.slice(0, 6).entries()) state = recordOutcome(state, company.companyId, index < 3 ? 'won' : 'lost', 'Lost to competitor', asOf);
  const proposal = proposeWeights(state, true);
  assert.equal(proposal.eligible, true);
  assert.ok(Math.abs(dimensions.reduce((sum, key) => sum + proposal.weights[key], 0) - 1) < 1e-9);
  state = applyLearning(state, true);
  assert.equal(state.learnedWeights, undefined); assert.ok(state.sampleLearnedWeights);
  assert.equal(proposeWeights(state, false).eligible, false);
});
test('CSV handles quoted commas/newlines and imports atomically with validation', () => {
  assert.deepEqual(parseCsv('a,b\r\n"quoted, value","two\nlines"'), [['a', 'b'], ['quoted, value', 'two\nlines']]);
  assert.throws(() => parseCsv('a\n"unfinished'));
  const csv = 'company,domain,vertical,person,title,email,phone\n"New, Company",new.example,Fintech,Pat,Head of Payments,pat@new.example,+1-202-555-0100';
  const next = importCsv(emptyWorkspace(), csv);
  assert.equal(next.companies[0].name, 'New, Company'); assert.equal(next.contacts[0].emailVerified, false);
  assert.equal(next.companies[0].isSampleData, true);
  assert.ok(exportCsv(workspaceView(next, asOf).accounts).includes("'+1-202-555-0100"));
  assert.throws(() => importCsv(next, csv + '\ninvalid,row'));
  assert.equal(next.companies.length, 1);
  assert.throws(() => addLead(next, { company: 'New', domain: 'not a domain', vertical: 'Fintech', person: 'Pat', title: 'Head', email: 'pat@new.example' }));
});
test('ingestion resolves identities safely, rejects invalid signals, and labels example sources', () => {
  const state = seed(), base = { ...state.signals[0], signalId: 'new-signal', date: asOf, isSampleData: false };
  const review = ingestSignal(state, base, { name: 'Sorrelwick Cold Storage Inc' });
  assert.equal(review.signals.length, state.signals.length); assert.equal(review.reviews.length, state.reviews.length + 1);
  const added = ingestSignal(state, base);
  assert.equal(added.signals.at(-1)?.isSampleData, true);
  assert.equal(ingestSignal(added, base).signals.length, added.signals.length);
  assert.throws(() => ingestSignal(state, { ...base, sourceUrl: 'javascript:alert(1)' }));
  assert.throws(() => ingestSignal(state, { ...base, companyId: 'other' }));
});
test('evidence promotes a watchlist account when a second category arrives', () => {
  let state = addLead(emptyWorkspace(), { company: 'Real Foods', domain: 'real-foods.com', vertical: 'Manufacturing', person: 'Pat', title: 'Plant Manager', email: 'pat@real-foods.com' });
  const companyId = state.companies[0].companyId;
  state = addEvidence(state, { companyId, kind: 'permit', title: 'Plant expansion permit', date: '2026-11-01', sourceUrl: 'https://permits.test/1' }, asOf);
  let view = workspaceView(state, asOf).accounts[0];
  assert.equal(view.tier, 'C'); assert.equal(view.outreachEligible, false);
  state = addEvidence(state, { companyId, kind: 'customs', title: 'Refrigeration line arrived', date: asOf, sourceUrl: 'https://customs.test/1' }, asOf);
  state = confirmIcp(state, { industries: 'Manufacturing', roles: 'Plant Manager', sizes: '51-200' }, asOf);
  view = workspaceView(state, asOf).accounts[0];
  assert.equal(view.tier, 'B'); assert.equal(view.outreachEligible, true); assert.equal(view.windowOpen, true);
  assert.equal(view.contactWindow?.start, asOf); assert.equal(view.contactWindow?.end, '2027-02-03');
  assert.equal(view.timeline.at(-1)?.equipmentArrived, true);
  assert.throws(() => addEvidence(state, { companyId, kind: 'loan', title: 'Future loan', date: '2026-12-06', sourceUrl: 'https://loans.test/1' }, asOf));
});
test('commands never invent requested leads and selected ICP filters actual accounts', () => {
  const result = commandPreview(seed(), 'find me 12 leads in my ICP', 'Fintech', asOf);
  assert.equal(result.companyIds.length, 1); assert.ok(result.answer.includes('no additional accounts invented'));
  assert.equal(result.state.recents?.length, 1);
  assert.throws(() => commandPreview(seed(), '', 'Primary ICP', asOf));
});
test('graph paths are source-backed and do not claim a direct buyer connection', () => {
  const body = { data: { confluencePageContributors: { edges: [{ node: { accountId: 'other', name: 'Sam' } }, { node: { accountId: 'viewer', name: 'Me' } }] } } };
  const paths = collaborationPaths(body, 'ari:cloud:confluence:site:page/1', 'viewer');
  assert.equal(paths.length, 1); assert.equal(paths[0].isSampleData, false);
  assert.equal(paths[0].strength, 'Shared project'); assert.ok(paths[0].relationship.includes('not a verified buyer connection'));
  assert.throws(() => collaborationPaths({ errors: ['denied'] }, 'page', 'viewer'));
  const sample = workspaceView(seed(), asOf).accounts[0];
  assert.throws(() => milestoneDocuments(sample, 'owner', '2026-12-05T10:00:00Z'));
  const real = { ...sample, isSampleData: false, timeline: sample.timeline.map(signal => ({ ...signal, isSampleData: false })) };
  const objects = milestoneDocuments(real, 'owner', '2026-12-05T10:00:00Z');
  assert.equal(objects[0].permissions[0].accessControls[0].principals[0].atlassianAccountId, 'owner');
  assert.ok(!JSON.stringify(objects).includes('EVERYONE'));
});
test('Slack webhook preview contains only qualified open windows and never sends', () => {
  const preview = slackDigest(seed(), asOf);
  assert.equal(preview.sent, false); assert.equal(preview.channelPreview, '#buying-signals');
  assert.ok(preview.payload.text.includes('[Sample Data]')); assert.ok(!preview.payload.text.includes('Gorvelby'));
});
