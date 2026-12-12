import { matchesRole } from './buyerRoles';
import type { Company, Contact } from '../engine/types';
import { personQuery } from './people';

export function buyerBatches(ids: string[], accounts: (Company & {contacts:Contact[]})[], roles:string[], refresh=false) {
  const targets = [...new Set(ids)].filter(id => {
    const company = accounts.find(a => a.companyId === id);
    if (!company) return false;
    try { personQuery(company, roles); } catch { return false; }
    return refresh || !company.contacts.some(c => !c.isSampleData && matchesRole(c.title, roles) &&
      (c.enrichmentSource?.provider === 'People Data Labs' || (c.name && c.linkedin && c.email && c.phone)));
  });
  const batches:string[][] = [];
  for(let i=0;i<targets.length;i+=3) batches.push(targets.slice(i,i+3));
  return batches;
}

export function retryDelay(status:number, header:string|null, now=Date.now()) {
  if (![408,429,500,502,503,504].includes(status)) return;
  const minimum=status===429 ? 61000 : 3000;
  const delay=header ? (/^\d+$/.test(header) ? Number(header)*1000 : Date.parse(header)-now) : 0;
  if (!Number.isFinite(delay) || delay>120000) return;
  return Math.max(minimum,delay);
}

// Only retry the interrupted suffix. Completed no-match searches also consume budget.
export async function runBuyerBatch<T extends {attempted:number;retryAfterMs?:number;stopped:boolean}>(
  ids:string[], invoke:(ids:string[])=>Promise<T>, report:(result:T)=>void, wait:(ms:number)=>Promise<void>
) {
  const first=await invoke(ids);
  report(first);
  if (!first.stopped || !first.retryAfterMs || first.attempted<1) return first;
  await wait(first.retryAfterMs);
  const last=await invoke(ids.slice(first.attempted-1));
  report(last);
  return last;
}
