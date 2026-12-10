import { spendingWindow } from './spending';

export interface LoanFiling { filingId: string; debtorName: string; date: string; title: string; sourceUrl: string }
interface LoanRow { id_lien_flng_nbr?: string; debtor_nm_bus?: string; dt_accept?: string; sec_party_nm_bus?: string; cd_flng_type?: string }

const dataset = 'https://data.ct.gov/Business/Uniform-Commercial-Code-UCC-Lien-Filings/xfev-8smz';

export function mapLoanRows(rows: LoanRow[], asOf: string): LoanFiling[] {
  const today = Date.parse(`${asOf}T00:00:00Z`);
  const earliest = today - 180 * 86_400_000;
  const filings: LoanFiling[] = [];
  for (const row of rows) {
    const filingId = row.id_lien_flng_nbr?.trim();
    const debtorName = row.debtor_nm_bus?.trim();
    const date = row.dt_accept?.slice(0, 10) ?? '';
    const started = Date.parse(`${date}T00:00:00Z`);
    if (!filingId || !/^\d{6,12}$/.test(filingId) || !debtorName || row.cd_flng_type !== 'ORIG FIN STMT' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(started) || new Date(started).toISOString().slice(0, 10) !== date || started < earliest || started > today) continue;
    const lender = row.sec_party_nm_bus?.trim();
    filings.push({
      filingId,
      debtorName: debtorName.slice(0, 200),
      date,
      title: `UCC financing statement${lender ? ` with ${lender}` : ''}`.slice(0, 500),
      sourceUrl: `${dataset}?id_lien_flng_nbr=${encodeURIComponent(filingId)}`,
    });
  }
  return filings;
}

export async function searchLoanFilings(keywords: string[], asOf: string, fetchImpl: (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>, baseUrl: string): Promise<LoanFiling[]> {
  const terms = keywords.slice(0, 4).map(keyword => keyword.toUpperCase().replace(/'/g, "''"));
  if (!terms.length) return [];
  const window = spendingWindow(asOf);
  const where = `dt_accept >= '${window.start_date}T00:00:00.000' AND dt_accept <= '${window.end_date}T23:59:59.000' AND debtor_nm_bus IS NOT NULL AND cd_flng_type = 'ORIG FIN STMT' AND (${terms.map(term => `upper(debtor_nm_bus) like '%${term}%'`).join(' OR ')})`;
  const response = await fetchImpl(`${baseUrl}/resource/xfev-8smz.json?$select=id_lien_flng_nbr,debtor_nm_bus,dt_accept,sec_party_nm_bus,cd_flng_type&$where=${encodeURIComponent(where)}&$order=dt_accept DESC&$limit=8`, { method: 'GET', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Loan filing search failed (${response.status})`);
  const rows = await response.json() as LoanRow[];
  if (!Array.isArray(rows)) throw new Error('Unexpected loan filing response');
  return mapLoanRows(rows, asOf).slice(0, 8);
}
