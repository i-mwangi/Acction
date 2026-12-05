import { dimensions } from './types.ts';
import type { Breakdown } from './types.ts';

export const defaultWeights: Breakdown = { firmographic: .20, timing: .25, proof: .15, role: .15, technographic: .10, pain: .05, relationship: .10 };
export function scoreAccount(breakdown: Breakdown, weights: Breakdown = defaultWeights) {
  for (const dimension of dimensions) {
    if (!Number.isFinite(breakdown[dimension]) || breakdown[dimension] < 0 || breakdown[dimension] > 100) throw new Error(`Invalid score: ${dimension}`);
    if (!Number.isFinite(weights[dimension]) || weights[dimension] < 0) throw new Error(`Invalid weight: ${dimension}`);
  }
  if (Math.abs(dimensions.reduce((sum, key) => sum + weights[key], 0) - 1) > 1e-9) throw new Error('Weights must sum to 1');
  const icpScore = Math.round(dimensions.reduce((sum, key) => sum + breakdown[key] * weights[key], 0));
  const tier = icpScore >= 85 ? 'S' : icpScore >= 70 ? 'A' : icpScore >= 50 ? 'B' : 'C';
  return { icpScore, tier };
}
