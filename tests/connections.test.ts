import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyWorkspace } from '../src/data/workspace';
import { workflowMutation } from '../src/app/actions';

test('connection switches pause and resume configured integrations while retaining saved connection metadata', () => {
  const state = { ...emptyWorkspace(), discovery: { connected: true, dailyCap: 25, lastSearch: '2026-12-11' }, hubspot: { connected: true, portalId: '123', lastSync: '2026-12-11', importedCompanies: 3 } };
  for (const connection of ['hubspot', 'discovery'] as const) {
    const paused = workflowMutation(state, 'setConnectionEnabled', { connection, enabled: false }, '2026-12-11');
    assert.equal(paused[connection]?.enabled, false); assert.equal(paused[connection]?.connected, true);
    const resumed = workflowMutation(paused, 'setConnectionEnabled', { connection, enabled: true }, '2026-12-11');
    assert.equal(resumed[connection]?.enabled, true);
    assert.equal(resumed.discovery?.dailyCap, 25); assert.equal(resumed.hubspot?.portalId, '123');
    assert.equal(resumed.companies, state.companies); assert.equal(state[connection].connected, true);
  }
  assert.throws(() => workflowMutation(emptyWorkspace(), 'setConnectionEnabled', { connection: 'discovery', enabled: true }, ''), /Connect/);
  assert.throws(() => workflowMutation(state, 'setConnectionEnabled', { connection: 'unknown', enabled: true }, ''), /Choose/);
  assert.throws(() => workflowMutation(state, 'setConnectionEnabled', { connection: 'hubspot', enabled: 'true' }, ''), /Choose/);
});
