import type { Workspace } from '../data/workspace';
import type { Company, Contact, Vertical } from '../engine/types';
import { nameSimilarity, resolveEntity } from '../engine/resolveEntity';
import { companyLinkedInUrl, publicCompanyUrl } from '../engine/companyProfile';
import { mergeEnrichment } from './discovery';

export interface CrmRecord { id: string; properties: Record<string, string | null>; associations?: Record<string, { results: { id: string }[] }> }
export interface HubSpotBatch { companies: CrmRecord[]; contacts: CrmRecord[]; hasMore: boolean }
type Http = (url: string, options: { headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

// Fixed origin and constructed cursors: never follow a provider-supplied URL with credentials.
export async function readHubSpot(token: string, http: Http): Promise<HubSpotBatch> {
  async function records(kind: 'companies' | 'contacts', pages: number) {
    const results: CrmRecord[] = []; let after: string | undefined;
    const properties = kind === 'companies' ? 'name,domain,industry,numberofemployees,website,linkedin_company_page,description,city,state,country,founded_year' : 'firstname,lastname,email,phone,jobtitle';
    for (let page = 0; page < pages; page++) {
      const params = new URLSearchParams({ limit: '100', properties, associations: kind === 'contacts' ? 'companies' : 'contacts', archived: 'false' });
      if (after) params.set('after', after);
      const response = await http(`https://api.hubapi.com/crm/v3/objects/${kind}?${params}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
      if (!response.ok) throw new Error(response.status === 401 ? 'HubSpot rejected the access key. Check or rotate it.' : response.status === 403 ? 'HubSpot requires read access to Companies and Contacts.' : response.status === 429 ? 'HubSpot rate limit reached. Wait before syncing again.' : `HubSpot request failed (${response.status}). No records imported.`);
      const data = await response.json() as { results?: CrmRecord[]; paging?: { next?: { after?: string } } };
      if (!Array.isArray(data.results)) throw new Error('Unexpected HubSpot response. No records imported.');
      results.push(...data.results);
      after = data.paging?.next?.after;
      if (!after) break;
    }
    return { results, hasMore: !!after };
  }
  const companies = await records('companies', 1), contacts = await records('contacts', 3);
  return { companies: companies.results, contacts: contacts.results, hasMore: companies.hasMore || contacts.hasMore };
}

const clean = (value: string | null | undefined, max = 200) => (value ?? '').trim().slice(0, max);
function domain(value: string | null | undefined) {
  const raw = clean(value); if (!raw) return undefined;
  try { const url = new URL(raw.includes('://') ? raw : `https://${raw}`); return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.hostname.toLowerCase().replace(/^www\./, '') : undefined; } catch { return undefined; }
}

export function importHubSpot(state: Workspace, batch: HubSpotBatch, portalId: string, vertical: Vertical, asOf: string): Workspace {
  const companies: Company[] = state.companies.map(company => ({ ...company, registryIds: company.registryIds ? [...company.registryIds] : undefined })), contacts = [...state.contacts], reviews = [...state.reviews];
  const mapped = new Map<string, string>(); let importedCompanies = 0, importedContacts = 0;
  for (const record of batch.companies) {
    if (!/^\d+$/.test(record.id)) continue;
    const name = clean(record.properties.name); if (!name) continue;
    const registryId = `hubspot:${portalId}:${record.id}`;
    const incoming: Company = { companyId: registryId, name, domain: domain(record.properties.domain), registryIds: [registryId], vertical, industry: clean(record.properties.industry) || undefined, isSampleData: false, crmSource: { provider: 'HubSpot', portalId, recordId: record.id, importedAt: asOf } };
    incoming.website = publicCompanyUrl(record.properties.website ?? record.properties.domain);
    incoming.linkedinUrl = companyLinkedInUrl(record.properties.linkedin_company_page);
    incoming.description = clean(record.properties.description, 1500) || undefined;
    incoming.headquarters = [record.properties.city, record.properties.state, record.properties.country].map(value => clean(value)).filter(Boolean).join(', ') || undefined;
    incoming.country = clean(record.properties.country) || undefined;
    const founded = Number(record.properties.founded_year);
    if (Number.isInteger(founded) && founded > 1000 && founded < 3000) incoming.foundedYear = founded;
    const size = Number(record.properties.numberofemployees);
    if (Number.isInteger(size) && size > 0) incoming.employeeCount = size;
    const approved = reviews.find(review => review.reviewId === `review:${registryId}` && review.status === 'approved');
    const approvedTarget = approved && companies.find(company => !company.isSampleData && company.companyId === approved.targetCompanyId);
    if (approvedTarget) { approvedTarget.registryIds = [...new Set([...(approvedTarget.registryIds ?? []), registryId])]; }
    const existingId = companies.findIndex(company => !company.isSampleData && company.registryIds?.includes(registryId));
    if (existingId >= 0) {
      const existing = companies[existingId];
      companies[existingId] = mergeEnrichment(existing, incoming);
      mapped.set(record.id, existing.companyId); importedCompanies++; continue;
    }
    const resolution = resolveEntity(incoming, companies.filter(company => !company.isSampleData));
    const candidate = companies.find(company => company.companyId === resolution.companyId);
    if (resolution.status === 'matched' && candidate && nameSimilarity(incoming.name, candidate.name) >= .88) {
      const index = companies.indexOf(candidate);
      companies[index] = { ...candidate, registryIds: [...new Set([...(candidate.registryIds ?? []), registryId])], crmSource: incoming.crmSource };
      mapped.set(record.id, candidate.companyId); importedCompanies++; continue;
    }
    if (resolution.status !== 'new') {
      const reviewId = `review:${registryId}`;
      if (!reviews.some(review => review.reviewId === reviewId)) reviews.push({ reviewId, incoming: { name, domain: incoming.domain }, targetCompanyId: resolution.companyId ?? [...resolution.candidates].sort((a, b) => b.similarity - a.similarity)[0].companyId, similarity: Math.max(...resolution.candidates.map(candidate => candidate.similarity)), signals: [], status: 'pending', isSampleData: false });
      continue; // Contacts remain unattached until identity is resolved; never silently merge.
    }
    companies.push(incoming); mapped.set(record.id, incoming.companyId); importedCompanies++;
  }
  for (const record of batch.contacts) {
    if (!/^\d+$/.test(record.id)) continue;
    const name = [clean(record.properties.firstname), clean(record.properties.lastname)].filter(Boolean).join(' ');
    if (!name) continue;
    const associations = record.associations?.companies?.results ?? [];
    for (const association of associations) {
      const companyId = mapped.get(association.id); if (!companyId) continue;
      const contactId = `hubspot:${portalId}:contact:${record.id}:${companyId}`;
      const incoming: Contact = { contactId, companyId, name, title: clean(record.properties.jobtitle) || 'Unknown role', email: clean(record.properties.email, 254), phone: clean(record.properties.phone) || undefined, emailVerified: false, phoneVerified: false, isSampleData: false };
      const index = contacts.findIndex(contact => contact.contactId === contactId);
      if (index >= 0) contacts[index] = { ...contacts[index], ...incoming }; else contacts.push(incoming);
      importedContacts++;
    }
  }
  return { ...state, companies, contacts, reviews, hubspot: { connected: true, enabled: state.hubspot?.enabled ?? true, portalId, lastSync: asOf, importedCompanies, importedContacts, hasMore: batch.hasMore } };
}
