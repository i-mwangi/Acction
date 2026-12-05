import { addLead } from './workflows.ts';
import type { Workspace } from '../data/workspace.ts';
import type { WorkspaceView } from './service.ts';
const headers = ['company', 'domain', 'vertical', 'person', 'title', 'email', 'phone'];
export function parseCsv(text: string): string[][] {
  if (text.length > 500_000) throw new Error('CSV exceeds 500 KB');
  const rows: string[][] = []; let row: string[] = [], field = '', quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { field += '"'; i++; }
      else if (quoted || field.length === 0) quoted = !quoted;
      else throw new Error('Invalid CSV quoting');
    } else if (char === ',' && !quoted) { row.push(field); field = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) { if (char === '\r' && input[i + 1] === '\n') i++; row.push(field); if (row.some(value => value.trim())) rows.push(row); row = []; field = ''; }
    else field += char;
  }
  if (quoted) throw new Error('Unclosed CSV quote');
  row.push(field); if (row.some(value => value.trim())) rows.push(row);
  return rows;
}
export function importCsv(state: Workspace, text: string): Workspace {
  const [head, ...rows] = parseCsv(text);
  if (!head || rows.length < 1 || rows.length > 200) throw new Error('Import 1–200 leads with a header row');
  const normalized = head.map(value => value.trim().toLowerCase());
  if (new Set(normalized).size !== normalized.length || headers.slice(0, 6).some(header => !normalized.includes(header))) throw new Error(`Required CSV headers: ${headers.slice(0, 6).join(', ')}`);
  return rows.reduce((next, row, i) => {
    if (row.length !== head.length) throw new Error(`CSV row ${i + 2} has the wrong number of columns`);
    try { return addLead(next, Object.fromEntries(normalized.map((header, index) => [header, row[index]]))); }
    catch (error) { throw new Error(`CSV row ${i + 2}: ${error instanceof Error ? error.message : error}`); }
  }, state);
}
export function exportCsv(accounts: WorkspaceView['accounts']): string {
  const escape = (raw: string) => `"${(/^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw).replaceAll('"', '""')}"`;
  const rows = accounts.flatMap(account => (account.contacts.length ? account.contacts : [null]).map(contact => [account.name, account.domain ?? '', account.vertical, contact?.name ?? '', contact?.title ?? '', contact?.email ?? '', contact?.phone ?? '', account.tier, String(account.icpScore), account.reasonToBuy, String(account.isSampleData)]));
  return [headers.concat(['tier', 'fit_score', 'reason_to_buy', 'is_sample_data']), ...rows].map(row => row.map(escape).join(',')).join('\r\n');
}
