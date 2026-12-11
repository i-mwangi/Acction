export const dimensions = ['firmographic', 'timing', 'proof', 'role', 'technographic', 'pain', 'relationship'] as const;
export type Dimension = typeof dimensions[number];
export type Breakdown = Record<Dimension, number>;
export type Category = 'money_moving' | 'building' | 'equipment_and_supply' | 'contracts' | 'operations';
export type Source = 'government' | 'customs' | 'loan_filing' | 'contract_award' | 'rfp' | 'trade_press';
export const verticals = ['Manufacturing', 'Fintech', 'Legal/Notary', 'Insurance', 'Healthcare', 'Tech Infrastructure'] as const;
export type Vertical = typeof verticals[number];
export interface Identity {
  name: string;
  domain?: string;
  registryIds?: string[];
  streetAddress?: string;
  executiveNames?: string[];
}
export interface Company extends Identity {
  companyId: string;
  vertical: Vertical | 'Unclassified';
  isSampleData: boolean;
  industry?: string;
  website?: string;
  linkedinUrl?: string;
  description?: string;
  headquarters?: string;
  country?: string;
  foundedYear?: number;
  enrichmentSource?: { provider: string; recordId: string; retrievedAt: string };
  employeeCount?: number;
  technologies?: string[];
  pains?: string[];
  relatedDocumentAris?: string[];
  crmSource?: { provider: 'HubSpot'; portalId: string; recordId: string; importedAt: string };
}
export interface Signal {
  signalId: string;
  companyId: string;
  category: Category;
  date: string;
  title: string;
  sourceType: Source;
  sourceUrl: string;
  equipmentArrived?: boolean;
  isSampleData: boolean;
}
export interface Contact {
  contactId: string;
  companyId: string;
  name: string;
  title: string;
  email: string;
  emailVerified: boolean;
  isSampleData: boolean;
  phone?: string;
  phoneVerified?: boolean;
  linkedin?: string;
  enrichmentSource?: { provider: string; recordId: string; retrievedAt: string };
  enrichmentStatus?: 'Not connected' | 'Reviewed';
  warmPaths?: { connectorName: string; relationship: string; strength: 'Direct' | 'Shared project'; isSampleData: boolean; source?: 'Teamwork Graph'; accountId?: string; evidenceAri?: string }[];
}
