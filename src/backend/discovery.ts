import { fetch } from '@forge/api';
import { kvs } from '@forge/kvs';
import { accountIdFromContext, type UserContext } from './identity';
import { requireAppLicense } from './licensing';
import { readWorkspace, changeWorkspace } from './repository';
import { discoveryAllowance, discoveryFilters, importDiscoveredCompanies, matchesDiscovery, pdlQuery, readPdl, PdlRequestError } from '../app/discovery';
import { commandPreview, selectedIcp } from '../app/commands';

const owner = (context: UserContext) => { requireAppLicense(); return `discovery:${accountIdFromContext(context)}`; };
export async function connectDiscovery(context: UserContext, payload: Record<string, unknown>) {
  const { token, dailyCap, confirmed } = payload;
  if (typeof token !== 'string' || token.length < 10 || token.length > 2000 || /\s/.test(token)) throw new Error('Enter a valid PDL API key.');
  if (!Number.isInteger(dailyCap) || Number(dailyCap) < 1 || Number(dailyCap) > 100) throw new Error('Daily record-request cap must be 1–100.');
  if (confirmed !== true) throw new Error('Confirm your PDL access and credit usage before connecting.');
  // No-match query checks Company Search access without intentionally retrieving a billable record.
  await readPdl(token, { term: { website: 'acction-connection-check.invalid' } }, 1, fetch);
  await kvs.setSecret(`${owner(context)}:credential`, { token, dailyCap });
  return changeWorkspace(context, state => ({ ...state, discovery: { connected: true, enabled: true, dailyCap: Number(dailyCap) } }));
}
export async function disconnectDiscovery(context: UserContext) {
  await kvs.deleteSecret(`${owner(context)}:credential`);
  return changeWorkspace(context, state => ({ ...state, discovery: state.discovery ? { ...state.discovery, connected: false } : undefined }));
}
export async function discoverIfConnected(context: UserContext, prompt: string, icp: string): Promise<string> {
  const state = await readWorkspace(context), asOf = new Date().toISOString().slice(0, 10);
  const command = commandPreview(state, prompt, icp, asOf);
  if (command.intent !== 'discover' || !state.knowledge.rules.length) return '';
  if (!state.discovery?.connected) return 'Worldwide discovery is not connected. Showing stored results. ';
  if (state.discovery.enabled === false) return 'Worldwide discovery is paused. Showing stored results. ';
  const selection = selectedIcp(prompt, icp);
  const filters = discoveryFilters(state, selection);
  const matched = state.companies.filter(company => !company.isSampleData && matchesDiscovery(company, filters));
  const shortage = Math.max(0, Math.min(100, command.requested) - matched.length);
  if (!shortage) return 'Matching stored companies already satisfy this request. ';
  const prefix = owner(context), lock = `${prefix}:search-lock`, lease = crypto.randomUUID();
  try { await kvs.set(lock, lease, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 1, unit: 'MINUTES' } }); }
  catch { throw new Error('A worldwide search is already running. Wait before trying again.'); }
  try {
    const credential = await kvs.getSecret<{ token: string; dailyCap: number }>(`${prefix}:credential`);
    if (!credential) throw new Error('Reconnect People Data Labs before searching.');
    const key = `${prefix}:budget:${asOf}`, spent = await kvs.get<number>(key) ?? 0;
    const limit = discoveryAllowance(command.requested, matched.length, credential.dailyCap, spent);
    if (limit < 1) return 'Daily discovery request cap reached. Showing stored results. ';
    // Reserve maximum possible records before calling the provider. Failed/ambiguous calls retain the reservation.
    await kvs.set(key, spent + limit, { ttl: { value: 2, unit: 'DAYS' } });
    const query = pdlQuery(filters, state.companies.filter(company => !company.isSampleData).flatMap(company => company.domain ? [company.domain] : []));
    let companies;
    try { companies = await readPdl(credential.token, query, limit, fetch); }
    catch (error) {
      if (error instanceof PdlRequestError && [400, 401, 403, 429].includes(error.status)) await kvs.set(key, spent, { ttl: { value: 2, unit: 'DAYS' } });
      throw error;
    }
    let obsolete = false;
    await changeWorkspace(context, current => {
      if (!current.discovery?.connected || current.discovery.enabled === false || !current.knowledge.rules.length || JSON.stringify(discoveryFilters(current, selection)) !== JSON.stringify(filters)) { obsolete = true; return current; }
      const next = importDiscoveredCompanies(current, companies, filters, asOf);
      return { ...next, discovery: { ...current.discovery, lastSearch: asOf } };
    });
    return obsolete ? 'ICP or connection changed during discovery; obsolete results were discarded. ' : `PDL returned ${companies.length} company profiles (request capped at ${limit}); matching profiles were combined with your stored and HubSpot companies. Ambiguous identities await review. `;
  } finally { if (await kvs.get(lock) === lease) await kvs.delete(lock); }
}
export async function updateDiscoveryCap(context: UserContext, payload: Record<string,unknown>) {
  const cap=payload.dailyCap;
  if (!Number.isInteger(cap) || Number(cap)<1 || Number(cap)>100 || payload.confirmed!==true) throw new Error('Confirm a daily record cap between 1 and 100.');
  const state=await readWorkspace(context);if(!state.discovery?.connected)throw new Error('Connect PDL first.');
  const prefix=owner(context),lock=`${prefix}:search-lock`,lease=crypto.randomUUID();
  try{await kvs.set(lock,lease,{keyPolicy:'FAIL_IF_EXISTS',ttl:{value:1,unit:'MINUTES'}});}catch{throw new Error('A PDL operation is running. Retry shortly.');}
  try{const credential=await kvs.getSecret<{token:string;dailyCap:number}>(`${prefix}:credential`);if(!credential)throw new Error('Reconnect PDL.');
    await kvs.setSecret(`${prefix}:credential`,{...credential,dailyCap:Number(cap)});
    return await changeWorkspace(context,current=>({...current,discovery:current.discovery?{...current.discovery,dailyCap:Number(cap)}:undefined}));
  }finally{if(await kvs.get(lock)===lease)await kvs.delete(lock);}
}
