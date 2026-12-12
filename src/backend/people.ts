import { retryDelay } from '../app/autoBuyers';
import { fetch } from '@forge/api';
import { kvs } from '@forge/kvs';
import { accountIdFromContext, type UserContext } from './identity';
import { readWorkspace, changeWorkspace } from './repository';
import { buyerRoles, personQuery, readPdlPerson, applyPerson } from '../app/people';
import { PdlRequestError } from '../app/discovery';
export async function enrichPeople(context: UserContext, payload: Record<string,unknown>) {
  if (payload.confirmed !== true) throw new Error('Confirm PDL credit use before enriching.');
  if (!Array.isArray(payload.companyIds) || !payload.companyIds.length || payload.companyIds.length>5 || !payload.companyIds.every(id=>typeof id==='string')) throw new Error('Select 1–5 companies to enrich.');
  const state=await readWorkspace(context), roles=buyerRoles(state), ids=[...new Set(payload.companyIds as string[])];
  if (!state.discovery?.connected || state.discovery.enabled===false) throw new Error('Connect and enable People Data Labs first.');
  const companies=ids.map(id=>{const c=state.companies.find(c=>c.companyId===id);if(!c)throw new Error('Selected company no longer exists.');personQuery(c,roles);return c;});
  const prefix=`discovery:${accountIdFromContext(context)}`,lock=`${prefix}:search-lock`,lease=crypto.randomUUID(),asOf=new Date().toISOString().slice(0,10);
  try{await kvs.set(lock,lease,{keyPolicy:'FAIL_IF_EXISTS',ttl:{value:5,unit:'MINUTES'}});}catch{throw new Error('A PDL search is already running. Retry shortly.');}
  let retryAfterMs:number|undefined;
  let stopped=false, enriched=0,attempted=0; const messages:string[]=[];
  try{
    const credential=await kvs.getSecret<{token:string;dailyCap:number}>(`${prefix}:credential`);if(!credential)throw new Error('Reconnect People Data Labs.');
    const key=`${prefix}:budget:${asOf}`;
    for(const company of companies){
      const current=await readWorkspace(context);
      if(!current.discovery?.connected || current.discovery.enabled===false || JSON.stringify(buyerRoles(current))!==JSON.stringify(roles)){messages.push('Connection or ICP changed; remaining searches stopped.');stopped=true; break;}
      const spent=await kvs.get<number>(key)??0;if(spent>=credential.dailyCap){messages.push('Daily PDL record cap reached.');stopped=true; break;}
      await kvs.set(key,spent+1,{ttl:{value:2,unit:'DAYS'}});attempted++;
      try{
        const contact=await readPdlPerson(credential.token,company,roles,asOf,fetch,message=>messages.push(`${company.name}: ${message}`));
        const activeCredential = await kvs.getSecret<{token:string}>(`${prefix}:credential`);
        if(activeCredential?.token !== credential.token) { messages.push('PDL connection changed; results were discarded.'); stopped=true; break; }
        if(contact)await changeWorkspace(context,latest=>{
          const target=latest.companies.find(c=>c.companyId===company.companyId);
          if(!target || !latest.discovery?.connected || latest.discovery.enabled===false || JSON.stringify(buyerRoles(latest))!==JSON.stringify(roles) || JSON.stringify(personQuery(target,roles))!==JSON.stringify(personQuery(company,roles)))return latest;
          enriched++;return applyPerson(latest,contact);
        });
      }catch(error){if(error instanceof PdlRequestError) retryAfterMs=retryDelay(error.status,error.retryHeader??null);
        if(error instanceof PdlRequestError && [400,401,403,429].includes(error.status))await kvs.set(key,spent,{ttl:{value:2,unit:'DAYS'}});messages.push(error instanceof Error?error.message:'PDL person search failed.');stopped=true; break;}
    }
    return {retryAfterMs,attempted,enriched,stopped,details:messages,state:await readWorkspace(context),message:`Found matching buyers for ${enriched} of ${attempted} searched companies. ${messages.join(' ')} Missing fields remain blank; provider contact details are unverified.`};
  }finally{if(await kvs.get(lock)===lease)await kvs.delete(lock);}
}
