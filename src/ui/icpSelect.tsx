import React, { useEffect, useId, useRef, useState } from 'react';
import { verticals } from '../engine/types';
import './icpSelect.css';
const options = ['Primary ICP', ...verticals];
export function IcpSelect({ value, onChange }: { value:string; onChange:(value:string)=>void }) {
  const [open,setOpen]=useState(false),[active,setActive]=useState(0);
  const id=useId(),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  const show=()=>{setActive(Math.max(0,options.indexOf(value)));setOpen(true);};
  const choose=(index:number)=>{onChange(options[index]);setOpen(false);trigger.current?.focus();};
  useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
  useEffect(()=>{if(open)root.current?.querySelector(`#${CSS.escape(id)}-option-${active}`)?.scrollIntoView({block:'nearest'});},[active,open,id]);
  return <div className="icp-select" ref={root} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setOpen(false);}}>
    <button ref={trigger} type="button" role="combobox" aria-label="Primary ICP" aria-haspopup="listbox" aria-expanded={open} aria-controls={open?id:undefined} aria-activedescendant={open?`${id}-option-${active}`:undefined} className="icp-select-trigger" onClick={()=>open?setOpen(false):show()} onKeyDown={event=>{
      if(event.key==='Escape'){if(open){event.preventDefault();event.stopPropagation();setOpen(false);}return;}
      if(event.key==='Tab'){setOpen(false);return;}
      if(['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(event.key)){
        event.preventDefault();if(!open){show();return;}
        if(event.key==='Enter'||event.key===' '){choose(active);return;}
        setActive(index=>event.key==='Home'?0:event.key==='End'?options.length-1:(index+(event.key==='ArrowDown'?1:-1)+options.length)%options.length);
      }
    }}><span>{value}</span><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>
    {open&&<div className="icp-select-popup"><div className="icp-select-heading">Select ICP</div><div role="listbox" id={id} aria-label="ICP options">{options.map((option,index)=><div key={option} id={`${id}-option-${index}`} role="option" aria-selected={value===option} className={`icp-select-option ${index===active?'active':''}`} onPointerMove={()=>setActive(index)} onMouseDown={event=>event.preventDefault()} onClick={()=>choose(index)}><span>{option}</span>{value===option&&<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m4 10 4 4 8-9"/></svg>}</div>)}</div></div>}
  </div>;
}
