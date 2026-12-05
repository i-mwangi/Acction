import type { Breakdown, Company, Contact, Signal } from './types.ts';
import { sequenceSignals } from './sequenceReasoner.ts';

export interface KnowledgePage { id: string; title: string; text: string; version: number; isSampleData: boolean }
export interface Rule { key: 'industries' | 'sizes' | 'technologies' | 'roles' | 'pains'; values: string[]; pageId: string; pageTitle: string; isSampleData: boolean }
export interface KnowledgeIndex { pages: Omit<KnowledgePage, 'text'>[]; rules: Rule[]; bytes: number; indexedAt: string; warnings: string[] }
const labels: Record<string, Rule['key']> = { 'target industries': 'industries', 'company sizes': 'sizes', 'target technologies': 'technologies', 'buyer roles': 'roles', 'pain keywords': 'pains' };
const norm = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function storageToText(html: string): string {
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|div|li|h[1-6]|tr)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
}
export function indexKnowledge(pages: KnowledgePage[], indexedAt: string): KnowledgeIndex {
  if (pages.length > 20 || new Set(pages.map(page => page.id)).size !== pages.length) throw new Error('Choose up to 20 unique pages');
  const rules: Rule[] = [], warnings: string[] = [];
  let bytes = 0;
  for (const page of pages) {
    bytes += new TextEncoder().encode(page.text).length;
    for (const line of page.text.split(/\r?\n/)) {
      const match = line.trim().match(/^(?:[-*]\s*)?([^:]+):\s*(.+)$/);
      const key = match && labels[match[1].trim().toLowerCase()];
      if (match && key) {
        const values = match[2].split(';').map(value => value.trim()).filter(Boolean);
        if (key === 'sizes' && values.some(value => !/^\d+\s*[-–]\s*\d+$|^\d+\+$/.test(value))) throw new Error('Company sizes must use ranges such as 11-50; 51-200; 1000+');
        rules.push({ key, values, pageId: page.id, pageTitle: page.title, isSampleData: page.isSampleData });
      }
    }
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
