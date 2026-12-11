import React, { useState } from 'react';
import { publicCompanyUrl } from '../engine/companyProfile';
export function CompanyLogo({ name, website, sample }: { name:string; website?:string; sample:boolean }) {
  const [failed,setFailed]=useState(false);
  const url=publicCompanyUrl(website);
  const domain=url ? new URL(url).hostname : '';
  const valid=domain && !sample && !/\.(example|test|invalid|localhost)$/.test(domain) && !/^[\d.:]+$/.test(domain);
  return <span className="company-table-avatar">{valid && !failed ? <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`} alt={`${name} website icon`} referrerPolicy="no-referrer" loading="lazy" onError={()=>setFailed(true)}/> : name.split(' ').slice(0,2).map(p=>p[0]).join('')}</span>;
}
