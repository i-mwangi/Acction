import type { Breakdown, Company, Contact, Signal } from '../engine/types.ts';

export const company: Company = { companyId: 'comp_sorrelwick', name: 'Sorrelwick Cold Storage LLC', domain: 'sorrelwick.example', vertical: 'Manufacturing', isSampleData: true };
export const breakdown: Breakdown = { firmographic: 95, timing: 98, proof: 95, role: 90, technographic: 85, pain: 90, relationship: 92 };
export const signals: Signal[] = [
  { signalId: 'loan', companyId: company.companyId, date: '2026-07-11', title: '$4.2M equipment loan funded', category: 'money_moving', sourceType: 'loan_filing', sourceUrl: 'https://records.example/loan/1', isSampleData: true },
  { signalId: 'permit', companyId: company.companyId, date: '2026-07-27', title: 'Facility construction permit approved', category: 'building', sourceType: 'government', sourceUrl: 'https://records.example/permit/1', isSampleData: true },
  { signalId: 'arrival', companyId: company.companyId, date: '2026-09-15', title: 'Refrigeration units arrived', category: 'equipment_and_supply', equipmentArrived: true, sourceType: 'customs', sourceUrl: 'https://records.example/customs/1', isSampleData: true },
  { signalId: 'supplier', companyId: company.companyId, date: '2026-11-07', title: 'New packaging supplier contracted', category: 'contracts', sourceType: 'contract_award', sourceUrl: 'https://records.example/contract/1', isSampleData: true },
];
export const contacts: Contact[] = [{ contactId: 'cont_dana', companyId: company.companyId, name: 'Dana Whitfield', title: 'Chief Operating Officer', email: 'd.whitfield@sorrelwick.example', emailVerified: false, isSampleData: true }];
