import type { Contact } from '../engine/types';
import type { Prospect } from '../app/service';
export const contributorsQuery = `query acction_pageContributors($id: ID!, $after: String) {
  confluencePageContributors(id: $id, first: 25, after: $after) {
    edges { node { ... on AtlassianUser { id accountId name } } }
    pageInfo { hasNextPage endCursor }
  }
}`;
export function collaborationPaths(body: { errors?: unknown[]; data?: { confluencePageContributors?: { edges?: { node?: { accountId?: string; name?: string } }[] } } }, documentAri: string, viewer: string): NonNullable<Contact['warmPaths']> {
  if (body.errors?.length) throw new Error('Teamwork Graph query failed. Check schema availability and admin-approved graph scopes.');
  if (!body.data?.confluencePageContributors) throw new Error('Contributor query is unavailable in this site schema');
  const users = body.data.confluencePageContributors.edges ?? [];
  const seen = new Set<string>();
  return users.flatMap(({ node }) => {
    if (!node?.accountId || !node.name || node.accountId === viewer || seen.has(node.accountId)) return [];
    seen.add(node.accountId);
    return [{ connectorName: node.name, relationship: `Contributed to account-related Confluence document ${documentAri}; possible context holder, not a verified buyer connection`, strength: 'Shared project' as const, isSampleData: false, source: 'Teamwork Graph' as const, accountId: node.accountId, evidenceAri: documentAri }];
  });
}
export function milestoneDocuments(prospect: Prospect, owner: string, timestamp: string) {
  if (prospect.isSampleData) throw new Error('Sample evidence cannot be published to the organization graph');
  if (!owner) throw new Error('Authenticated owner required');
  return prospect.timeline.filter(signal => !signal.isSampleData).map(signal => ({
    schemaVersion: '1.0', id: `acction-${prospect.companyId}-${signal.signalId}`, updateSequenceNumber: Date.parse(timestamp),
    displayName: `${prospect.name}: ${signal.title}`, url: signal.sourceUrl,
    createdAt: `${signal.date}T00:00:00Z`, lastUpdatedAt: timestamp,
    permissions: [{ accessControls: [{ principals: [{ type: 'USER' as const, atlassianAccountId: owner }] }] }],
    'atlassian:document': { type: { category: 'DOCUMENT' as const, mimeType: 'text/plain' }, content: { mimeType: 'text/plain', text: `${signal.date}: ${signal.title}\n${signal.whyItCounts}\nBuying window: ${prospect.contactWindow?.start ?? 'unavailable'} to ${prospect.contactWindow?.end ?? 'unavailable'}\nSource: ${signal.sourceUrl}` } },
  }));
}

// A private connectivity marker, never a prospect or evidence of real buying intent.
export function verificationMilestone(owner: string, timestamp: string) {
  if (!owner) throw new Error('Authenticated owner required');
  return {
    schemaVersion: '1.0', id: `acction-verification-${owner}`, updateSequenceNumber: Date.parse(timestamp),
    displayName: 'Acction graph verification — Sample Data',
    url: 'https://github.com/i-mwangi/Acction', createdAt: timestamp, lastUpdatedAt: timestamp,
    permissions: [{ accessControls: [{ principals: [{ type: 'USER' as const, atlassianAccountId: owner }] }] }],
    'atlassian:document': { type: { category: 'DOCUMENT' as const, mimeType: 'text/plain' }, content: { mimeType: 'text/plain', text: 'Sample Data. Integration verification only; not a real account or buying signal.\nExample buying window: 2026-12-05 to 2027-02-03.' } },
  };
}
