import test from 'node:test';
import assert from 'node:assert/strict';
import { importHubSpot, readHubSpot } from '../src/app/hubspot';
import type { CrmRecord, HubSpotBatch } from '../src/app/hubspot';
import { emptyWorkspace } from '../src/data/workspace';
import { workspaceView } from '../src/app/service';
import { commandPreview } from '../src/app/commands';
import { confirmIcp } from '../src/app/service';

const company: CrmRecord = { id: '1', properties: { name: 'Test Manufacturing', domain: 'test.example.org', numberofemployees: '80' } };
const contact: CrmRecord = { id: '2', properties: { firstname: 'Test', lastname: 'Buyer', jobtitle: 'Plant Manager', email: 'buyer@example.org' }, associations: { companies: { results: [{ id: '1' }] } } };
const batch: HubSpotBatch = { companies: [company], contacts: [contact], hasMore: false };
const date = '2026-12-06';

test('HubSpot import is repeat-safe, preserves exact CRM association and does not manufacture intent', () => {
  const first = importHubSpot(emptyWorkspace(), batch, '123', 'Manufacturing', date);
  const second = importHubSpot(first, batch, '123', 'Manufacturing', date);
  assert.equal(second.companies.length, 1); assert.equal(second.contacts.length, 1);
  assert.equal(second.companies[0].employeeCount, 80);
  assert.equal(second.contacts[0].companyId, second.companies[0].companyId);
  assert.equal(second.contacts[0].emailVerified, false);
  const view = workspaceView(second, date);
  assert.equal(view.accounts[0].tier, 'C'); assert.equal(view.accounts[0].outreachEligible, false);
  assert.equal(second.signals.length, 0);
  const blocked = commandPreview(second, 'find me 12 leads', 'Manufacturing', date);
  assert.equal(blocked.companyIds.length, 0); assert.match(blocked.answer, /Confirm your ICP first/);
  const confirmed = confirmIcp(second, { industries: 'Manufacturing', roles: 'Plant Manager' }, date);
  const result = commandPreview(confirmed, 'find me 12 leads', 'Manufacturing', date);
  assert.equal(result.companyIds.length, 1); assert.match(result.answer, /watchlist/);
});

test('HubSpot name-only matches require explicit review; approved identity can attach next sync', () => {
  const state = emptyWorkspace(); state.companies.push({ companyId: 'existing', name: company.properties.name!, vertical: 'Manufacturing', isSampleData: false });
  const held = importHubSpot(state, batch, '123', 'Manufacturing', date);
  assert.equal(held.companies.length, 1); assert.equal(held.contacts.length, 0); assert.equal(held.reviews[0].status, 'pending');
  held.reviews[0] = { ...held.reviews[0], status: 'approved' };
  const accepted = importHubSpot(held, batch, '123', 'Manufacturing', date);
  assert.equal(accepted.contacts[0].companyId, 'existing');
  assert.equal(held.companies[0].registryIds, undefined, 'import must not mutate prior state');
});

test('HubSpot contacts without a returned association are not assigned by guessed email domain', () => {
  const result = importHubSpot(emptyWorkspace(), { ...batch, contacts: [{ ...contact, associations: undefined }] }, '123', 'Manufacturing', date);
  assert.equal(result.contacts.length, 0);
});

test('HubSpot importer never auto-merges CRM records into sample accounts', () => {
  const state = emptyWorkspace(); state.companies.push({ companyId: 'sample', name: company.properties.name!, domain: company.properties.domain!, vertical: 'Manufacturing', isSampleData: true });
  const result = importHubSpot(state, batch, '123', 'Manufacturing', date);
  assert.equal(result.companies.length, 2); assert.notEqual(result.contacts[0].companyId, 'sample');
});

test('HubSpot reader bounds pagination and does not follow untrusted paging links', async () => {
  const urls: string[] = [];
  const result = await readHubSpot('test-key', async (url, options) => {
    urls.push(url); assert.equal(options.headers.Authorization, 'Bearer test-key');
    return { ok: true, status: 200, json: async () => ({ results: [], paging: { next: { after: '12&token=bad', link: 'https://evil.example' } } }) };
  });
  assert.equal(urls.length, 4); assert.ok(urls.every(url => new URL(url).origin === 'https://api.hubapi.com'));
  assert.equal(new URL(urls[2]).searchParams.get('after'), '12&token=bad'); assert.equal(result.hasMore, true);
});

test('HubSpot errors do not expose key or raw provider response', async () => {
  await assert.rejects(readHubSpot('secret', async () => ({ ok: false, status: 403, json: async () => ({ token: 'secret' }) })), /read access/);
  await assert.rejects(readHubSpot('secret', async () => ({ ok: false, status: 429, json: async () => ({}) })), /rate limit/);
});
