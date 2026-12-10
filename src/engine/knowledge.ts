import type { Breakdown, Company, Contact, Signal } from './types';
import { sequenceSignals } from './sequenceReasoner';

export interface KnowledgePage { id: string; title: string; text: string; version: number; isSampleData: boolean }
export interface Rule { key: 'industries' | 'sizes' | 'technologies' | 'roles' | 'pains'; values: string[]; pageId: string; pageTitle: string; isSampleData: boolean }
export interface KnowledgeIndex { pages: Omit<KnowledgePage, 'text'>[]; rules: Rule[]; bytes: number; indexedAt: string; warnings: string[] }
const labels: Record<string, Rule['key']> = { 'target industries': 'industries', 'company sizes': 'sizes', 'target technologies': 'technologies', 'buyer roles': 'roles', 'pain keywords': 'pains' };
const fieldKeys = ['industries', 'sizes', 'technologies', 'roles', 'pains'] as const;
export type IcpKey = typeof fieldKeys[number];
export interface IcpFields { industries: string[]; sizes: string[]; technologies: string[]; roles: string[]; pains: string[] }
const norm = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sizePattern = /^\d+\s*[-–]\s*\d+$|^\d+\+$/;
const emptyFields = (): IcpFields => ({ industries: [], sizes: [], technologies: [], roles: [], pains: [] });
function addUnique(list: string[], values: string[]) {
  for (const value of values) {
    const cleaned = value.replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length > 80 || list.some(existing => norm(existing) === norm(cleaned))) continue;
    list.push(cleaned);
  }
}
function splitValues(raw: string) {
  return raw.split(/;|(?:\s+and\s+)|,/).map(value => value.trim()).filter(value => value.length > 0 && value.length <= 80).slice(0, 12);
}
export function sizeBand(count: number) {
  if (!Number.isInteger(count) || count < 1) throw new Error('Employee count must be a positive integer');
  for (const [min, max] of [[1, 10], [11, 50], [51, 200], [201, 1000], [1001, 5000], [5001, 10000]] as const) if (count >= min && count <= max) return `${min}-${max}`;
  return '10000+';
}
export function proposeIcp(text: string): IcpFields {
  if (text.length > 20_000) throw new Error('Playbook notes must be 20,000 characters or fewer');
  const fields = emptyFields(), prose: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.trim().match(/^(?:[-*]\s*)?([^:]+):\s*(.+)$/);
    const key = match && labels[match[1].trim().toLowerCase()];
    if (match && key) {
      const values = splitValues(match[2]);
      if (key === 'sizes' && values.some(value => !sizePattern.test(value.replace(/\s+/g, '')))) throw new Error('Company sizes must use ranges such as 11-50; 51-200; 1000+');
      addUnique(fields[key], key === 'sizes' ? values.map(value => value.replace(/\s+/g, '')) : values);
    } else if (line.trim()) prose.push(line.trim());
  }
  const body = prose.join('\n');
  const sell = body.match(/\bsell(?:s|ing)?\s+(.+?)\s+to\s+([^.!\n]+)/i);
  if (sell) {
    const product = sell[1].replace(/\b(software|platform|product|solution)s?\b/ig, ' ').replace(/\s+/g, ' ').trim();
    if (product) addUnique(fields.technologies, [product]);
    addUnique(fields.industries, splitValues(sell[2].replace(/\s+with\s+.*/i, '')));
  }
  const employees = body.match(/(\d{1,6})\s*(?:-|–|to)\s*(\d{1,6})\s+employees\b/i);
  if (employees) addUnique(fields.sizes, [`${employees[1]}-${employees[2]}`]);
  const openEnded = body.match(/(\d{1,6})\s*\+\s+employees\b/i);
  if (openEnded) addUnique(fields.sizes, [`${openEnded[1]}+`]);
  const role = body.match(/\b(?:buyers?|roles?)\s+(?:is|are)\s+([^.!\n]+)/i);
  if (role) addUnique(fields.roles, splitValues(role[1].replace(/^(?:a|an|the)\s+/i, '')).map(value => value.replace(/\p{L}+/gu, word => word[0].toUpperCase() + word.slice(1).toLowerCase())));
  const pain = body.match(/\b(?:pains?|problems?)\s+(?:is|are)\s+([^.!\n]+)/i);
  if (pain) addUnique(fields.pains, splitValues(pain[1]));
  for (const vertical of ['Manufacturing', 'Fintech', 'Legal/Notary', 'Insurance', 'Healthcare', 'Tech Infrastructure']) if (body.toLowerCase().includes(vertical.toLowerCase())) addUnique(fields.industries, [vertical]);
  if (/\bmanufactur/i.test(body)) addUnique(fields.industries, ['Manufacturing']);
  if (/\bfood\b/i.test(body)) addUnique(fields.industries, ['Food Production']);
  return fields;
}
export function proposeFromCustomer(company: { industry?: string; vertical: string; employeeCount?: number; technologies?: string[]; pains?: string[] }, titles: string[]): IcpFields {
  const fields = emptyFields();
  addUnique(fields.industries, [company.industry, company.vertical === 'Unclassified' ? undefined : company.vertical].filter((value): value is string => !!value));
  if (company.employeeCount) addUnique(fields.sizes, [sizeBand(company.employeeCount)]);
  addUnique(fields.technologies, company.technologies ?? []);
  addUnique(fields.roles, titles);
  addUnique(fields.pains, company.pains ?? []);
  return fields;
}
export function confirmedIcpPage(fields: IcpFields): KnowledgePage {
  const lines = ([['Target industries', fields.industries], ['Company sizes', fields.sizes], ['Target technologies', fields.technologies], ['Buyer roles', fields.roles], ['Pain keywords', fields.pains]] as [string, string[]][])
    .filter(([, values]) => values.length > 0).map(([label, values]) => `${label}: ${values.join('; ')}`);
  return { id: 'confirmed-icp', title: 'Confirmed ICP', version: 1, text: lines.join('\n'), isSampleData: false };
}
export function fieldsFromInput(input: Record<string, unknown>): IcpFields {
  const fields = emptyFields();
  for (const key of fieldKeys) {
    const value = input[key];
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || value.length > 500) throw new Error(`Invalid ${key}`);
    const values = splitValues(value);
    if (key === 'sizes' && values.some(item => !sizePattern.test(item.replace(/\s+/g, '')))) throw new Error('Company sizes must use ranges such as 11-50; 51-200; 1000+');
    addUnique(fields[key], key === 'sizes' ? values.map(item => item.replace(/\s+/g, '')) : values);
  }
  return fields;
}
export function storageToText(html: string): string {
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|div|li|h[1-6]|tr)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
}
export function indexKnowledge(pages: KnowledgePage[], indexedAt: string): KnowledgeIndex {
  if (pages.length > 20 || new Set(pages.map(page => page.id)).size !== pages.length) throw new Error('Choose up to 20 unique pages');
  const rules: Rule[] = [], warnings: string[] = [];
  let bytes = 0;
  for (const page of pages) {
    bytes += new TextEncoder().encode(page.text).length;
    const proposed = proposeIcp(page.text);
    for (const key of fieldKeys) if (proposed[key].length) rules.push({ key, values: proposed[key], pageId: page.id, pageTitle: page.title, isSampleData: page.isSampleData });
  }
  // Store extracted rules, not page bodies. Keep the synchronous indexing batch comfortably below resolver limits.
  if (bytes > 1_000_000) throw new Error('Indexing batch exceeds 1 MB; choose smaller pages');
  for (const key of Object.values(labels)) if (!rules.some(rule => rule.key === key)) warnings.push(`No ${key} rule found; that input contributes zero.`);
  return { pages: pages.map(({ text: _text, ...page }) => page), rules, bytes, indexedAt, warnings };
}
export function deriveBreakdown(company: Company, contacts: Contact[], signals: Signal[], index: KnowledgeIndex, asOf: string) {
  const sequence = sequenceSignals(company.companyId, signals, asOf);
  const used: { dimension: string; pageId: string; pageTitle: string; matched: string[]; rule: string[] }[] = [];
  const scoreRules = (key: Rule['key'], facts: string[], dimension: string) => {
    const rules = index.rules.filter(rule => rule.key === key);
    const targets = [...new Set(rules.flatMap(rule => rule.values).map(norm))];
    const matches = targets.filter(target => facts.some(fact => norm(fact) === target));
    for (const rule of rules) used.push({ dimension, pageId: rule.pageId, pageTitle: rule.pageTitle, rule: rule.values, matched: rule.values.filter(value => matches.includes(norm(value))) });
    return targets.length ? Math.round(matches.length / targets.length * 100) : 0;
  };
  const industries = scoreRules('industries', [company.vertical, company.industry ?? ''], 'firmographic');
  const sizeRules = index.rules.filter(rule => rule.key === 'sizes');
  const fitsSize = (range: string) => {
    if (company.employeeCount === undefined) return false;
    if (range.endsWith('+')) return company.employeeCount >= Number(range.slice(0, -1));
    const [min, max] = range.split(/[-–]/).map(Number);
    return company.employeeCount >= min && company.employeeCount <= max;
  };
  for (const rule of sizeRules) used.push({ dimension: 'firmographic', pageId: rule.pageId, pageTitle: rule.pageTitle, rule: rule.values, matched: rule.values.filter(fitsSize) });
  // Industry and size are alternative lists: any industry match gets full credit; both axes are required for full firmographic fit.
  const firmographic = ((industries > 0 ? 100 : 0) + (sizeRules.some(rule => rule.values.some(fitsSize)) ? 100 : 0)) / 2;
  const role = scoreRules('roles', contacts.map(contact => contact.title), 'role');
  const technographic = scoreRules('technologies', company.technologies ?? [], 'technographic');
  const pain = scoreRules('pains', company.pains ?? [], 'pain');
  const recent = sequence.timeline.filter(signal => new Date(asOf).getTime() - new Date(signal.date).getTime() <= 180 * 86_400_000);
  const authority = { government: 100, customs: 100, loan_filing: 100, contract_award: 90, rfp: 90, trade_press: 75 };
  const latest = recent.at(-1);
  const age = latest ? (new Date(asOf).getTime() - new Date(latest.date).getTime()) / 86_400_000 : Infinity;
  const timing = recent.length ? Math.min(100, recent.length * 30 + (age <= 30 ? 40 : age <= 90 ? 20 : 0)) : 0;
  const proof = recent.length ? Math.round(recent.reduce((sum, signal) => sum + authority[signal.sourceType], 0) / recent.length) : 0;
  const paths = contacts.flatMap(contact => contact.warmPaths ?? []);
  const relationship = paths.some(path => path.strength === 'Direct') ? 100 : paths.length ? 60 : 0;
  const breakdown: Breakdown = { firmographic, timing, proof, role, technographic, pain, relationship };
  return { breakdown, provenance: used, usesSampleKnowledge: index.pages.some(page => page.isSampleData) };
}
