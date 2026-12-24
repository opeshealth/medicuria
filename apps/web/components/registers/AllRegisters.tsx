"use client";
/** /workforce/registers: every register of the hospital by department, with a search box. It only leads to the pages; it reads nothing itself. */
import Link from "next/link";
import {useState} from "react";
import {Accessibility,Activity,Ambulance,ArrowLeftRight,ArrowRightLeft,Award,Baby,BadgeCheck,Banknote,BookOpen,Building2,CalendarClock,CalendarDays,Car,ChartColumn,ChefHat,CircleCheck,ClipboardList,Clock,CloudOff,
 DoorOpen,Droplet,FileCheck,FileText,Fingerprint,Gavel,GraduationCap,Hand,HeartHandshake,HeartPulse,History,Inbox,LayoutGrid,Link2,LogOut,MonitorSmartphone,PackageCheck,Pill,Radar,Ribbon,Route,Scissors,Search,Send,
 Share2,ShieldAlert,ShieldCheck,Smile,Stethoscope,Tags,Trash2,TriangleAlert,Truck,Umbrella,UserPlus,Users,Utensils,Wrench,type LucideIcon} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {GROUPS,REGISTERS,find} from "../../lib/registers/all-registers";
import {Dw,DwCard,DwHead,Msg} from "../hospital-areas/drawn";
import css from "./all-registers.module.css";

export const ICONS:Record<string,LucideIcon>={Accessibility,Activity,Ambulance,ArrowLeftRight,ArrowRightLeft,Award,Baby,BadgeCheck,Banknote,BookOpen,Building2,CalendarClock,CalendarDays,Car,ChartColumn,ChefHat,CircleCheck,
 ClipboardList,Clock,CloudOff,DoorOpen,Droplet,FileCheck,FileText,Fingerprint,Gavel,GraduationCap,Hand,HeartHandshake,HeartPulse,History,Inbox,Link2,LogOut,MonitorSmartphone,PackageCheck,Pill,Radar,Ribbon,Route,Scissors,Search,
 Send,Share2,ShieldAlert,ShieldCheck,Smile,Stethoscope,Tags,Trash2,TriangleAlert,Truck,Umbrella,UserPlus,Users,Utensils,Wrench};
const T={
 en:{title:"All registers",sub:"Every register of the hospital, by department.",search:"Search a register",name:"Register",about:"What it holds",open:"Open",none:"No register matches your search.",
  empty:"No register can be opened now. Try again later or ask your administrator."},
 fr:{title:"Tous les registres",sub:"Tous les registres de l’hôpital, par service.",search:"Chercher un registre",name:"Registre",about:"Contenu",open:"Ouvrir",none:"Aucun registre ne correspond à la recherche.",
  empty:"Aucun registre ne peut être ouvert pour le moment. Réessayez plus tard ou adressez-vous à votre administrateur."}
} as const;

/** `open` holds the addresses the server found open for this person. */
export function AllRegisters({open}:{open:readonly string[]}){
 const [shell]=useShellLanguage(),lang=shell==="fr"?"fr":"en",i=lang==="fr"?1:0,t=T[lang];
 const [typed,setTyped]=useState("");
 const found=find(REGISTERS.filter(x=>open.includes(x.href)),typed,lang);
 return <div lang={lang}><Dw>
  <DwHead icon={LayoutGrid} title={t.title} sub={t.sub}/>
  {open.length>0&&<div className="cx-bar fil"><label className={"cx-search "+css.search}><Search aria-hidden="true"/><input type="search" value={typed} onChange={e=>setTyped(e.target.value)} placeholder={t.search} aria-label={t.search}/></label>
   <span className="cx-count" role="status">{found.length} / {open.length}</span></div>}
  {found.length===0&&<Msg kind="empty" message={open.length?t.none:t.empty}/>}
  {GROUPS.map(g=>{
   const rows=found.filter(x=>x.group===g.id);
   if(!rows.length)return null;
   return <DwCard key={g.id} title={g.name[i]} icon={ICONS[g.icon]}><div className="cx-tb"><table className={"list-rows "+css.rows}><caption className="visually-hidden">{g.name[i]}</caption>
    <thead><tr><th scope="col">{t.name}</th><th scope="col">{t.about}</th><th scope="col"><span className="visually-hidden">{t.open}</span></th></tr></thead>
    <tbody>{rows.map(x=>{const Icon=ICONS[x.icon];return <tr key={x.href}>
     <td data-l={t.name}><div><b><Icon aria-hidden="true"/> {x.name[i]}</b></div></td>
     <td data-l={t.about}><div>{x.line[i]}</div></td>
     <td><div><Link className="button-secondary b" href={x.href} aria-label={t.open+": "+x.name[i]}>{t.open}</Link></div></td></tr>;})}</tbody></table></div></DwCard>;
  })}
 </Dw></div>;
}
