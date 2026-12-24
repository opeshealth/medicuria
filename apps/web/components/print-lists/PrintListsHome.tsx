"use client";
/** Every list the signed-in job may print, by department. A list whose module the job is known not to have is left out; the services decide the rest. */
import {useContext,useState} from "react";
import Link from "next/link";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {ViewerAccess} from "../../lib/app-shell/viewer-access";
import {GROUPS} from "./registry";
import "./print-lists.css";
const T={en:{title:"Print lists",say:"Every list prints on the hospital's letterhead, with its reference, page numbers and QR code.",find:"Find a list",none:"No list matches."},
 fr:{title:"Listes à imprimer",say:"Chaque liste s’imprime sur le papier à en-tête de l’hôpital, avec sa référence, ses numéros de page et son code QR.",find:"Chercher une liste",none:"Aucune liste ne correspond."}};
const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** All printable lists by group. A list the viewer may not read is not shown. */
export function PrintListsHome(){
 const [shell]=useShellLanguage(),lang=shell==="fr"?"fr":"en",i=lang==="fr"?1:0,t=T[lang];
 const access=useContext(ViewerAccess),[q,setQ]=useState("");
 const shown=GROUPS.map(g=>({...g,lists:g.lists.filter(l=>!(l.module&&["role","off"].includes(access?.[l.module]??""))&&!(l.read&&access?.["read."+l.read]==="role")&&plain(l.title[i]+" "+l.say[i]+" "+g.title[i]).includes(plain(q.trim())))})).filter(g=>g.lists.length);
 return <div className="pl-page" data-print-lists-home="">
  <div className="pl-top"><div><h1>{t.title}</h1><p>{t.say}</p></div></div>
  <div className="pl-choices"><label>{t.find}<input type="search" value={q} onChange={e=>setQ(e.target.value)}/></label></div>
  {!shown.length&&<p className="pl-said" role="status">{t.none}</p>}
  {shown.map(g=>{const G=g.icon;return <section key={g.id} className="pl-group" aria-labelledby={"pl-"+g.id}><h2 id={"pl-"+g.id}><G aria-hidden="true"/>{g.title[i]}</h2>
   <ul className="pl-cards">{g.lists.map(l=>{const I=l.icon;return <li key={l.id}><Link prefetch={false} className="pl-card" href={"/workforce/print-lists/"+l.id}><I aria-hidden="true"/><b>{l.title[i]}</b><span>{l.say[i]}</span></Link></li>;})}</ul></section>;})}
 </div>;
}
