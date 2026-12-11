import React, { useId, useState } from 'react';
import type { WorkspaceView } from '../app/service';
import { verticals } from '../engine/types';
import { call, isPreview } from './transport';
import './connections.css';
import { IntegrationLogo } from './integrationLogo';

type View = WorkspaceView & { issueKey: string | null };
type Props = { data: View; update: (data: View) => void; busy: boolean; act: (name: string, payload?: Record<string, unknown>, message?: string) => Promise<boolean> };
function Info({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId(), [hovered, setHovered] = useState(false), [focused, setFocused] = useState(false);
  return <span className="connection-info" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}><button type="button" className="connection-info-button" aria-label={`About ${label}`} aria-describedby={hovered || focused ? id : undefined} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onKeyDown={event => { if (event.key === 'Escape' && (hovered || focused)) { event.preventDefault(); event.stopPropagation(); setHovered(false); setFocused(false); } }}>ⓘ</button>{(hovered || focused) && <span id={id} role="tooltip">{children}</span>}</span>;
}
function Row({ label, help, children, detail }: { label: string; help?: string; children: React.ReactNode; detail?: React.ReactNode }) {
  return <div className="connection-row"><div className="connection-label"><span className="connection-row-name">{label === 'Slack' && <IntegrationLogo name="Slack"/>}{label === 'Granola' && <IntegrationLogo name="Granola"/>}{label}</span>{help && <Info label={label}>{help}</Info>}{detail && <small>{detail}</small>}</div><div className="connection-control">{children}</div></div>;
}
function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (enabled: boolean) => void }) {
  return <button type="button" className="connection-switch" role="switch" aria-label={label} aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}><span/></button>;
}
function Credential({ label, saved, value, onChange }: { label: string; saved: boolean; value: string; onChange: (value: string) => void }) {
  return <input aria-label={label} type="password" autoComplete="off" disabled={saved} placeholder={saved ? 'Secret saved' : 'Enter API key'} value={saved ? '' : value} required={!saved} maxLength={2000} onChange={event => onChange(event.target.value)}/>;
}
export function Connections({ data, update, busy, act }: Props) {
  return <div className="connections-settings"><h3 className="settings-group-title">API keys</h3><Pdl data={data} update={update}/><HubSpot data={data} update={update}/><h3 className="settings-group-title">Workspace integrations</h3><div className="connection-settings-card">
    <Row label="Confluence Playbook" help="Select pages you can read in Knowledge Base. Only extracted rules and source metadata are retained; page bodies are discarded."><span className="connection-status">{data.knowledge.pages.length} selected pages</span></Row>
    <Row label="Rovo Signal Analyst" help="Open the analyst from Home or a buyer profile. Rovo must be enabled on your Atlassian site."><span className="connection-status">{isPreview ? 'Installed app required' : 'Available with Rovo'}</span></Row>
    <Row label="Teamwork Graph" help="An administrator must enable the graph connector and scopes. Document contributors are potential context holders, not verified buyer relationships."><span className="connection-status">Admin connector required</span></Row>
    <Row label="Slack" help="The daily buying-signals payload can be previewed in Tasks. No Slack messages are sent."><span className="connection-status">Preview only</span></Row>
    <Row label="Granola" help="Meeting-note access has not been configured."><span className="connection-status">Not connected</span></Row>
    <Row label="Contact enrichment" help="A company search does not supply verified people, emails or phone numbers. Contact enrichment requests remain pending until a provider is configured."><span className="connection-status">Not connected</span></Row>
  </div>{!isPreview && <div className="connection-settings-card"><Row label="Verify graph connection" help="Writes and reads back one private, explicitly labeled Sample Data verification milestone. No prospect evidence is published."><button type="button" disabled={busy} onClick={() => act('verifyGraphConnection', { confirmed: true }, 'Graph verification milestone accepted and read back successfully.')}>Run check</button></Row></div>}</div>;
}
function Pdl({ data, update }: Pick<Props, 'data' | 'update'>) {
  const connection = data.discovery;
  const [token, setToken] = useState(''), [cap, setCap] = useState(25), [confirmed, setConfirmed] = useState(false), [working, setWorking] = useState(false), [message, setMessage] = useState(''), [failed, setFailed] = useState(false);
  const request = async (action: string, payload: Record<string, unknown> = {}) => {
    setWorking(true); setMessage(''); setFailed(false);
    try { update(await call<View>(action, payload)); setToken(''); setMessage(action === 'connectDiscovery' ? 'People Data Labs connected.' : action === 'disconnectDiscovery' ? 'Key removed. Imported profiles retained.' : payload.enabled ? 'Discovery enabled.' : 'Discovery paused. Key retained.'); }
    catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setWorking(false); }
  };
  return <section aria-label="Worldwide company discovery" className="connection-provider"><div className="connection-provider-heading"><h3>People Data Labs</h3><Info label="Worldwide company discovery">Worldwide company discovery adds profiles alongside HubSpot and stored companies using confirmed industries and employee counts. Coverage varies; buying evidence and contacts are separate.</Info><a href="https://dashboard.peopledatalabs.com/" target="_blank" rel="noreferrer">Get API key ↗</a></div>
    <form onSubmit={event => { event.preventDefault(); void request('connectDiscovery', { token, dailyCap: cap, confirmed }); }}><div className="connection-settings-card">
      <Row label="API key" help="Your PDL key is encrypted in Forge's secret store for your account and installation. Saved credentials are never returned to the browser.">{isPreview ? <span className="connection-status">Installed app required</span> : <Credential label="PDL API key" saved={!!connection?.connected} value={token} onChange={setToken}/>}</Row>
      <Row label="Use People Data Labs" help="Turn off to pause automatic discovery in lead searches without deleting your saved API key." detail={connection?.connected ? 'Secret saved' : 'Not connected'}><Switch label="Use People Data Labs" checked={!!connection?.connected && connection.enabled !== false} disabled={isPreview || working || !connection?.connected} onChange={enabled => request('setConnectionEnabled', { connection: 'discovery', enabled })}/></Row>
      <Row label="Daily record cap" help="Maximum requested records per UTC day, with at most 25 per search. This is a conservative local allowance, not actual provider billing. Rejected 400/401/403/429 requests release their reservation; uncertain failures retain it.">{connection?.connected ? <span className="connection-value">{connection.dailyCap} records</span> : <input aria-label="Discovery daily cap" type="number" min={1} max={100} disabled={isPreview || working} value={cap} onChange={event => setCap(Number(event.target.value))}/>}</Row>
      {connection?.lastSearch && <Row label="Last searched"><span className="connection-value">{connection.lastSearch}</span></Row>}
    </div>{isPreview ? <p className="connection-preview-note">Connect in the installed Forge app. Never enter an API key in this local preview.</p> : connection?.connected ? <div className="connection-footer"><button type="button" disabled={working} onClick={() => request('disconnectDiscovery')}>Remove saved key</button></div> : <div className="connection-footer"><label className="connection-consent"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>My PDL plan permits this use. I authorize capped searches using my provider credits when I request leads.</label><button type="submit" disabled={working || !token || !confirmed}>Check and connect PDL</button></div>}</form>{message && <p role={failed ? 'alert' : 'status'} className="connection-message">{message}</p>}</section>;
}
function HubSpot({ data, update }: Pick<Props, 'data' | 'update'>) {
  const connection = data.hubspot;
  const [token, setToken] = useState(''), [portalId, setPortalId] = useState(connection?.portalId ?? ''), [vertical, setVertical] = useState<string>('Manufacturing'), [working, setWorking] = useState(false), [message, setMessage] = useState(''), [failed, setFailed] = useState(false);
  const request = async (action: string, payload: Record<string, unknown> = {}) => {
    setWorking(true); setMessage(''); setFailed(false);
    try { update(await call<View>(action, payload)); setToken(''); setMessage(action === 'connectHubSpot' ? 'HubSpot connected. Sync CRM records to import.' : action === 'syncHubSpot' ? 'CRM records synced; contacts remain unverified.' : action === 'disconnectHubSpot' ? 'Key removed. Imported records retained.' : payload.enabled ? 'CRM sync enabled.' : 'CRM sync paused. Key retained.'); }
    catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setWorking(false); }
  };
  return <section aria-label="HubSpot CRM" className="connection-provider"><div className="connection-provider-heading"><h3><IntegrationLogo name="HubSpot"/>HubSpot CRM</h3><Info label="HubSpot CRM">Read companies and explicitly associated contacts into your private workspace. No CRM data is changed, and CRM records do not count as buying signals.</Info></div><form onSubmit={event => { event.preventDefault(); void request('connectHubSpot', { token, portalId, vertical }); }}><div className="connection-settings-card">
    <Row label="Service key" help="Requires Companies and Contacts read scopes. The key stays in Forge's encrypted secret store and is never returned to this browser.">{isPreview ? <span className="connection-status">Installed app required</span> : <Credential label="HubSpot service key" saved={!!connection?.connected} value={token} onChange={setToken}/>}</Row>
    <Row label="Use HubSpot" help="Pause automatic CRM refreshes without deleting your key or imported companies." detail={connection?.connected ? 'Secret saved' : 'Not connected'}><Switch label="Use HubSpot" checked={!!connection?.connected && connection.enabled !== false} disabled={isPreview || working || !connection?.connected} onChange={enabled => request('setConnectionEnabled', { connection: 'hubspot', enabled })}/></Row>
    <Row label="Account ID" help="Copy the numeric account ID from your HubSpot URL. This import label is supplied by you and is not independently verified by the API.">{connection?.connected ? <span className="connection-value">{connection.portalId}</span> : <input aria-label="HubSpot account ID" required inputMode="numeric" pattern="[0-9]{1,20}" disabled={isPreview || working} value={portalId} onChange={event => setPortalId(event.target.value)}/>}</Row>
    {!connection?.connected && <Row label="Import vertical"><select aria-label="HubSpot import vertical" disabled={isPreview || working} value={vertical} onChange={event => setVertical(event.target.value)}>{verticals.map(value => <option key={value}>{value}</option>)}</select></Row>}
    {connection?.lastSync && <Row label="Last sync" help={`Reads at most 100 companies and 300 contacts per bounded batch.${connection.hasMore ? ' More records exist in the CRM.' : ''} Only returned CRM associations attach people to companies.`}><span className="connection-value">{connection.lastSync} · {connection.importedCompanies ?? 0} companies / {connection.importedContacts ?? 0} contacts</span></Row>}
  </div>{isPreview ? <p className="connection-preview-note">Connect in the installed Forge app. Credentials are never stored in this preview.</p> : connection?.connected ? <div className="connection-footer"><button type="button" disabled={working || connection.enabled === false} onClick={() => request('syncHubSpot')}>Sync CRM records</button><button type="button" disabled={working} onClick={() => request('disconnectHubSpot')}>Remove saved key</button></div> : <div className="connection-footer"><button type="submit" disabled={working || !token || !portalId}>Check and save connection</button></div>}</form>{working && <p role="status" className="connection-message">Contacting HubSpot…</p>}{message && <p role={failed ? 'alert' : 'status'} className="connection-message">{message}</p>}</section>;
}
