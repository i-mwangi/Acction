import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertLicense } from '../src/engine/licensing';

test('production requires an active license including active trial entitlements', () => {
  assert.doesNotThrow(() => assertLicense({ environmentType: 'PRODUCTION', license: { active: true } }));
  for (const license of [undefined, {}, { active: false }]) {
    assert.throws(() => assertLicense({ environmentType: 'PRODUCTION', license }), /active Acction Marketplace license/);
  }
});
test('non-production runs without billing, but an explicit inactive test license is enforced', () => {
  for (const environmentType of ['DEVELOPMENT', 'STAGING']) {
    assert.doesNotThrow(() => assertLicense({ environmentType }));
    assert.throws(() => assertLicense({ environmentType, license: { active: false } }));
  }
});
test('unknown environments and legacy or fabricated flags do not unlock unlicensed production', () => {
  assert.throws(() => assertLicense({ environmentType: '' }));
  assert.throws(() => assertLicense({ environmentType: 'PRODUCTION', license: { isActive: true } } as unknown as Parameters<typeof assertLicense>[0]));
});
