import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fallbackTarget,fillMissing} from '../src/app/prospeo';
import type {Company,Contact} from '../src/engine/types';

const company:Company={companyId:'c',vertical:'Manufacturing',name:'Food Works',domain:'foodworks.com',isSampleData:false};
const buyer:Contact={companyId:'c',contactId:'1',name:'Alex Buyer',title:'Site Manager',isSampleData:false,email:'',emailVerified:false,phoneVerified:false};
const roles=['Plant Manager'];
const target=fallbackTarget(company,buyer,roles,false)!;
const person={full_name:'alex buyer',current_job_title:'site manager',linkedin_url:'https://www.linkedin.com/in/alex-buyer',
  email:{revealed:true,status:'VERIFIED',email:'alex@foodworks.com'},mobile:{revealed:true,mobile:'+1 202 555 0123'}};
const result={company:{domain:'foodworks.com'},person};

test('Prospeo only sends name and domain for eligible known buyers',()=>{
  assert.deepEqual(target,{data:{full_name:buyer.name,company_website:company.domain},enrich_mobile:false});
  assert.equal(fallbackTarget(company,undefined,roles,false),undefined);
  assert.equal(fallbackTarget({...company,isSampleData:true},buyer,roles,false),undefined);
  assert.equal(fallbackTarget(company,buyer,['Sales Manager'],false),undefined);
});
test('fallback fills missing fields, respects mobile consent and preserves CRM values',()=>{
  const next=fillMissing(buyer,target,roles,result);
  assert.equal(next.email,person.email.email);
  assert.equal(next.linkedin,person.linkedin_url);
  assert.equal(next.phone,undefined);
  assert.equal(fallbackTarget(company,next,roles,false),undefined);
  const opted=fillMissing({...next,email:'crm@foodworks.com'},fallbackTarget(company,next,roles,true)!,roles,result);
  assert.equal(opted.email,'crm@foodworks.com');
  assert.equal(opted.phone,person.mobile.mobile);
});
test('reject mismatched employer, buyer, role, masked and off-domain details',()=>{
  assert.equal(fillMissing(buyer,target,roles,{...result,company:{domain:'other.com'}}),buyer);
  for(const changes of [{full_name:'Someone Else'},{current_job_title:'Accountant'}])
    assert.equal(fillMissing(buyer,target,roles,{...result,person:{...person,...changes}}),buyer);
  for(const email of ['a***@foodworks.com','buyer@other.com'])
    assert.equal(fillMissing(buyer,target,roles,{...result,person:{...person,email:{...person.email,email}}}).email,'');
});
