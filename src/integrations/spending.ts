export interface SpendingRecord { awardId: string; recipientName: string; date: string; title: string; sourceUrl: string }
interface AwardRow { 'Award ID'?: string; 'Recipient Name'?: string; 'Start Date'?: string; 'Award Amount'?: number; Description?: string; generated_internal_id?: string; 'Awarding Agency'?: string }

export function spendingWindow(asOf: string) {
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(end)) throw new Error('Invalid spending window');
  return { start_date: new Date(end - 180 * 86_400_000).toISOString().slice(0, 10), end_date: asOf };
}

export function mapSpendingRows(rows: AwardRow[], asOf: string): SpendingRecord[] {
  const today = Date.parse(`${asOf}T00:00:00Z`);
  const earliest = today - 180 * 86_400_000;
  const records: SpendingRecord[] = [];
  for (const row of rows) {
    const awardId = row['Award ID']?.trim();
    const recipientName = row['Recipient Name']?.trim();
    const date = row['Start Date']?.trim() ?? '';
    const generated = row.generated_internal_id?.trim();
    const started = Date.parse(`${date}T00:00:00Z`);
    if (!awardId || !recipientName || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(started) || new Date(started).toISOString().slice(0, 10) !== date || !generated || started < earliest || started > today) continue;
    const amount = Number.isFinite(row['Award Amount']) ? `$${Math.round(row['Award Amount'] as number).toLocaleString('en-US')} ` : '';
    const description = (row.Description ?? `Contract ${awardId}`).replace(/\s+/g, ' ').trim();
    const agency = row['Awarding Agency']?.trim();
    records.push({
      awardId,
      recipientName: recipientName.slice(0, 200),
      date,
      title: `${amount}contract${agency ? ` from ${agency}` : ''}: ${description}`.slice(0, 500),
      sourceUrl: `https://www.usaspending.gov/award/${encodeURIComponent(generated)}`,
    });
  }
  return records;
}

export async function searchSpending(keyword: string, asOf: string, fetchImpl: (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>, baseUrl: string): Promise<SpendingRecord[]> {
  const response = await fetchImpl(`${baseUrl}/api/v2/search/spending_by_award/`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filters: { time_period: [spendingWindow(asOf)], award_type_codes: ['A', 'B', 'C', 'D'], keywords: [keyword.slice(0, 80)] },
      fields: ['Award ID', 'Recipient Name', 'Start Date', 'Award Amount', 'Description', 'generated_internal_id', 'Awarding Agency'],
      limit: 100,
      page: 1,
    }),
  });
  if (!response.ok) throw new Error(`Spending search failed (${response.status})`);
  const body = await response.json() as { results?: AwardRow[] };
  if (!body || !Array.isArray(body.results)) throw new Error('Unexpected spending response');
  return mapSpendingRows(body.results, asOf).slice(0, 8);
}
