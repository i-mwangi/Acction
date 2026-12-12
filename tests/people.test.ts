import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buyerRoles,personQuery,personContact,readPdlPerson,applyPerson } from '../src/app/people';
import { emptyWorkspace } from '../src/data/workspace';
import type { Company } from '../src/engine/types';
const company:Company={companyId:'company-1',name:'Food Works',vertical:'Manufacturing',isSampleData:false,domain:'foodworks.com'};
const roles=['plant manager'];
const record={id:'buyer1',full_name:'Alex Buyer',job_title:'Senior Plant Manager',job_company_website:'foodworks.com',linkedin_url:'linkedin.com/in/alex-buyer',work_email:'alex@foodworks.com',mobile_phone:'+12025550123'};
test('person query requires a hard employer anchor and real confirmed roles',()=>{
 assert.throws(()=>personQuery({...company,domain:undefined},roles),/domain/);
 assert.throws(()=>personQuery({...company,isSampleData:true},roles),/Sample/);
 assert.throws(()=>buyerRoles(emptyWorkspace()),/buyer roles/);
 assert.deepEqual((personQuery(company,roles).bool.must[0] as any).bool.should,[{term:{job_company_website:'foodworks.com'}}]);
 const anchored={...company,enrichmentSource:{provider:'People Data Labs',recordId:'pdl-id',retrievedAt:'2026-12-11'}};
 assert.equal((personQuery(anchored,roles).bool.must[0] as any).bool.should.length,2);
});
test('person mapping rejects wrong employers and roles, maps only returned business fields',()=>{
 assert.equal(personContact({...record,job_company_website:'other.com'},company,roles,'2026-12-11'),undefined);
 assert.equal(personContact({...record,job_title:'Accountant'},company,roles,'2026-12-11'),undefined);
 const contact=personContact(record,company,roles,'2026-12-11')!;
 assert.equal(contact.email,'alex@foodworks.com');assert.equal(contact.phone,'+12025550123');assert.equal(contact.linkedin,'https://linkedin.com/in/alex-buyer');assert.equal(contact.emailVerified,false);assert.equal(contact.phoneVerified,false);
 const partial=personContact({...record,work_email:null,mobile_phone:null,linkedin_url:'javascript:alert(1)',personal_emails:['private@example.com']},company,roles,'2026-12-11')!;
 assert.equal(partial.email,'');assert.equal(partial.phone,undefined);assert.equal(partial.linkedin,undefined);
});
test('person reader uses fixed authenticated endpoint and bounded result size; rejects malformed results and plan errors',async()=>{
 const contact=await readPdlPerson('test-key',company,roles,'2026-12-11',async(url,init)=>{const parsed=new URL(url);assert.equal(parsed.origin+parsed.pathname,'https://api.peopledatalabs.com/v5/person/search');assert.equal(parsed.searchParams.get('size'),'1');assert.ok(JSON.parse(parsed.searchParams.get('query')!).query);assert.equal(init.headers['X-Api-Key'],'test-key');return {ok:true,status:200,json:async()=>({data:[record]})};});assert.equal(contact?.name,'Alex Buyer');
 await assert.rejects(readPdlPerson('test-key',company,roles,'2026-12-11',async()=>({ok:false,status:403,json:async()=>({})})),/Person Search/);
 await assert.rejects(readPdlPerson('test-key',company,roles,'2026-12-11',async()=>({ok:true,status:200,json:async()=>({data:[record,record]})})),/Unexpected/);
});
test('applying person data preserves CRM contacts, verified details, warm paths and is idempotent',()=>{
 const contact=personContact(record,company,roles,'2026-12-11')!;
 let state={...emptyWorkspace(),companies:[company]};
 state=applyPerson(state,contact);state=applyPerson(state,contact);assert.equal(state.contacts.length,1);assert.equal(state.signals.length,0);
 state.contacts[0]={...contact,contactId:'hubspot:1',emailVerified:true,warmPaths:[{connectorName:'Sam',relationship:'Project',strength:'Direct',isSampleData:false}]};
 state=applyPerson(state,{...contact,phone:'+12025550124'});assert.equal(state.contacts[0].contactId,'hubspot:1');assert.equal(state.contacts[0].emailVerified,true);assert.equal(state.contacts[0].warmPaths?.length,1);
});

import { buyerBatches } from '../src/app/autoBuyers';
test('automatic lookups batch the requested 12 only and skip duplicate, sample, unanchored and previously enriched accounts',()=>{
 const accounts=Array.from({length:13},(_,i)=>({...company,companyId:String(i),contacts:[]}));
 const ids=accounts.slice(0,12).map(c=>c.companyId);
 assert.deepEqual(buyerBatches([...ids,'0'],accounts,roles).map(batch=>batch.length),[3,3,3,3]);
 assert.deepEqual(buyerBatches(ids,accounts,roles).flat(),ids);
 assert.deepEqual(buyerBatches(ids,accounts,[]),[]);
 assert.deepEqual(buyerBatches(ids,[{...accounts[0],isSampleData:true},{...accounts[1],domain:undefined},{...accounts[2],contacts:[personContact(record,accounts[2],roles,'2026-12-12')!]}],roles),[]);
});

import { runBuyerBatch, retryDelay } from '../src/app/autoBuyers';
test('expanded titles use the same employer and role checks in search and import',()=>{
 const titles=['Factory Manager','Site Manager','Manufacturing Manager','Operations Director','Head of Operations','COO','Vice President of Manufacturing'];
 const targets=[...roles,'Director of Operations','VP of Operations'];
 for(const job_title of titles){
   assert.ok(JSON.stringify(personQuery(company,targets)).includes(job_title.toLowerCase()));
   assert.ok(personContact({...record,job_title},company,targets,'2026-12-12'));
   assert.equal(personContact({...record,job_title,job_company_website:'other.com'},company,targets,'2026-12-12'),undefined);
 }
 assert.equal(personContact({...record,job_title:'COO'},company,roles,'2026-12-12'),undefined);
});
test('retry once after throttling, without searching completed companies again',async()=>{
 const calls:string[][]=[], waits:number[]=[];
 const result=await runBuyerBatch(['a','b','c'],async ids=>{
   calls.push(ids);
   return {attempted:2,stopped:true,retryAfterMs:retryDelay(429,'70')};
 },()=>{},async ms=>{waits.push(ms)});
 assert.deepEqual(calls,[['a','b','c'],['b','c']]);
 assert.deepEqual(waits,[70000]);assert.ok(result.stopped);
 assert.equal(retryDelay(429,'300'),undefined);
 for(const code of [400,401,403,404])assert.equal(retryDelay(code,null),undefined);
});
test('transient provider error recovers and cap stops are never retried',async()=>{
 let count=0;
 const result=await runBuyerBatch(['a'],async()=>({attempted:1,stopped:++count===1,retryAfterMs:retryDelay(503,null)}),()=>{},async ms=>assert.equal(ms,3000));
 assert.equal(result.stopped,false);
 await runBuyerBatch(['a'],async()=>({attempted:0,stopped:true}),()=>{},async()=>assert.fail());
});
