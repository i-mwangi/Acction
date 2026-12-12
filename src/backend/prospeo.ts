import { fetch } from '@forge/api';
import { kvs } from '@forge/kvs';
import { changeWorkspace, readWorkspace, type UserContext } from './repository';
import { accountIdFromContext } from './identity';
import { fallbackTarget, fillMissing } from '../app/prospeo';
import { buyerRoles } from '../app/people';
import type { Workspace } from '../data/workspace';

const key=(ctx:UserContext,id:string)=>`prospeo:${accountIdFromContext(ctx)}:${id}`;
export async function configureProspeo(ctx:UserContext,payload:Record<string,unknown>) {
  const old=(await readWorkspace(ctx)).prospeo;
  if (payload.disconnect===true) {
    const state=await changeWorkspace(ctx,s=>({...s,prospeo:undefined}));
    if(old) await kvs.deleteSecret(key(ctx,old.id));
    return state;
  }
  const token=payload.token;
  if(payload.confirmed!==true || typeof token!=='string' || !/^\S{10,500}$/.test(token)) throw new Error('Enter your Prospeo key and confirm credit use.');
  const id=crypto.randomUUID();
  await kvs.setSecret(key(ctx,id),token);
  const state=await changeWorkspace(ctx,s=>({...s,prospeo:{id,mobile:payload.mobile===true}}));
  if(old) await kvs.deleteSecret(key(ctx,old.id));
  return state;
}

function selection(state:Workspace,id:string) {
  const company=state.companies.find(c=>c.companyId===id);
  const buyer=state.contacts.find(c=>c.companyId===id);
  if(!state.prospeo || !company || !buyer) return;
  const roles=buyerRoles(state);
  const target=fallbackTarget(company,buyer,roles,state.prospeo.mobile);
  if(target) return {target,buyer,roles,config:state.prospeo};
}

export async function completeBuyer(ctx:UserContext,id:string) {
  const day=new Date().toISOString().slice(0,10);
  const state=await changeWorkspace(ctx,s=>{
    const selected=selection(s,id);
    if(!selected) throw new Error('No eligible buyer for Prospeo.');
    const ids=s.prospeoUsage?.day===day?s.prospeoUsage.ids:[];
    if(ids.includes(id)) throw new Error('Prospeo already checked this company today.');
    if(ids.length>=5) throw new Error('Daily Prospeo limit reached.');
    return {...s,prospeoUsage:{day,ids:[...ids,id]}};
  });
  const selected=selection(state,id)!;
  const token=await kvs.getSecret<string>(key(ctx,selected.config.id));
  if(!token) throw new Error('Reconnect Prospeo.');
  const response=await fetch('https://api.prospeo.io/enrich-person',{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-KEY':token},body:JSON.stringify(selected.target)
  });
  if(!response.ok) throw new Error(`Prospeo lookup unavailable (${response.status}). Check your key and credits.`);
  const result=await response.json();
  if(result?.error && result.error_code!=='NO_MATCH') throw new Error('Prospeo lookup failed. Check your account.');
  return changeWorkspace(ctx,s=>{
    const current=selection(s,id);
    if(!current || JSON.stringify(current)!==JSON.stringify(selected)) return s;
    return {...s,contacts:s.contacts.map(c=>c===current.buyer?fillMissing(c,current.target,current.roles,result):c)};
  });
}
