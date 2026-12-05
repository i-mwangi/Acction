import type { Company, Identity } from './types.ts';

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
export const normalizeName = (value: string) => normalize(value).split(' ').filter(token => !['llc', 'inc', 'corp', 'ltd', 'co', 'lp', 'llp', 'holdings', 'group'].includes(token)).join(' ');
export function jaroWinkler(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const radius = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const left = new Set<number>(), right = new Set<number>();
  for (let i = 0; i < a.length; i++) for (let j = Math.max(0, i - radius); j <= Math.min(b.length - 1, i + radius); j++) {
    if (!right.has(j) && a[i] === b[j]) { left.add(i); right.add(j); break; }
  }
  const matches = left.size;
  if (!matches) return 0;
  const aa = [...left].sort((x,y) => x-y).map(i => a[i]);
  const bb = [...right].sort((x,y) => x-y).map(i => b[i]);
  const transpositions = aa.filter((value, i) => value !== bb[i]).length / 2;
  const jaro = (matches / a.length + matches / b.length + (matches - transpositions) / matches) / 3;
  let prefix = 0;
  while (prefix < Math.min(4, a.length, b.length) && a[prefix] === b[prefix]) prefix++;
  return jaro > .7 ? jaro + prefix * .1 * (1 - jaro) : jaro;
}
export function nameSimilarity(a: string, b: string) {
  const left = normalizeName(a), right = normalizeName(b);
  if (!left || !right) return 0;
  const x = new Set(left.split(' ')), y = new Set(right.split(' '));
  const jaccard = [...x].filter(token => y.has(token)).length / new Set([...x, ...y]).size;
  return (jaroWinkler(left, right) + jaccard) / 2;
}
const same = (a?: string, b?: string) => !!a?.trim() && !!b?.trim() && normalize(a) === normalize(b);
const domain = (value?: string) => value?.trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
function anchors(a: Identity, b: Identity) {
  return [
    domain(a.domain) && domain(a.domain) === domain(b.domain) ? 'domain' : '',
    a.registryIds?.some(id => b.registryIds?.some(other => same(id, other))) ? 'registryId' : '',
    same(a.streetAddress, b.streetAddress) ? 'streetAddress' : '',
    a.executiveNames?.some(name => b.executiveNames?.some(other => same(name, other))) ? 'executiveName' : '',
  ].filter(Boolean);
}
export function resolveEntity(incoming: Identity, companies: Company[]) {
  if (!normalizeName(incoming.name)) throw new Error('Company name is required');
  const candidates = companies.map(company => ({ companyId: company.companyId, similarity: nameSimilarity(incoming.name, company.name), anchors: anchors(incoming, company) }));
  const strong = candidates.filter(candidate => candidate.anchors.includes('domain') || candidate.anchors.includes('registryId'));
  const eligible = strong.length ? strong : candidates.filter(candidate => candidate.similarity >= .88 && candidate.anchors.length > 0);
  if (eligible.length === 1) return { status: 'matched' as const, companyId: eligible[0].companyId, candidates: eligible };
  const review = candidates.filter(candidate => candidate.similarity >= .88 || candidate.anchors.length > 0);
  return { status: review.length ? 'manual_review' as const : 'new' as const, companyId: null, candidates: review };
}
