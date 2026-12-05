export const fitOptions = {
  companySize: { label: 'Company Size', weight: .15, options: { '11–50': 100, '51–200': 95, '1–10': 85, '201–1000': 75, '1000+': 55 } },
  stage: { label: 'Stage', weight: .15, options: { 'Series A': 100, Seed: 95, 'Series B': 90, Growth: 75, 'Pre-seed': 70, Public: 55 } },
  selling: { label: 'How You Sell', weight: .20, options: { 'Founder-led': 100, 'Sales-led': 90, Agency: 70, 'Product-led': 50 } },
  dealValue: { label: 'Average Deal Value', weight: .20, options: { '$25K–$100K': 100, 'Over $100K': 95, '$5K–$25K': 75, 'Under $5K': 35 } },
  buyer: { label: 'Primary Buyer', weight: .10, options: { 'Founder / CEO': 100, 'VP Sales / CRO': 95, RevOps: 85, 'SDR Manager': 75, Other: 60 } },
  warmAccess: { label: 'Warm-Path Access', weight: .10, options: { 'Strong network': 100, 'Some warm paths': 85, 'Few warm paths': 60, 'Mostly cold': 45 } },
} as const;
export const prospectingPains = ['Low reply rates', 'Sender reputation / domain risk', 'No time to research accounts', 'Generic personalization', "Can’t find warm paths", 'Too many disconnected tools'] as const;
export type FitKey = keyof typeof fitOptions;
export type FitInput = Record<FitKey, string> & { pains: string[] };
export function calculateFit(input: FitInput) {
  let total = 0;
  const contributions: Record<string, number> = {};
  for (const key of Object.keys(fitOptions) as FitKey[]) {
    const field = fitOptions[key];
    const score = (field.options as Record<string, number>)[input[key]];
    if (!Object.hasOwn(field.options, input[key]) || !Number.isFinite(score)) throw new Error(`Choose a valid ${field.label}`);
    contributions[key] = score * field.weight;
    total += contributions[key];
  }
  const uniquePains = [...new Set(input.pains)];
  if (uniquePains.some(pain => !(prospectingPains as readonly string[]).includes(pain))) throw new Error('Unknown prospecting pain');
  contributions.pains = Math.min(100, uniquePains.length * 20) * .10;
  const score = Math.round(total + contributions.pains);
  return { score, band: score >= 85 ? 'S' : score >= 70 ? 'A' : score >= 50 ? 'B' : 'C', contributions };
}
