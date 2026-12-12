import type { Company } from '../engine/types';
import type { Workspace } from '../data/workspace';
import { nameSimilarity, resolveEntity } from '../engine/resolveEntity';
import { companyLinkedInUrl, publicCompanyUrl } from '../engine/companyProfile';

const norm = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function employeeRange(value: string) {
  const match = value.trim().match(/^(\d+)\s*(?:[-–]\s*(\d+)|(\+))$/);
  if (!match) throw new Error('Company sizes must use ranges such as 51-200 or 1000+.');
  const min = Number(match[1]), max = match[2] ? Number(match[2]) : undefined;
  if (min < 1 || (max !== undefined && max < min)) throw new Error('Invalid company size range. Review the confirmed ICP.');
  return { gte: min, ...(max !== undefined ? { lte: max } : {}) };
}
export const industryMatches = (fact: string, target: string) => {
  const a = norm(fact), b = norm(target);
  return !!a && !!b && (a === b || ` ${a} `.includes(` ${b} `));
};
export function discoveryFilters(state: Workspace, selected = 'Primary ICP') {
  const values = (key: string) => [...new Set(state.knowledge.rules.filter(rule => rule.key === key && !rule.isSampleData).flatMap(rule => rule.values))];
  const industries = selected !== 'Primary ICP' ? [selected] : values('industries');
  if (!industries.length) throw new Error('Confirm real target industries in Knowledge Base before worldwide discovery.');
  return { industries: industries.slice(0, 12), sizes: values('sizes') };
}
export function matchesDiscovery(company: Company, filters: ReturnType<typeof discoveryFilters>) {
  const industry = company.industry ?? (company.vertical !== 'Unclassified' ? company.vertical : '');
  return filters.industries.some(target => industryMatches(industry, target)) && (!filters.sizes.length || filters.sizes.some(size => {
    if (!company.employeeCount) return false;
    const range = employeeRange(size);
    return company.employeeCount >= range.gte && (range.lte === undefined || company.employeeCount <= range.lte);
  }));
}
export function pdlQuery(filters: ReturnType<typeof discoveryFilters>, excludeDomains: string[] = []) {
  const must: unknown[] = [{ bool: { should: filters.industries.map(value => ({ match_phrase: { industry: norm(value) } })) } }];
  if (filters.sizes.length) must.push({ bool: { should: filters.sizes.map(size => ({ range: { employee_count: employeeRange(size) } })) } });
  return { bool: { must, ...(excludeDomains.length ? { must_not: [{ terms: { website: excludeDomains.slice(0, 100) } }] } : {}) } };
}
export function discoveryAllowance(requested: number, matchingStored: number, dailyCap: number, reserved: number) {
  return Math.max(0, Math.min(25, Math.min(100, requested) - matchingStored, dailyCap - reserved));
}
type Http = (url: string, init: { headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
export function safePdlDiagnostic(body: unknown, key: string) {
  if (!body || typeof body !== 'object') return '';
  const data = body as Record<string, unknown>;
  const error = data.error;
  const message = typeof error === 'string' ? error : error && typeof error === 'object' ? (error as Record<string, unknown>).message : data.message;
  if (typeof message !== 'string') return '';
  return message.split(key).join('[redacted]').split(encodeURIComponent(key)).join('[redacted]').replace(/Bearer\s+[^\s,;]+/gi, '[redacted]').replace(/(?:api[_ -]?key|authorization|token)\s*[:=]\s*[^\s,;]+/gi, '[redacted]').replace(/[\u0000-\u001f]/g, ' ').slice(0, 350);
}
export class PdlRequestError extends Error {
  constructor(public readonly status: number, diagnostic = '', public readonly retryHeader?:string|null) { super((status === 400 ? 'PDL rejected the search query (400).' : status === 401 ? 'PDL rejected the API key.' : status === 403 ? 'PDL Company Search is not available with this key or plan.' : status === 429 ? 'PDL quota or rate limit reached. Check your provider dashboard.' : `PDL search unavailable (${status}).`) + (diagnostic ? ` Provider reason: ${diagnostic}` : '')); }
}
export async function readPdl(key: string, query: unknown, limit: number, http: Http): Promise<Company[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 25) throw new Error('Discovery is limited to 1–25 companies per request.');
  // PDL expects an Elasticsearch search object, including its query envelope.
  const params = new URLSearchParams({ query: JSON.stringify({ query }), size: String(limit) });
  let response: Awaited<ReturnType<Http>>;
  try { response = await http(`https://api.peopledatalabs.com/v5/company/search?${params}`, { headers: { 'X-Api-Key': key, Accept: 'application/json' } }); }
  catch { throw new Error('PDL connection unavailable. Stored results are still available.'); }
  if (response.status === 404) return [];
  if (!response.ok) {
    let diagnostic = '';
    if (response.status === 400) try { diagnostic = safePdlDiagnostic(await response.json(), key); } catch { /* controlled status remains available */ }
    throw new PdlRequestError(response.status, diagnostic);
  }
  let body: { data?: unknown[] };
  try { body = await response.json() as typeof body; } catch { throw new Error('Unexpected PDL company response.'); }
  if (!body || !Array.isArray(body.data) || body.data.length > limit) throw new Error('Unexpected PDL company response.');
  return body.data.flatMap(raw => {
    if (!raw || typeof raw !== 'object') return [];
    const row = raw as Record<string, unknown>;
    const text = (value: unknown, max = 200) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
    const id = text(row.id), name = text(row.display_name) ?? text(row.name);
    if (!id || !name) return [];
    const website = publicCompanyUrl(row.website);
    const location = row.location && typeof row.location === 'object' ? row.location as Record<string, unknown> : {};
    const company: Company = { companyId: `pdl:${id}`, name, vertical: 'Unclassified', isSampleData: false, registryIds: [`pdl:${id}`], website, domain: website ? new URL(website).hostname.replace(/^www\./, '') : undefined, industry: text(row.industry), linkedinUrl: companyLinkedInUrl(row.linkedin_url), description: text(row.summary, 1500) ?? text(row.headline, 500), headquarters: text(location.name), country: text(location.country), enrichmentSource: { provider: 'People Data Labs', recordId: id, retrievedAt: '' } };
    if (typeof row.employee_count === 'number' && Number.isInteger(row.employee_count) && row.employee_count > 0) company.employeeCount = row.employee_count;
    if (typeof row.founded === 'number' && Number.isInteger(row.founded) && row.founded > 1000 && row.founded < 3000) company.foundedYear = row.founded;
    return [company];
  });
}
export function importDiscoveredCompanies(state: Workspace, companies: Company[], filters: ReturnType<typeof discoveryFilters>, asOf: string): Workspace {
  let next = state;
  for (const row of companies) {
    if (next.reviews.some(review => review.reviewId === `review:${row.companyId}` && review.status === 'rejected')) continue;
    if (!matchesDiscovery(row, filters)) continue;
    const incoming = { ...row, enrichmentSource: { ...row.enrichmentSource!, retrievedAt: asOf } };
    const existing = next.companies.filter(company => !company.isSampleData);
    const resolution = resolveEntity(incoming, existing);
    if (resolution.status === 'matched' && nameSimilarity(incoming.name, existing.find(company => company.companyId === resolution.companyId)!.name) >= .88) {
      next = { ...next, companies: next.companies.map(company => company.companyId === resolution.companyId ? mergeEnrichment(company, incoming) : company) };
    } else if (resolution.status !== 'new') {
      const candidate = [...resolution.candidates].sort((a, b) => b.similarity - a.similarity)[0];
      const reviewId = `review:${row.companyId}`;
      if (!next.reviews.some(review => review.reviewId === reviewId)) next = { ...next, reviews: [...next.reviews, { reviewId, incoming: { name: row.name, domain: row.domain }, targetCompanyId: candidate.companyId, similarity: candidate.similarity, signals: [], status: 'pending', isSampleData: false, enrichment: incoming }] };
    } else next = { ...next, companies: [...next.companies, incoming] };
  }
  return next;
}
export function mergeEnrichment(company: Company, incoming: Company): Company {
  const supplied = Object.fromEntries(Object.entries(incoming).filter(([, value]) => value !== undefined));
  return { ...company, ...supplied, companyId: company.companyId, vertical: company.vertical, isSampleData: company.isSampleData, registryIds: [...new Set([...(company.registryIds ?? []), ...(incoming.registryIds ?? [])])] };
}
