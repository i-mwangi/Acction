import type { Company, Contact } from '../engine/types';
import { personQuery } from './people';

export function buyerBatches(ids: string[], accounts: (Company & {contacts:Contact[]})[], roles:string[]) {
  const targets = [...new Set(ids)].filter(id => {
    const company = accounts.find(a => a.companyId === id);
    if (!company) return false;
    try { personQuery(company, roles); } catch { return false; }
    return !company.contacts.some(c => !c.isSampleData && roles.some(role =>
      (' '+c.title.toLowerCase()+' ').includes(' '+role+' ')) &&
      (c.enrichmentSource?.provider === 'People Data Labs' || (c.name && c.linkedin && c.email && c.phone)));
  });
  const batches:string[][] = [];
  for(let i=0;i<targets.length;i+=3) batches.push(targets.slice(i,i+3));
  return batches;
}
