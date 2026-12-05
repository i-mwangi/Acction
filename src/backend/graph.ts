import api from '@forge/api';
import { kvs } from '@forge/kvs';
import { graph } from '@forge/teamwork-graph';
import { contributorsQuery, collaborationPaths, milestoneDocuments } from '../integrations/graphSupport';
import { readWorkspace, changeWorkspace } from './repository';
import type { UserContext } from './repository';
import { workspaceView } from '../app/service';
import { accountIdFromContext } from './identity';

export async function refreshWarmPaths(context: UserContext, companyId: string, documentAri: string) {
  if (!/^ari:cloud:confluence:[^:]+:page\/[^\s]+$/.test(documentAri)) throw new Error('Enter a valid Confluence page ARI');
  const state = await readWorkspace(context);
  if (!state.companies.some(company => company.companyId === companyId)) throw new Error('Unknown prospect');
  if (!state.contacts.some(contact => contact.companyId === companyId)) throw new Error('Add a buyer contact before attaching a warm path');
  const response = await api.asUser().requestTeamworkGraph(contributorsQuery, { id: documentAri });
  if (!response.ok) throw new Error(`Teamwork Graph access failed (${response.status})`);
  const body = await response.json();
  const paths = collaborationPaths(body, documentAri, accountIdFromContext(context));
  if (body.data?.confluencePageContributors?.pageInfo?.hasNextPage) throw new Error('This page has more than 25 contributors; choose a more specific account document before adding paths');
  return changeWorkspace(context, current => ({ ...current,
    companies: current.companies.map(company => company.companyId === companyId ? { ...company, relatedDocumentAris: [documentAri] } : company),
    contacts: current.contacts.map(contact => contact.companyId === companyId ? { ...contact, warmPaths: paths } : contact),
  }));
}
export async function publishMilestones(context: UserContext, companyId: string) {
  const connectionId = await kvs.get<string>('graph:active-connection');
  if (!connectionId) throw new Error('An admin must connect the Acction Buying Windows graph connector first');
  const prospect = workspaceView(await readWorkspace(context), new Date().toISOString().slice(0, 10)).accounts.find(account => account.companyId === companyId);
  if (!prospect) throw new Error('Unknown prospect');
  const objects = milestoneDocuments(prospect, accountIdFromContext(context), new Date().toISOString());
  if (!objects.length) throw new Error('No real milestones to publish');
  const result = await graph.setObjects({ connectionId, objects, properties: { source: 'acction', ownerAccountId: accountIdFromContext(context) } });
  if (!result.success || result.results?.rejected?.length) throw new Error('Graph rejected one or more milestones; check connector access and object validation in Forge logs');
  return readWorkspace(context);
}
export async function onConnectionChange(event: { body?: { action: string; connectionId: string }; action?: string; connectionId?: string }) {
  const body = event.body ?? event;
  if (!body.connectionId || !['CREATED', 'UPDATED', 'DELETED'].includes(body.action ?? '')) throw new Error('Invalid connector lifecycle event');
  if (body.action === 'DELETED') { if (await kvs.get('graph:active-connection') === body.connectionId) await kvs.delete('graph:active-connection'); }
  else await kvs.set('graph:active-connection', body.connectionId);
  return { success: true };
}
