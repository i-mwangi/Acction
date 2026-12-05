import type { Breakdown, Company, Signal } from './types.ts';
import { scoreAccount } from './accountScorer.ts';
import { sequenceSignals } from './sequenceReasoner.ts';

export function evaluateProspect(company: Company, signals: Signal[], breakdown: Breakdown, asOf: string, weights?: Breakdown) {
  const sequence = sequenceSignals(company.companyId, signals, asOf);
  const score = scoreAccount(breakdown, weights);
  return { ...company, ...score, ...sequence, scoreBreakdown: { ...breakdown }, tier: sequence.qualified ? score.tier : 'C', isSampleData: company.isSampleData || signals.some(signal => signal.isSampleData) };
}
