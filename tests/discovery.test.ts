import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyWorkspace } from '../src/data/workspace';
import { confirmIcp, decideReview, workspaceView } from '../src/app/service';
import { discoveryAllowance, discoveryFilters, employeeRange, importDiscoveredCompanies, matchesDiscovery, pdlQuery, readPdl, PdlRequestError, safePdlDiagnostic } from '../src/app/discovery';
import { commandPreview } from '../src/app/commands';
import { companyLinkedInUrl, publicCompanyUrl } from '../src/engine/companyProfile';

const date = '2026-12-10';
const state = () => confirmIcp(emptyWorkspace(), { industries: 'Food Production', sizes: '51-200', roles: 'Plant Manager' }, date);
const row = { id: 'pdl-company-123', display_name: 'Real Foods Ltd', website: 'realfoods.test', industry: 'food production', employee_count: 100, linkedin_url: 'linkedin.com/company/real-foods', summary: 'Food manufacturer', location: { name: 'Nairobi, Kenya', country: 'kenya' }, founded: 2005 };
const response = async () => ({ ok: true, status: 200, json: async () => ({ data: [row] }) });

test('credit allowance searches only the shortfall and obeys the request and daily caps', () => {
  assert.equal(discoveryAllowance(12, 4, 25, 0), 8);
  assert.equal(discoveryAllowance(12, 12, 25, 0), 0);
  assert.equal(discoveryAllowance(100, 0, 100, 0), 25);
  assert.equal(discoveryAllowance(12, 4, 25, 22), 3);
  assert.equal(discoveryAllowance(12, 4, 25, 25), 0);
});

test('PDL search constructs bounded ICP filters without a US restriction or credentials in URLs', async () => {
  const filters = discoveryFilters(state());
  const query = pdlQuery(filters, ['existing.test']);
  assert.match(JSON.stringify(query), /food production/); assert.match(JSON.stringify(query), /employee_count/);
  assert.doesNotMatch(JSON.stringify(query), /minimum_should_match/, 'PDL interprets this unsupported option as a company field and rejects it');
  assert.doesNotMatch(JSON.stringify(query), /united states|country/);
  const records = await readPdl('secret-key', query, 12, async (url, init) => {
    assert.equal(new URL(url).origin, 'https://api.peopledatalabs.com');
    assert.equal(new URL(url).searchParams.get('size'), '12'); assert.ok(!url.includes('secret-key'));
    assert.deepEqual(JSON.parse(new URL(url).searchParams.get('query')!), { query });
    assert.equal(init.headers['X-Api-Key'], 'secret-key'); return response();
  });
  assert.equal(records[0].website, 'https://realfoods.test/'); assert.equal(records[0].linkedinUrl, 'https://linkedin.com/company/real-foods');
  assert.equal(records[0].country, 'kenya'); assert.equal(records[0].description, 'Food manufacturer');
  assert.equal(records[0].employeeCount, 100); assert.equal(records[0].foundedYear, 2005);
  await assert.rejects(readPdl('key', query, 26, response), /1–25/);
});

test('PDL connection check and industry search both use the documented Elasticsearch query envelope', async () => {
  for (const clause of [{ term: { website: 'acction-connection-check.invalid' } }, pdlQuery(discoveryFilters(state()))]) {
    await readPdl('key', clause, 1, async url => {
      const query = JSON.parse(new URL(url).searchParams.get('query')!);
      assert.ok(query.query); assert.equal(query.bool, undefined); assert.equal(query.term, undefined);
      return { ok: false, status: 404, json: async () => ({}) };
    });
  }
  assert.deepEqual(employeeRange('1000+'), { gte: 1000 });
  assert.deepEqual(employeeRange('51-200'), { gte: 51, lte: 200 });
  assert.throws(() => employeeRange('200-51'), /Invalid/);
  assert.throws(() => employeeRange('unknown'), /ranges/);
  assert.doesNotMatch(JSON.stringify(pdlQuery({ industries: ['food production'], sizes: ['1000+'] })), /null/);
  await assert.rejects(readPdl('key', {}, 1, async () => ({ ok: false, status: 400, json: async () => ({}) })), error => error instanceof PdlRequestError && error.status === 400);
});

test('empty search results never claim corroboration or a live Rovo handoff', () => {
  const result = commandPreview(state(), 'Find me 12 leads', 'Primary ICP', date);
  assert.equal(result.companyIds.length, 0);
  assert.match(result.answer, /No stored companies match/);
  assert.doesNotMatch(result.answer, /Each has|evidence-qualified|local command preview|opens the Rovo/);
});

test('provider diagnostics preserve useful validation reasons but redact credentials and controls', async () => {
  const message = safePdlDiagnostic({ error: { message: 'Unsupported field; api_key=secret-key\nAuthorization: Bearer another-secret' } }, 'secret-key');
  assert.match(message, /Unsupported field/); assert.doesNotMatch(message, /secret-key|another-secret|\n/);
  await assert.rejects(readPdl('secret-key', {}, 1, async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'Invalid field with key secret-key' } }) })), error => String(error).includes('Invalid field') && !String(error).includes('secret-key'));
});

test('worldwide records combine with CRM companies, preserve contacts and do not create buying signals', async () => {
  const existing = state();
  existing.companies.push({ companyId: 'crm', name: 'Real Foods Ltd', domain: 'realfoods.test', employeeCount: 100, industry: 'Food Production', vertical: 'Manufacturing', isSampleData: false, crmSource: { provider: 'HubSpot', portalId: '123', recordId: '1', importedAt: date } });
  existing.contacts.push({ contactId: 'buyer', companyId: 'crm', name: 'Pat', title: 'Plant Manager', email: 'pat@realfoods.test', emailVerified: false, isSampleData: false });
  const profiles = await readPdl('key', pdlQuery(discoveryFilters(existing)), 12, response);
  const enriched = importDiscoveredCompanies(existing, profiles, discoveryFilters(existing), date);
  const repeated = importDiscoveredCompanies(enriched, profiles, discoveryFilters(existing), date);
  assert.equal(repeated.companies.length, 1); assert.equal(repeated.companies[0].companyId, 'crm');
  assert.equal(repeated.companies[0].crmSource?.provider, 'HubSpot'); assert.equal(repeated.companies[0].description, 'Food manufacturer');
  assert.equal(repeated.contacts.length, 1); assert.equal(repeated.signals.length, 0);
  assert.equal(workspaceView(repeated, date).accounts[0].tier, 'C');
  assert.equal(workspaceView(repeated, date).accounts[0].outreachEligible, false);
});

test('name-only identities require review and approval applies enrichment without losing the target ID', async () => {
  const existing = state(); existing.companies.push({ companyId: 'crm', name: row.display_name, vertical: 'Manufacturing', isSampleData: false });
  const profiles = await readPdl('key', {}, 12, response);
  const held = importDiscoveredCompanies(existing, profiles, discoveryFilters(existing), date);
  assert.equal(held.reviews[0].status, 'pending'); assert.equal(held.companies[0].website, undefined);
  const approved = decideReview(held, held.reviews[0].reviewId, 'approved');
  assert.equal(approved.companies[0].companyId, 'crm'); assert.equal(approved.companies[0].website, 'https://realfoods.test/');
  assert.equal(importDiscoveredCompanies(approved, profiles, discoveryFilters(existing), date).companies.length, 1);
  const sample = state(); sample.companies.push({ ...profiles[0], isSampleData: true });
  assert.equal(importDiscoveredCompanies(sample, profiles, discoveryFilters(sample), date).companies.length, 2);
});

test('only actual industry and size matches appear in real chat results; missing contacts and links stay unknown', async () => {
  const initial = state();
  const profiles = await readPdl('key', {}, 12, response);
  let data = importDiscoveredCompanies(initial, profiles, discoveryFilters(initial), date);
  data.companies.push({ companyId: 'wrong', name: 'Unrelated Bank', industry: 'banking', employeeCount: 100, vertical: 'Fintech', isSampleData: false });
  const result = commandPreview(data, 'Find me 12 leads', 'Primary ICP', date);
  assert.deepEqual(result.companyIds, ['pdl:pdl-company-123']); assert.match(result.answer, /watchlist/);
  assert.equal(data.contacts.length, 0); assert.equal(matchesDiscovery({ ...profiles[0], employeeCount: undefined }, discoveryFilters(initial)), false);
  assert.equal(matchesDiscovery({ ...profiles[0], employeeCount: 999 }, discoveryFilters(initial)), false);
  const sparse = await readPdl('key', {}, 1, async () => ({ ok: true, status: 200, json: async () => ({ data: [{ id: 'sparse', name: 'Sparse', industry: 'food production' }] }) }));
  assert.equal(sparse[0].website, undefined); assert.equal(sparse[0].linkedinUrl, undefined);
});

test('provider no-results, quota failures and malformed data are handled without leaking credentials', async () => {
  assert.deepEqual(await readPdl('secret', {}, 1, async () => ({ ok: false, status: 404, json: async () => ({}) })), []);
  for (const status of [401, 403, 429, 500]) await assert.rejects(readPdl('secret', {}, 1, async () => ({ ok: false, status, json: async () => ({ key: 'secret' }) })), error => !String(error).includes('secret'));
  await assert.rejects(readPdl('secret', {}, 1, async () => { throw new Error('secret raw transport details'); }), error => !String(error).includes('secret'));
  await assert.rejects(readPdl('key', {}, 1, async () => ({ ok: true, status: 200, json: async () => ({ data: [row, row] }) })), /Unexpected/);
  assert.equal(publicCompanyUrl('javascript:alert(1)'), undefined); assert.equal(publicCompanyUrl('https://user:pass@example.com'), undefined);
  assert.equal(companyLinkedInUrl('https://linkedin.com.evil.test/company/fake'), undefined);
  assert.equal(companyLinkedInUrl('https://linkedin.com/in/person'), undefined);
});
