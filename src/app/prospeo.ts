import type { Company, Contact } from '../engine/types';
import { publicCompanyUrl } from '../engine/companyProfile';
import { matchesRole } from './buyerRoles';

function domain(value: unknown) {
  const url = publicCompanyUrl(value);
  return url && new URL(url).hostname.toLowerCase().replace(/^www\./,'');
}
export function fallbackTarget(company: Company, buyer: Contact | undefined, roles:string[], mobile:boolean) {
  const website = domain(company.website ?? company.domain);
  if (!website || company.isSampleData || !buyer || buyer.isSampleData || buyer.companyId !== company.companyId ||
      !matchesRole(buyer.title,roles) || !/\S+\s+\S+/.test(buyer.name.trim())) return;
  if (buyer.email && buyer.linkedin && (!mobile || buyer.phone)) return;
  return {data:{full_name:buyer.name,company_website:website},enrich_mobile:mobile && !buyer.phone};
}
type Result = {
  error?:boolean; company?:{domain?:string;website?:string};
  person?:{full_name?:string;linkedin_url?:string;current_job_title?:string;
    email?:{email?:string;revealed?:boolean;status?:string};mobile?:{mobile?:string;revealed?:boolean}};
};
const normalize=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ');
export function fillMissing(buyer:Contact, target:NonNullable<ReturnType<typeof fallbackTarget>>, roles:string[], result:Result) {
  const p=result?.person;
  if (result?.error || !p || typeof p.full_name!=='string' || normalize(p.full_name)!==normalize(buyer.name) ||
      typeof p.current_job_title!=='string' || !matchesRole(p.current_job_title,roles) ||
      ![result.company?.domain,result.company?.website].some(v=>domain(v)===target.data.company_website)) return buyer;
  const link=p.linkedin_url;
  const validLink=typeof link==='string' && /^https:\/\/(www\.)?linkedin\.com\/in\/[\w%-]+\/?$/i.test(link);
  if (buyer.linkedin && validLink && new URL(link).pathname.replace(/\/$/,'')!==new URL(buyer.linkedin,'https://linkedin.com').pathname.replace(/\/$/,'')) return buyer;
  const next={...buyer};
  if (!buyer.linkedin && validLink) next.linkedin=link;
  const email=p.email?.email;
  if (!buyer.email && p.email?.revealed && p.email.status==='VERIFIED' && typeof email==='string' &&
      /^[^\s*@]+@[^\s*@]+$/.test(email) && email.split('@')[1].toLowerCase()===target.data.company_website) {
    next.email=email; next.emailVerified=false;
  }
  const phone=p.mobile?.mobile;
  if (!buyer.phone && target.enrich_mobile && p.mobile?.revealed && typeof phone==='string' && /^\+\d{7,15}$/.test(phone.replace(/[ ().-]/g,''))) {
    next.phone=phone; next.phoneVerified=false;
  }
  return next;
}
