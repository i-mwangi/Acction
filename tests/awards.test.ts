import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmIcp } from '../src/app/service';
import { collapseSpendingDuplicates, importDatedRecords, importSpending } from '../src/app/publicAwards';
import { mapLoanRows } from '../src/integrations/loans';
import { mapPermitRows } from '../src/integrations/permits';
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
  earlier.companies[0].domain = 'zabre.test';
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

test('loan filings and permits keep the company, date, and public page, and add no person', () => {
  const [loan] = mapLoanRows([{ id_lien_flng_nbr: '0005425622', debtor_nm_bus: 'BELLE FOODS & PIZZA LLC', dt_accept: '2026-12-07T00:00:00.000', sec_party_nm_bus: 'FIRST CORPORATE SOLUTIONS', cd_flng_type: 'ORIG FIN STMT' }, { id_lien_flng_nbr: '0003159456', debtor_nm_bus: 'DEVS FOODS, LLC', dt_accept: '2026-12-03T00:00:00.000', cd_flng_type: 'AMENDMENT' }], '2026-12-07');
  assert.equal(loan.debtorName, 'BELLE FOODS & PIZZA LLC');
  assert.equal(loan.date, '2026-12-07');
  assert.match(loan.sourceUrl, /^https:\/\/data\.ct\.gov\//);
  const [permit] = mapPermitRows([{ permit_number: '2026-155476 MP', contractor_company_name: 'Mission Restaurant Supply Co.', issue_date: '2026-12-06T00:00:00.000', description: 'Refrigeration ONLY installing walk in boxes', link: { url: 'https://abc.austintexas.gov/web/permit/public-search-other?t_detail=1&t_selected_folderrsn=13811824' } }, { permit_number: '1', contractor_company_name: 'Nope', issue_date: '2026-12-06T00:00:00.000', description: 'Food', link: { url: 'https://example.com/permit' } }], '2026-12-07');
  assert.equal(permit.contractorName, 'Mission Restaurant Supply Co.');
  assert.equal('companyName' in permit, false, 'contractor must not be represented as the buyer');
  assert.equal(permit.permitId, '2026-155476-MP');
  const confirmed = confirmIcp(emptyWorkspace(), { industries: 'Food Production' }, asOf);
  const saved = importDatedRecords(confirmed, [{ recordId: loan.filingId, companyName: loan.debtorName, date: loan.date, title: loan.title, sourceUrl: loan.sourceUrl, category: 'money_moving', sourceType: 'loan_filing', registryPrefix: 'loan-debtor', signalPrefix: 'loan' }], '2026-12-07');
  assert.equal(saved.imported, 1);
  assert.equal(saved.state.contacts.length, 0);
  assert.equal(saved.state.signals[0].sourceType, 'loan_filing');
  assert.throws(() => importDatedRecords(confirmed, [{ recordId: '2026-1', companyName: 'Nope', date: '2026-12-06', title: 'Permit', sourceUrl: 'https://example.com/permit', category: 'building', sourceType: 'government', registryPrefix: 'permit-contractor', signalPrefix: 'permit' }], '2026-12-07'), /not recognized/);
  const fintech = importDatedRecords(confirmed, [{ recordId: loan.filingId, companyName: 'NORTH PAYMENT LLC', date: loan.date, title: loan.title, sourceUrl: loan.sourceUrl, category: 'money_moving', sourceType: 'loan_filing', registryPrefix: 'loan-debtor', signalPrefix: 'loan' }], '2026-12-07', 'Fintech');
  assert.equal(fintech.state.companies.find(company => company.name === 'NORTH PAYMENT LLC')?.vertical, 'Unclassified');
});
