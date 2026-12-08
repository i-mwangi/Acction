import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmIcp } from '../src/app/service';
import { collapseSpendingDuplicates, importSpending } from '../src/app/publicAwards';
import { mapSpendingRows } from '../src/integrations/spending';
import { emptyWorkspace } from '../src/data/workspace';

const asOf = '2026-12-07';
const award = { awardId: 'W911PT26PA120', recipientName: 'ZABRE GROUP LLC', date: '2026-07-01', title: '$58,200 contract from Department of Defense: steel flooring', sourceUrl: 'https://www.usaspending.gov/award/CONT_AWD_W911PT26PA120_9700_-NONE-_-NONE-' };

test('spending rows keep the recipient, date, and public source page', () => {
  const [mapped] = mapSpendingRows([{ 'Award ID': 'W911PT26PA120', 'Recipient Name': 'ZABRE GROUP LLC', 'Start Date': '2026-07-01', 'Award Amount': 58200, Description: 'Install a new structural steel flooring system.', generated_internal_id: 'CONT_AWD_W911PT26PA120_9700_-NONE-_-NONE-', 'Awarding Agency': 'Department of Defense' }, { 'Award ID': 'FUTURE123', 'Recipient Name': 'LATER LLC', 'Start Date': '2029-04-30', Description: 'Future work', generated_internal_id: 'CONT_AWD_FUTURE' }], '2026-12-07');
  assert.equal(mapped.recipientName, 'ZABRE GROUP LLC');
  assert.equal(mapped.date, '2026-07-01');
  assert.equal(mapped.sourceUrl, 'https://www.usaspending.gov/award/CONT_AWD_W911PT26PA120_9700_-NONE-_-NONE-');
  assert.match(mapped.title, /\$58,200/);
});

test('a spending record is saved once, with a source link and no invented person', () => {
  const confirmed = confirmIcp(emptyWorkspace(), { industries: 'Manufacturing' }, asOf);
  const first = importSpending(confirmed, [award], asOf);
  assert.equal(first.imported, 1);
  assert.equal(first.state.companies.filter(company => !company.isSampleData).length, 1);
  assert.equal(first.state.contacts.length, 0);
  assert.equal(first.state.signals[0].sourceType, 'contract_award');
  assert.equal(first.state.signals[0].isSampleData, false);
  const second = importSpending(first.state, [award], asOf);
  assert.equal(second.imported, 0);
  assert.equal(second.state.signals.length, 1);
});

test('an earlier spending save is not copied when the same record is checked again', () => {
  const confirmed = confirmIcp(emptyWorkspace(), { industries: 'Manufacturing' }, asOf);
  const earlier = importSpending(confirmed, [award], asOf).state;
  const renamed = { ...earlier, signals: earlier.signals.map(signal => ({ ...signal, signalId: signal.signalId.replace('spend-', 'usa-') })), companies: earlier.companies.map(company => ({ ...company, registryIds: company.registryIds?.map(id => id.replace('spending-recipient:', 'usaspending-recipient:')) })) };
  const doubled = { ...renamed, companies: [...renamed.companies, { ...renamed.companies[0], companyId: 'comp_copy', registryIds: ['spending-recipient:zabre group'] }], signals: [...renamed.signals, { ...renamed.signals[0], signalId: 'spend-W911PT26PA120', companyId: 'comp_copy' }] };
  const folded = collapseSpendingDuplicates(doubled);
  assert.equal(folded.companies.length, 1);
  assert.equal(folded.signals.length, 1);
  const again = importSpending(folded, [award], asOf);
  assert.equal(again.imported, 0);
  assert.equal(again.state.companies.length, 1);
});

test('a spending record from an unrecognized page is refused', () => {
  const confirmed = confirmIcp(emptyWorkspace(), { industries: 'Manufacturing' }, asOf);
  assert.throws(() => importSpending(confirmed, [{ ...award, sourceUrl: 'https://example.com/award' }], asOf), /not recognized/);
});
