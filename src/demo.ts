import { company, breakdown, signals } from './data/manufacturing.ts';
import { evaluateProspect } from './engine/prospect.ts';

const asOf = '2026-12-05';
for (const [label, evidence] of [['Single signal', signals.slice(0, 1)], ['Corroborated progression', signals]] as const) {
  const prospect = evaluateProspect(company, evidence, breakdown, asOf);
  console.log(JSON.stringify({ label, badge: 'Sample Data', ...prospect }, null, 2));
}
