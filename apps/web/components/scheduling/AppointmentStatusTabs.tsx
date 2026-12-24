"use client";
// Appointment status filters as tabs, each with an icon and a count (UI_RULES 3.2, 4.4). Same look and keyboard model as the kit TabList:
// one tab stop, ArrowLeft/ArrowRight/Home/End move and select. The tabs wrap on narrow screens, so nothing scrolls sideways.
import {useRef,type KeyboardEvent} from "react";
import {Ban,CalendarCheck,CalendarClock,CheckCheck,List,UserCheck,UserX,type LucideIcon} from "lucide-react";
import kit from "../dashboards/kit/kit.module.css";
import {APPOINTMENT_FILTERS,APPOINTMENT_FILTER_LABELS} from "./appointment-status.mjs";

const ICONS:Record<string,LucideIcon>={all:List,upcoming:CalendarClock,confirmed:CalendarCheck,arrived:UserCheck,missed:UserX,cancelled:Ban,completed:CheckCheck};

/** Tabs by appointment state with their numbers; the arrow keys move between them. */
export function AppointmentStatusTabs({idPrefix,lang,label,active,counts,onChange}:{
 idPrefix:string;lang:"en"|"fr";label:string;active:string;counts:Record<string,number>;onChange:(key:string)=>void;
}){
 const refs=useRef<(HTMLButtonElement|null)[]>([]);
 const move=(i:number)=>{const key=APPOINTMENT_FILTERS[i];if(!key)return;onChange(key);refs.current[i]?.focus();};
 const onKeyDown=(e:KeyboardEvent<HTMLButtonElement>,i:number)=>{
  const n=APPOINTMENT_FILTERS.length;
  if(e.key==="ArrowRight"){e.preventDefault();move((i+1)%n);}
  else if(e.key==="ArrowLeft"){e.preventDefault();move((i-1+n)%n);}
  else if(e.key==="Home"){e.preventDefault();move(0);}
  else if(e.key==="End"){e.preventDefault();move(n-1);}
 };
 const labels=APPOINTMENT_FILTER_LABELS[lang] as Record<string,string>;
 return <div role="tablist" aria-label={label} className={kit.tabs}>
  {APPOINTMENT_FILTERS.map((key,i)=>{
   const Icon=ICONS[key]??List,selected=key===active;
   return <button key={key} ref={el=>{refs.current[i]=el;}} type="button" role="tab" id={idPrefix+"-tab-"+key}
    aria-selected={selected} aria-controls={idPrefix+"-panel"} tabIndex={selected?0:-1} data-tab-key={key} className={kit.tab}
    onClick={()=>onChange(key)} onKeyDown={e=>onKeyDown(e,i)}>
    <Icon aria-hidden="true"/><span>{labels[key]}</span><span className={kit.tabCount}>{counts[key]??0}</span>
   </button>;
  })}
 </div>;
}
