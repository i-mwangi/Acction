import type { Workspace } from '../data/workspace';
import { addEvidence, addLead, addToList, applyLearning, createSequence, recordOutcome, resolvePermit, selectedCompanies, stopSequenceOnEvent, updateSequence } from './workflows';
import { importCsv } from './csv';
export function workflowMutation(state: Workspace, action: string, payload: Record<string, unknown>, asOf: string): Workspace {
  switch (action) {
    case 'addToList': return addToList(state, payload.companyIds, payload.name);
    case 'createSequence': return createSequence(state, payload.companyIds, payload.name);
    case 'updateSequence': return updateSequence(state, payload.id, payload);
    case 'sequenceEvent': return stopSequenceOnEvent(state, String(payload.id), String(payload.companyId), String(payload.event));
    case 'recordOutcome': return recordOutcome(state, payload.companyId, payload.result, payload.lossReason, asOf);
    case 'applyLearning': return applyLearning(state, payload.sample === true);
    case 'addLead': return addLead(state, payload);
    case 'addEvidence': return addEvidence(state, payload, asOf);
    case 'resolvePermit': return resolvePermit(state, payload);
    case 'importCsv': if (typeof payload.csv !== 'string') throw new Error('CSV text is required'); return importCsv(state, payload.csv);
    case 'queueEnrichment': {
      const companyIds = selectedCompanies(state, payload.companyIds);
      return { ...state, enrichmentRequests: [...(state.enrichmentRequests ?? []), { id: crypto.randomUUID(), companyIds, status: 'awaiting_provider', date: asOf }] };
    }
    default: throw new Error('Unknown workflow action');
  }
}
export const workflowActions = ['addToList', 'createSequence', 'updateSequence', 'sequenceEvent', 'recordOutcome', 'applyLearning', 'addLead', 'addEvidence', 'resolvePermit', 'importCsv', 'queueEnrichment'];
