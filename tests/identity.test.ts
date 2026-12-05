import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountIdFromContext } from '../src/backend/identity';

test('resolvers and raw Rovo/MCP functions resolve the same workspace owner', () => {
  assert.equal(accountIdFromContext({ accountId: 'user-a' }), 'user-a');
  assert.equal(accountIdFromContext({ principal: { accountId: 'user-a' } }), 'user-a');
});
test('principal wins over conflicting metadata and impersonating actor', () => {
  assert.equal(accountIdFromContext({ principal: { accountId: 'user-a' }, accountId: 'other', actorAccountId: 'admin' }), 'user-a');
  assert.throws(() => accountIdFromContext({ actorAccountId: 'admin' }));
});
test('missing principals and model-supplied payload contexts cannot choose workspace ownership', () => {
  assert.throws(() => accountIdFromContext({}));
  assert.throws(() => accountIdFromContext({ principal: { accountId: '' } }));
  const untrusted = { payload: { context: { accountId: 'victim' } } };
  assert.throws(() => accountIdFromContext(untrusted as unknown as Parameters<typeof accountIdFromContext>[0]));
});
