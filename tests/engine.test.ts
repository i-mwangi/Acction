import { test } from 'node:test';
import assert from 'node:assert/strict';
import { company, breakdown, signals, contacts } from '../src/data/manufacturing.ts';
import { scoreAccount } from '../src/engine/accountScorer.ts';
import { sequenceSignals } from '../src/engine/sequenceReasoner.ts';
import { evaluateProspect } from '../src/engine/prospect.ts';
import { resolveEntity, jaroWinkler } from '../src/engine/resolveEntity.ts';
const asOf = '2026-12-05';

test('weighted score is computed and responds to breakdown changes', () => {
  assert.equal(scoreAccount(breakdown).icpScore, 93);
  assert.equal(scoreAccount({ ...breakdown, timing: 0 }).icpScore, 69);
  assert.throws(() => scoreAccount({ ...breakdown, timing: NaN }));
  assert.throws(() => scoreAccount(breakdown, { ...breakdown }));
});
test('tier boundaries', () => {
  for (const [value, tier] of [[85, 'S'], [84, 'A'], [70, 'A'], [69, 'B'], [50, 'B'], [49, 'C']] as const) {
    const scores = Object.fromEntries(Object.keys(breakdown).map(key => [key, value])) as typeof breakdown;
    assert.equal(scoreAccount(scores).tier, tier);
  }
});
test('single recent clue stays C despite high fit; second category promotes', () => {
  const first = { ...signals[0], date: '2026-11-01' };
  const watch = evaluateProspect(company, [first], breakdown, asOf);
  assert.equal(watch.tier, 'C'); assert.equal(watch.confidence, 'Low'); assert.equal(watch.outreachEligible, false);
  const promoted = evaluateProspect(company, [first, signals[2]], breakdown, asOf);
  assert.equal(promoted.tier, 'S'); assert.equal(promoted.confidence, 'Medium'); assert.equal(promoted.outreachEligible, true);
});
test('high confidence and 60-day UTC window from latest signal', () => {
  const result = sequenceSignals(company.companyId, [...signals].reverse(), asOf);
  assert.equal(result.confidence, 'High');
  assert.deepEqual(result.contactWindow, { start: '2026-11-07', end: '2027-01-06' });
  assert.equal(result.timeline[0].signalId, 'loan');
});
test('equipment category without arrival uses 90 days', () => {
  const result = sequenceSignals(company.companyId, signals.map(signal => ({ ...signal, equipmentArrived: false })), asOf);
  assert.equal(result.contactWindow?.end, '2027-02-05');
});
test('secondary sources cannot yield High and same-category evidence cannot qualify', () => {
  assert.equal(sequenceSignals(company.companyId, signals.map(signal => ({ ...signal, sourceType: 'trade_press' })), asOf).confidence, 'Medium');
  const result = sequenceSignals(company.companyId, signals.map(signal => ({ ...signal, category: 'operations', equipmentArrived: false })), asOf);
  assert.equal(result.qualified, false); assert.equal(result.confidence, 'Medium');
});
test('old, future, duplicate and invalid records cannot inflate evidence', () => {
  assert.equal(sequenceSignals(company.companyId, signals, '2028-01-01').qualified, false);
  assert.equal(sequenceSignals(company.companyId, signals, '2026-01-01').recentSignalCount, 0);
  assert.throws(() => sequenceSignals(company.companyId, [signals[0], signals[0]], asOf));
  assert.throws(() => sequenceSignals(company.companyId, [{ ...signals[0], date: '2026-02-30' }], asOf));
  assert.throws(() => sequenceSignals('other', signals, asOf));
  assert.equal(sequenceSignals(company.companyId, [], asOf).contactWindow, null);
});
test('180-day inclusion and contact-window expiry boundaries', () => {
  const record = { ...signals[0], date: '2026-06-08' };
  assert.equal(sequenceSignals(company.companyId, [record], asOf).recentSignalCount, 1);
  assert.equal(sequenceSignals(company.companyId, [{ ...record, date: '2026-06-07' }], asOf).recentSignalCount, 0);
  assert.equal(sequenceSignals(company.companyId, signals, '2027-01-06').windowOpen, true);
  assert.equal(sequenceSignals(company.companyId, signals, '2027-01-07').outreachEligible, false);
});
test('name similarity alone requires review; hard anchors permit matching', () => {
  assert.equal(resolveEntity({ name: 'Sorrelwick Cold Storage Inc' }, [company]).status, 'manual_review');
  for (const anchor of [{ domain: company.domain }, { streetAddress: '123 Main Street Tacoma WA' }, { registryIds: ['WA:123'] }, { executiveNames: ['Dana Whitfield'] }]) {
    assert.equal(resolveEntity({ name: company.name, ...anchor }, [{ ...company, ...anchor }]).status, 'matched');
  }
  assert.equal(resolveEntity({ name: 'Unrelated Firm' }, [company]).status, 'new');
  assert.equal(resolveEntity({ name: company.name, domain: company.domain }, [company, { ...company, companyId: 'other' }]).status, 'manual_review');
  assert.throws(() => resolveEntity({ name: 'LLC' }, [company]));
  assert.ok(Math.abs(jaroWinkler('martha', 'marhta') - .9611111111) < .000001);
});
test('seed data is labeled and contacts do not claim actual verification', () => {
  assert.ok(company.isSampleData && signals.every(signal => signal.isSampleData) && contacts.every(contact => contact.isSampleData));
  assert.equal(contacts[0].emailVerified, false);
  assert.equal(evaluateProspect({ ...company, isSampleData: false }, signals, breakdown, asOf).isSampleData, true);
});
