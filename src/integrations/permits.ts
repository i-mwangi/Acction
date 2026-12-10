import { spendingWindow } from './spending';

// This feed identifies the contractor, not the owner/occupier. Never infer the buyer.
export interface BuildingPermit { permitId: string; contractorName: string; date: string; title: string; sourceUrl: string }
interface PermitRow { permit_number?: string; contractor_company_name?: string; issue_date?: string; description?: string; link?: { url?: string } }

export function mapPermitRows(rows: PermitRow[], asOf: string): BuildingPermit[] {
  const today = Date.parse(`${asOf}T00:00:00Z`);
  const earliest = today - 180 * 86_400_000;
  const permits: BuildingPermit[] = [];
  for (const row of rows) {
    const permitId = row.permit_number?.trim().replace(/\s+/g, '-');
    const companyName = row.contractor_company_name?.trim();
    const date = row.issue_date?.slice(0, 10) ?? '';
    const sourceUrl = row.link?.url?.trim() ?? '';
    const started = Date.parse(`${date}T00:00:00Z`);
    let host = '';
    try { host = new URL(sourceUrl).hostname; } catch { host = ''; }
    if (!permitId || !/^[A-Za-z0-9-]{3,40}$/.test(permitId) || !companyName || host !== 'abc.austintexas.gov' || !sourceUrl.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(started) || new Date(started).toISOString().slice(0, 10) !== date || started < earliest || started > today) continue;
    const description = (row.description ?? `Building permit ${permitId}`).replace(/\s+/g, ' ').trim();
    permits.push({ permitId, contractorName: companyName.slice(0, 200), date, title: `Building permit: ${description}`.slice(0, 500), sourceUrl });
  }
  return permits;
}

export async function searchPermits(keywords: string[], asOf: string, fetchImpl: (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>, baseUrl: string): Promise<BuildingPermit[]> {
  const terms = keywords.slice(0, 4).map(keyword => keyword.toUpperCase().replace(/'/g, "''"));
  if (!terms.length) return [];
  const window = spendingWindow(asOf);
  const where = `issue_date >= '${window.start_date}T00:00:00.000' AND issue_date <= '${window.end_date}T23:59:59.000' AND contractor_company_name IS NOT NULL AND (${terms.map(term => `upper(description) like '%${term}%'`).join(' OR ')})`;
  const response = await fetchImpl(`${baseUrl}/resource/3syk-w9eu.json?$select=permit_number,contractor_company_name,issue_date,description,link&$where=${encodeURIComponent(where)}&$order=issue_date DESC&$limit=8`, { method: 'GET', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Permit search failed (${response.status})`);
  const rows = await response.json() as PermitRow[];
  if (!Array.isArray(rows)) throw new Error('Unexpected permit response');
  return mapPermitRows(rows, asOf).slice(0, 8);
}
