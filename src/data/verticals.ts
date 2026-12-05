import type { Workspace } from './workspace.ts';
import type { Company, Signal, Vertical } from '../engine/types.ts';

const pack: { id: string; name: string; vertical: Vertical; role: string; events: [Signal['category'], string, Signal['sourceType']][] }[] = [
  { id: 'comp_copperlane', name: 'Copperlane Payments', vertical: 'Fintech', role: 'Head of Payments', events: [['operations', 'State money-transmitter registration approved', 'government'], ['contracts', 'Banking-as-a-service agreement awarded', 'contract_award']] },
  { id: 'comp_vance', name: 'Vance & Sterling LLP', vertical: 'Legal/Notary', role: 'Director of Legal Operations', events: [['contracts', 'Law firm combination announced', 'trade_press'], ['building', 'Regional office opening recorded', 'government'], ['operations', 'Remote online closing registration approved', 'government']] },
  { id: 'comp_meridian', name: 'Meridian Risk Partners', vertical: 'Insurance', role: 'Chief Risk Officer', events: [['contracts', 'Employer broker RFP issued', 'rfp'], ['operations', 'Fleet safety coverage expansion registered', 'government']] },
  { id: 'comp_aster', name: 'Aster Clinical Network', vertical: 'Healthcare', role: 'VP of Clinical Operations', events: [['building', 'Clinical facility renovation approved', 'government'], ['equipment_and_supply', 'Diagnostic equipment shipment arrived', 'customs']] },
  { id: 'comp_northgrid', name: 'Northgrid Infrastructure', vertical: 'Tech Infrastructure', role: 'VP of Infrastructure', events: [['contracts', 'Government compute contract awarded', 'contract_award'], ['building', 'Data-center expansion permit approved', 'government']] },
];
export function addVerticalSamples(state: Workspace, asOf: string): Workspace {
  const next = structuredClone(state);
  for (const entry of pack) {
    if (next.companies.some(company => company.companyId === entry.id)) continue;
    const domain = `${entry.id.replace('comp_', '')}.example`;
    const company: Company = { companyId: entry.id, name: entry.name, domain, vertical: entry.vertical, industry: entry.vertical, employeeCount: 160, technologies: ['workflow automation'], pains: ['compliance audit'], isSampleData: true };
    next.companies.push(company);
    next.contacts.push({ contactId: `${entry.id}-contact`, companyId: entry.id, name: `${entry.name.split(' ')[0]} Demo Contact`, title: entry.role, email: `buyer@${domain}`, phone: '+1-202-555-0142', emailVerified: false, phoneVerified: false, isSampleData: true });
    next.signals.push(...entry.events.map(([category, title, sourceType], i): Signal => ({ signalId: `${entry.id}-signal-${i}`, companyId: entry.id, category, title, date: new Date(Date.parse(`${asOf}T00:00:00Z`) - (25 - i * 8) * 86400000).toISOString().slice(0, 10), sourceType, sourceUrl: `https://records.example/${entry.id}/${i}`, equipmentArrived: sourceType === 'customs', isSampleData: true })));
  }
  return next;
}
