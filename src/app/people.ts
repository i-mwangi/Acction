import { expandRoles, matchesRole } from './buyerRoles';
import type { Company, Contact } from '../engine/types';
import type { Workspace } from '../data/workspace';
import { publicCompanyUrl } from '../engine/companyProfile';
import { PdlRequestError, safePdlDiagnostic } from './discovery';
const text = (v: unknown, max = 200) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
const domain = (v: unknown) => { const url = publicCompanyUrl(v); return url ? new URL(url).hostname.replace(/^www\./, '').toLowerCase() : undefined; };
export function buyerRoles(state: Workspace) {
  const roles = [...new Set(state.knowledge.rules.filter(r => r.key === 'roles' && !r.isSampleData).flatMap(r => r.values).map(v => v.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
  if (!roles.length) throw new Error('Confirm buyer roles in Knowledge Base before enriching contacts.');
  return roles;
}
export function personQuery(company: Company, roles: string[]) {
  if (company.isSampleData) throw new Error('Sample companies cannot use paid person search.');
  roles = expandRoles(roles);
  if (!roles.length) throw new Error('Confirm buyer roles before person search.');
  const pdlId = company.enrichmentSource?.provider === 'People Data Labs' ? company.enrichmentSource.recordId : undefined;
  const website = domain(company.website ?? company.domain);
  if (!pdlId && !website) throw new Error('A company domain or PDL company ID is required.');
  return { bool: { must: [{ bool: { should: [...(pdlId ? [{ term: { job_company_id: pdlId } }] : []), ...(website ? [{ term: { job_company_website: website } }] : [])] } }, { bool: { should: roles.map(role => ({ match_phrase: { job_title: role } })) } }] } };
}
export function personContact(raw: unknown, company: Company, roles: string[], asOf: string): Contact | undefined {
  if (!raw || typeof raw !== 'object') return;
  const row = raw as Record<string, unknown>, id = text(row.id), name = text(row.full_name), title = text(row.job_title);
  const pdlId = company.enrichmentSource?.provider === 'People Data Labs' ? company.enrichmentSource.recordId : undefined;
  const website = domain(company.website ?? company.domain);
  const anchored = (pdlId && row.job_company_id === pdlId) || (website && domain(row.job_company_website) === website);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!id || !name || !title || !anchored || !matchesRole(title,roles)) return;
  const email = text(row.work_email, 254);
  const phone = text(row.mobile_phone, 40);
  const linked = text(row.linkedin_url, 500);
  let linkedin: string | undefined;
  try { const url = new URL(linked?.startsWith('http') ? linked : `https://${linked}`); if (url.protocol === 'https:' && /^(www\.)?linkedin\.com$/.test(url.hostname) && url.pathname.startsWith('/in/')) linkedin = url.href; } catch {}
  return { contactId: `pdl-person:${id}`, companyId: company.companyId, name, title, email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '', emailVerified: false, phone: phone && /^\+?[\d ().-]{7,40}$/.test(phone) ? phone : undefined, phoneVerified: false, linkedin, isSampleData: false, enrichmentSource: { provider: 'People Data Labs', recordId: id, retrievedAt: asOf } };
}
export async function readPdlPerson(key: string, company: Company, roles: string[], asOf: string, http: (url: string, init: { headers: Record<string,string> }) => Promise<{ok:boolean;status:number;headers?:{get(name:string):string|null};json():Promise<unknown>}>, report: (message:string)=>void = () => {}) {
  const query = personQuery(company, roles);
  const params = new URLSearchParams({ query: JSON.stringify({ query }), size: '1' });
  let response;
  try { response = await http(`https://api.peopledatalabs.com/v5/person/search?${params}`, {headers:{'X-Api-Key':key,Accept:'application/json'}}); } catch { throw new PdlRequestError(503); }
  if (response.status === 404) { report('PDL returned no matching buyer profiles.'); return undefined; }
  if (!response.ok) { if (response.status === 403) { const error = new PdlRequestError(403); error.message = 'PDL Person Search is not available with this key or plan. Enable it in your PDL account.'; throw error; } let reason=''; if(response.status===400)try{reason=safePdlDiagnostic(await response.json(),key);}catch{} throw new PdlRequestError(response.status,reason,response.headers?.get('retry-after')); }
  const body = await response.json() as {data?:unknown[]};
  if (!body || !Array.isArray(body.data) || body.data.length > 1) throw new Error('Unexpected PDL person response.');
  const contact = personContact(body.data[0],company,roles,asOf);
  if (!contact) report(body.data.length ? 'Provider result failed employer or buyer-role validation; it was not imported.' : 'PDL returned no matching buyer profiles.');
  return contact;
}
export function applyPerson(state: Workspace, contact: Contact): Workspace {
  const existing = state.contacts.find(c => c.companyId === contact.companyId && (c.contactId === contact.contactId || (contact.linkedin && c.linkedin === contact.linkedin) || (contact.email && c.email.toLowerCase() === contact.email.toLowerCase())));
  if (existing) return {...state, contacts:state.contacts.map(c=>c===existing ? {...contact,...c, title:c.title || contact.title,email:c.email || contact.email,phone:c.phone || contact.phone,linkedin:c.linkedin || contact.linkedin,enrichmentSource:contact.enrichmentSource} : c)};
  return {...state,contacts:[contact,...state.contacts]};
}
