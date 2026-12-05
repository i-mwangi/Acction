import type { Signal } from './types.ts';

const day = 86_400_000;
const categories = new Set(['money_moving', 'building', 'equipment_and_supply', 'contracts', 'operations']);
const sources = new Set(['government', 'customs', 'loan_filing', 'contract_award', 'rfp', 'trade_press']);
export function dateValue(value: string): number {
  const time = Date.parse(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) throw new Error(`Invalid date: ${value}`);
  return time;
}
export function sequenceSignals(companyId: string, input: Signal[], asOf: string) {
  const now = dateValue(asOf);
  const seen = new Set<string>();
  const timeline = input.map(signal => {
    if (signal.companyId !== companyId) throw new Error('Signal belongs to another company');
    if (seen.has(signal.signalId)) throw new Error('Duplicate signal ID');
    seen.add(signal.signalId);
    dateValue(signal.date);
    if (!categories.has(signal.category) || !sources.has(signal.sourceType)) throw new Error('Invalid signal category or source');
    if (signal.equipmentArrived && signal.category !== 'equipment_and_supply') throw new Error('Arrival must be an equipment_and_supply record');
    return { ...signal };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.signalId.localeCompare(b.signalId));
  const observed = timeline.filter(signal => dateValue(signal.date) <= now);
  // Active evidence is measured against the evaluation date, so stale accounts cannot remain qualified.
  const recent = observed.filter(signal => now - dateValue(signal.date) <= 180 * day);
  const categoryCount = new Set(recent.map(signal => signal.category)).size;
  const primaryCount = recent.filter(signal => ['government', 'customs', 'loan_filing'].includes(signal.sourceType)).length;
  const qualified = recent.length >= 2 && categoryCount >= 2;
  const confidence = recent.length >= 3 && categoryCount >= 2 && primaryCount >= 1 ? 'High' : recent.length >= 2 ? 'Medium' : 'Low';
  const latest = observed.at(-1);
  const arrival = observed.some(signal => signal.category === 'equipment_and_supply' && signal.equipmentArrived);
  const contactWindow = latest ? {
    start: latest.date,
    end: new Date(dateValue(latest.date) + (arrival ? 60 : 90) * day).toISOString().slice(0, 10),
  } : null;
  const windowOpen = !!contactWindow && asOf >= contactWindow.start && asOf <= contactWindow.end;
  const status = qualified ? 'Corroborated operational activity' : recent.length === 1 ? 'Single signal — monitoring for corroborating operational activity' : 'Monitoring for recent activity across multiple categories';
  const reasonToBuy = qualified ? `Operational progression: ${recent.map(signal => `${signal.date}: ${signal.title}`).join('; ')}.` : status;
  return { timeline: observed.map(signal => ({ ...signal, whyItCounts: `${signal.date}: ${signal.title}. This is ${signal.category.replaceAll('_', ' ')} evidence from ${signal.sourceType.replaceAll('_', ' ')}; ${qualified && recent.some(item => item.signalId === signal.signalId) ? 'part of the corroborated recent progression' : 'requires recent corroboration across operational categories'}.` })), recentSignalCount: recent.length, categoryCount, confidence, qualified, contactWindow, windowOpen, outreachEligible: qualified && windowOpen, reasonToBuy, status };
}
