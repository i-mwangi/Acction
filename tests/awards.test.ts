import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmIcp } from '../src/app/service';
import { importContractAwards } from '../src/app/publicAwards';
import { mapAwardRows } from '../src/integrations/usaspending';
import { emptyWorkspace } from '../src/data/workspace';

const asOf = '2026-12-07';
const award = { awardId: 'W911PT26PA120', recipientName: 'ZABRE GROUP LLC', date: '2026-07-01', title: '$58,200 contract from Department of Defense: steel flooring', sourceUrl: 'https://www.usaspending.gov/award/CONT_AWD_W911PT26PA120_9700_-NONE-_-NONE-' };

test('USAspending rows keep the recipient, date, and public award page', () => {
  const [mapped] = mapAwardRows([{ 'Award ID': 'W911PT26PA120', 'Recipient Name': 'ZABRE GROUP LLC', 'Start Date': '2026-07-01', 'Award Amount': 58200, Description: 'Install a new structural steel flooring system.', generated_internal_id: 'CONT_AWD_W911PT26PA120_9700_-NONE-_-NONE-', 'Awarding Agency': 'Department of Defense' }, { 'Award ID': 'FUTURE123', 'Recipient Name': 'LATER LLC', 'Start Date': '2029-04-30', Description: 'Future work', generated_internal_id: 'CONT_AWD_FUTURE' }], '2026-12-07');
  assert.equal(mapped.recipientName, 'ZABRE GROUP LLC');
  assert.equal(mapped.date, '2026-07-01');
  assert.equal(mapped.sourceUrl, 'https://www.usaspending.gov/award/CONT_AWD_W911PT26PA120_9700_-NONE-_-NONE-');
  assert.match(mapped.title, /\$58,200/);
});

test('a public award is saved once, with a source link and no invented person', () => {
  const confirmed = confirmIcp(emptyWorkspace(), { industries: 'Manufacturing' }, asOf);
  const first = importContractAwards(confirmed, [award], 'Manufacturing', asOf);
  assert.equal(first.imported, 1);
  assert.equal(first.state.companies.filter(company => !company.isSampleData).length, 1);
  assert.equal(first.state.contacts.length, 0);
  assert.equal(first.state.signals[0].sourceType, 'contract_award');
  assert.equal(first.state.signals[0].isSampleData, false);
  const second = importContractAwards(first.state, [award], 'Manufacturing', asOf);
  assert.equal(second.imported, 0);
  assert.equal(second.state.signals.length, 1);
});

test('awards from anywhere except USAspending are refused', () => {
  const confirmed = confirmIcp(emptyWorkspace(), { industries: 'Manufacturing' }, asOf);
  assert.throws(() => importContractAwards(confirmed, [{ ...award, sourceUrl: 'https://example.com/award' }], 'Manufacturing', asOf), /USAspending/);
});
