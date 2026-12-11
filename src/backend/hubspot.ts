import { fetch } from '@forge/api';
import { kvs } from '@forge/kvs';
import { accountIdFromContext } from './identity';
import type { UserContext } from './identity';
import { changeWorkspace, readWorkspace } from './repository';
import { importHubSpot, readHubSpot } from '../app/hubspot';
import { requireAppLicense } from './licensing';
import { verticals } from '../engine/types';
import type { Vertical } from '../engine/types';

const secretKey = (context: UserContext) => { requireAppLicense(); return `hubspot:credential:${accountIdFromContext(context)}`; };
interface Credential { token: string; portalId: string; vertical: Vertical }
export async function connectHubSpot(context: UserContext, payload: Record<string, unknown>) {
  const { token, portalId, vertical } = payload;
  if (typeof token !== 'string' || token.length < 10 || token.length > 2000 || /\s/.test(token)) throw new Error('Enter a valid HubSpot service key.');
  if (typeof portalId !== 'string' || !/^\d{1,20}$/.test(portalId)) throw new Error('Enter the numeric HubSpot account ID from your HubSpot URL.');
  if (!verticals.includes(vertical as Vertical)) throw new Error('Select a vertical for the imported CRM companies.');
  // Validate both read scopes before storing. No credential or upstream response is logged or returned.
  await readHubSpot(token, fetch);
  await kvs.setSecret(secretKey(context), { token, portalId, vertical });
  return changeWorkspace(context, state => ({ ...state, hubspot: { connected: true, enabled: true, portalId } }));
}
export async function syncHubSpot(context: UserContext) {
  const credential = await kvs.getSecret<Credential>(secretKey(context));
  if (!credential) throw new Error('Connect HubSpot first.');
  const batch = await readHubSpot(credential.token, fetch);
  return changeWorkspace(context, state => importHubSpot(state, batch, credential.portalId, credential.vertical, new Date().toISOString().slice(0, 10)));
}
export async function syncHubSpotIfConnected(context: UserContext) {
  const state = await readWorkspace(context);
  return state.hubspot?.connected && state.hubspot.enabled !== false ? syncHubSpot(context) : state;
}
export async function disconnectHubSpot(context: UserContext) {
  await kvs.deleteSecret(secretKey(context));
  return changeWorkspace(context, state => ({ ...state, hubspot: state.hubspot ? { ...state.hubspot, connected: false } : undefined }));
}
