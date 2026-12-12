import { company, signals, contacts } from './manufacturing';
import type { Company, Contact, Signal } from '../engine/types';
import { indexKnowledge } from '../engine/knowledge';
import type { KnowledgePage } from '../engine/knowledge';
import { resolveEntity } from '../engine/resolveEntity';
import type { Breakdown, Category } from '../engine/types';

export const samplePages: KnowledgePage[] = [
  { id: 'sample-icp', title: 'ICP Definition', version: 1, text: 'Target industries: Manufacturing; Cold Storage & Warehousing; Food Production\nCompany sizes: 51-200; 201-1000\nBuyer roles: Chief Operating Officer; Plant Manager', isSampleData: true },
  { id: 'sample-sales', title: 'Sales Playbook', version: 1, text: 'Pain keywords: unplanned downtime; line commissioning', isSampleData: true },
  { id: 'sample-product', title: 'Product Overview', version: 1, text: 'Target technologies: refrigeration; production lines', isSampleData: true },
  { id: 'sample-competitive', title: 'Competitive Landscape', version: 1, text: 'Our focus is evidence-backed commissioning and operational readiness. Behavioral intent alone is not proof of a buying window.', isSampleData: true },
];
export interface Review {
  reviewId: string; incoming: { name: string; domain?: string }; targetCompanyId: string;
  similarity: number; signals: Signal[]; status: 'pending' | 'approved' | 'rejected'; isSampleData: boolean;
  enrichment?: Company;
}
export interface Workspace {
  prospeo?: { id:string; mobile:boolean };
  prospeoUsage?: {day:string;ids:string[]};
  discovery?: { connected: boolean; enabled?: boolean; dailyCap: number; lastSearch?: string };
  publicRecordChecks?: { date: string; scope: string; errors: string[] };
  permitCandidates?: import('../integrations/permits').BuildingPermit[];
  reviewedPermitIds?: string[];
  hubspot?: { connected: boolean; enabled?: boolean; portalId: string; lastSync?: string; importedCompanies?: number; importedContacts?: number; hasMore?: boolean };
  companies: Company[]; signals: Signal[]; contacts: Contact[]; reviews: Review[];
  knowledge: ReturnType<typeof indexKnowledge>; issueBindings: Record<string, string>;
  spendingCheckedOn?: string;
  recordsCheckedOn?: string;
  verticalsCheckedOn?: string;
  lists?: { id: string; name: string; companyIds: string[] }[];
  sequences?: { id: string; name: string; companyIds: string[]; mode: 'draft' | 'auto'; dailyCap: number; stopOnReply: boolean; stopOnBounce: boolean; stopOnUnsubscribe: boolean; paused: boolean; haltedCompanyIds: string[] }[];
  outcomes?: { id: string; companyId: string; result: 'won' | 'lost'; date: string; categories: Category[]; signalIds: string[]; lossReason: string; isSampleData: boolean; dimensionSnapshot?: Breakdown }[];
  learnedWeights?: Breakdown;
  sampleLearnedWeights?: Breakdown;
  recents?: { prompt: string; answer: string; date: string; intent?: 'discover' | 'summary' | 'setup'; icp?: string; companyIds?: string[] }[];
  enrichmentRequests?: { id: string; companyIds: string[]; status: 'awaiting_provider'; date: string }[];
}
export function emptyWorkspace(): Workspace {
  return { companies: [], signals: [], contacts: [], reviews: [], knowledge: indexKnowledge([], ''), issueBindings: {} };
}
export function sampleWorkspace(asOf: string): Workspace {
  const gorvelby: Company = { companyId: 'comp_gorvelby', name: 'Gorvelby Frozen Foods LLC', domain: 'gorvelby.example', vertical: 'Manufacturing', industry: 'Food Production', employeeCount: 150, technologies: ['refrigeration', 'production lines'], pains: ['unplanned downtime', 'line commissioning'], isSampleData: true };
  const farrowdene: Company = { ...gorvelby, companyId: 'comp_farrowdene', name: 'Farrowdene Foods Inc', domain: 'farrowdene.example' };
  const caddlestow: Company = { ...gorvelby, companyId: 'comp_caddlestow', name: 'Caddlestow Dairy LLC', domain: 'caddlestow.example', technologies: ['refrigeration'], pains: ['unplanned downtime'] };
  const companies = [{ ...company, industry: 'Cold Storage & Warehousing', employeeCount: 180, technologies: ['refrigeration', 'production lines'], pains: ['unplanned downtime', 'line commissioning'] }, farrowdene, caddlestow, gorvelby];
  const make = (id: string, date: string, category: Signal['category'], title: string, sourceType: Signal['sourceType'], equipmentArrived = false): Signal => ({ signalId: `${id}-${category}`, companyId: id, date, category, title, sourceType, sourceUrl: `https://records.example/${id}/${category}`, equipmentArrived, isSampleData: true });
  const dayOffset = (offset: number) => new Date(Date.parse(`${asOf}T00:00:00Z`) - offset * 86_400_000).toISOString().slice(0, 10);
  const reviewSignals = [make('incoming_sorrelwick', dayOffset(3), 'operations', 'Additional facility commissioning milestone', 'trade_press')];
  const resolution = resolveEntity({ name: 'Sorrelwick Cold Storage Inc' }, companies);
  return {
    companies,
    signals: [...signals,
      make(gorvelby.companyId, dayOffset(20), 'money_moving', '$1.4M equipment loan funded', 'loan_filing'),
      make(farrowdene.companyId, dayOffset(35), 'building', 'Food production facility expansion approved', 'government'),
      make(farrowdene.companyId, dayOffset(5), 'equipment_and_supply', 'Imported filling line arrived', 'customs', true),
      make(caddlestow.companyId, dayOffset(45), 'building', 'Plant permit closed out', 'government'),
      make(caddlestow.companyId, dayOffset(10), 'money_moving', 'Equipment financing recorded', 'loan_filing')],
    contacts: [...contacts.map(contact => ({ ...contact, phone: '+1-253-555-0194', phoneVerified: false, warmPaths: [{ connectorName: 'Sam Ortiz', relationship: 'Prior Tacoma logistics project (fictional demo relationship)', strength: 'Direct' as const, isSampleData: true }] })),
      ...[gorvelby, farrowdene, caddlestow].flatMap((account, i): Contact[] => [{ contactId: `${account.companyId}-coo`, companyId: account.companyId, name: ['Morgan Reed', 'Alex Chen', 'Taylor Brooks'][i], title: 'Chief Operating Officer', email: `operations@${account.domain}`, emailVerified: false, isSampleData: true }, { contactId: `${account.companyId}-plant`, companyId: account.companyId, name: ['Casey Lane', 'Jordan Ellis', 'Riley Hall'][i], title: 'Plant Manager', email: `plant@${account.domain}`, emailVerified: false, isSampleData: true }])],
    reviews: [{ reviewId: 'review_sorrelwick', incoming: { name: 'Sorrelwick Cold Storage Inc' }, targetCompanyId: company.companyId, similarity: resolution.candidates[0].similarity, signals: reviewSignals, status: 'pending', isSampleData: true }],
    knowledge: indexKnowledge(samplePages, asOf), issueBindings: {},
  };
}
