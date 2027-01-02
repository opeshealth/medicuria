"use client";
/** Every list the signed-in job may print, by department. One list opens its page; several ticked lists, a whole department or all institutional lists print as one job. */
import {useContext,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {Building2,ListChecks,Printer,X} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {ViewerAccess} from "../../lib/app-shell/viewer-access";
import {showTime} from "../../lib/facility-profile";
import {printDocument} from "../print/PrintPreview";
import {togetherPaper} from "./paper";
import {GROUPS,isInstitutional} from "./registry";
import {readTogether,referenceOf,type Wanted} from "./together";
import type {PrintList} from "./types";
import "./print-lists.css";
const T={en:{title:"Print lists",say:"Every list prints on the hospital's letterhead, with its reference, page numbers and QR code.",find:"Find a list",none:"No list matches.",
  many:"Print several lists together",manySay:"Tick the lists below. They print as one job: a cover with the lines of each list, then each list from a new page.",all:"All institutional lists",group:"Tick all",ungroup:"Untick all",clear:"Untick everything",
  check:"Verification copy",checkSay:"Adds a square to tick and room to write the correction on every line, and boxes to sign.",pick:"Print together: ",print:"Print the ticked lists",stop:"Stop",
  step:(n:number,of:number,title:string)=>"Reading list "+n+" of "+of+": "+title+"…",laying:"Preparing the pages…"},
 fr:{title:"Listes à imprimer",say:"Chaque liste s’imprime sur le papier à en-tête de l’hôpital, avec sa référence, ses numéros de page et son code QR.",find:"Chercher une liste",none:"Aucune liste ne correspond.",
  many:"Imprimer plusieurs listes ensemble",manySay:"Cochez les listes ci-dessous. Elles s’impriment en une fois : une page de garde avec le nombre de lignes de chaque liste, puis chaque liste sur une nouvelle page.",all:"Toutes les listes institutionnelles",group:"Tout cocher",ungroup:"Tout décocher",clear:"Décocher tout",
  check:"Exemplaire de vérification",checkSay:"Ajoute à chaque ligne une case à cocher et la place d’écrire la correction, et les cadres à signer.",pick:"Imprimer ensemble : ",print:"Imprimer les listes cochées",stop:"Arrêter",
  step:(n:number,of:number,title:string)=>"Lecture de la liste "+n+" sur "+of+" : "+title+"…",laying:"Préparation des pages…"}};
const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** All printable lists by group. A list the viewer may not read is not shown; among the institutional lists it is still named on the cover. */
export function PrintListsHome(){
 const [shell]=useShellLanguage(),lang=shell==="fr"?"fr":"en",i=lang==="fr"?1:0,t=T[lang];
 const access=useContext(ViewerAccess),[q,setQ]=useState(""),[ticked,setTicked]=useState<ReadonlySet<string>>(new Set()),[check,setCheck]=useState(false),[busy,setBusy]=useState("");
 const stop=useRef<AbortController|null>(null);
 useEffect(()=>()=>stop.current?.abort(),[]);
 const refusal=(l:PrintList):Wanted["refused"]=>l.module&&access?.[l.module]==="off"?"off":l.module&&access?.[l.module]==="role"||l.read&&access?.["read."+l.read]==="role"?"forbidden":undefined;
 const shown=GROUPS.map(g=>({...g,lists:g.lists.filter(l=>!refusal(l)&&plain(l.title[i]+" "+l.say[i]+" "+g.title[i]).includes(plain(q.trim())))})).filter(g=>g.lists.length);
 const tick=(ids:string[],on:boolean)=>setTicked(old=>{const next=new Set(old);for(const id of ids)if(on)next.add(id);else next.delete(id);return next;});
 const print=async()=>{
  const wanted=GROUPS.flatMap(g=>g.lists.filter(l=>ticked.has(l.id)).map((def):Wanted=>({def,group:g.title[i],refused:refusal(def)}))),at=new Date(),own=new AbortController();
  if(!wanted.length||busy)return;
  stop.current=own;
  const parts=await readTogether(wanted,{lang,signal:own.signal,at,onStep:(n,title)=>setBusy(t.step(n,wanted.length,title))});
  if(!own.signal.aborted){setBusy(t.laying);printDocument(togetherPaper({parts,reference:referenceOf("LISTS",at),date:showTime(at.toISOString(),{zone:true}),lang,check}),lang);}
  setBusy("");
 };
 return <div className="pl-page" data-print-lists-home="">
  <div className="pl-top"><div><h1>{t.title}</h1><p>{t.say}</p></div></div>
  <section className="pl-many" aria-labelledby="pl-many"><h2 id="pl-many">{t.many}</h2><p>{t.manySay}</p>
   <label className="pl-verify"><input type="checkbox" checked={check} disabled={!!busy} onChange={e=>setCheck(e.target.checked)}/><span><b>{t.check}</b>{t.checkSay}</span></label>
   <div className="pl-acts"><button type="button" className="pl-btn" disabled={!!busy} onClick={()=>tick(GROUPS.flatMap(g=>g.lists.filter(isInstitutional).map(l=>l.id)),true)}><Building2 aria-hidden="true"/>{t.all}</button>
    <button type="button" className="pl-btn" disabled={!!busy||!ticked.size} onClick={()=>setTicked(new Set())}><X aria-hidden="true"/>{t.clear}</button>
    {busy?<button type="button" className="pl-btn" onClick={()=>stop.current?.abort()}><X aria-hidden="true"/>{t.stop}</button>
     :<button type="button" className="pl-btn pl-main" data-print-together="" disabled={!ticked.size} aria-haspopup="dialog" onClick={()=>void print()}><Printer aria-hidden="true"/>{t.print} ({ticked.size})</button>}</div>
   <p role="status" className="pl-step">{busy}</p></section>
  <div className="pl-choices"><label>{t.find}<input type="search" value={q} onChange={e=>setQ(e.target.value)}/></label></div>
  {!shown.length&&<p className="pl-said" role="status">{t.none}</p>}
  {shown.map(g=>{const G=g.icon,ids=g.lists.map(l=>l.id),all=ids.every(id=>ticked.has(id));return <section key={g.id} className="pl-group" aria-labelledby={"pl-"+g.id}><div className="pl-head"><h2 id={"pl-"+g.id}><G aria-hidden="true"/>{g.title[i]}</h2>
    <button type="button" className="pl-btn" disabled={!!busy} aria-describedby={"pl-"+g.id} onClick={()=>tick(ids,!all)}><ListChecks aria-hidden="true"/>{all?t.ungroup:t.group}</button></div>
   <ul className="pl-cards">{g.lists.map(l=>{const I=l.icon;return <li key={l.id}><label className="pl-pick"><input type="checkbox" aria-label={t.pick+l.title[i]} checked={ticked.has(l.id)} disabled={!!busy} onChange={e=>tick([l.id],e.target.checked)}/></label>
    <Link prefetch={false} className="pl-card" href={"/workforce/print-lists/"+l.id}><I aria-hidden="true"/><b>{l.title[i]}</b><span>{l.say[i]}</span></Link></li>;})}</ul></section>;})}
 </div>;
}
