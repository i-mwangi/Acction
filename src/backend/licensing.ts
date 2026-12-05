import { getAppContext } from '@forge/api';
import { assertLicense } from '../engine/licensing';

// Runtime-signed Forge context only; never trust a client/model-supplied license.
export function requireAppLicense(): void { assertLicense(getAppContext()); }
