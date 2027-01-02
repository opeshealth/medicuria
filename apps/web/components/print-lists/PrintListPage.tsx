"use client";
/** One printable list: its choices, its lines, Print (the one print preview) and the Excel file. The rows are read again with every choice; nothing is kept. */
import {useEffect,useState} from "react";
import Link from "next/link";
import {ArrowLeft,Download,Printer,RotateCcw} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityToday,showTime} from "../../lib/facility-profile";
import {csvOf,separatorFor} from "../../lib/list-output";
import {printDocument} from "../print/PrintPreview";
import {PrintSheet} from "./PrintSheet";
import {cellText,countRows,listPaper} from "./paper";
import type {ReadProblem} from "./read";
import {READ_PROBLEMS,problemOf,readCurrencyNames,referenceOf} from "./together";
import {findList} from "./registry";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import type {Lang,Option,Sheet} from "./types";
import "./print-lists.css";

const T={
 en:{back:"All printable lists",print:"Print",excel:"Export for Excel",reading:"Reading the list…",again:"Try again",none:"This list does not exist.",rows:"lines",find:"Find in this list",findHint:"Name, code, number…",part:"Show",all:"Everything",only:"Only shown",nothing:"No line matches. Clear the search to see the whole list.",
  check:"Verification copy",checkSay:"Adds a square to tick and room to write the correction on every line, and boxes to sign at the end."},
 fr:{back:"Toutes les listes à imprimer",print:"Imprimer",excel:"Exporter pour Excel",reading:"Lecture de la liste…",again:"Réessayer",none:"Cette liste n’existe pas.",rows:"lignes",find:"Chercher dans cette liste",findHint:"Nom, code, numéro…",part:"Afficher",all:"Tout",only:"Affiché seulement",nothing:"Aucune ligne ne correspond. Effacez la recherche pour voir toute la liste.",
  check:"Exemplaire de vérification",checkSay:"Ajoute à chaque ligne une case à cocher et la place d’écrire la correction, et à la fin les cadres à signer."},
};
const plain=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const groupsHave=(s:Sheet,g:string)=>s.sections.some(x=>x.title===g);
/** The lines a person asked for: one group, every word looked for. The paper then says what it was narrowed to, so a part never passes for the whole. */
function narrowed(sheet:Sheet,part:string,find:string,only:string):Sheet{
 const words=plain(find).split(/\s+/).filter(Boolean);if(!part&&!words.length)return sheet;
 const sections=sheet.sections.filter(s=>!part||s.title===part).map(s=>({...s,rows:words.length?s.rows.filter(r=>{const line=plain(r.map(c=>cellText(c)).join(" "));return words.every(w=>line.includes(w));}):s.rows})).filter(s=>s.rows.length);
 return {...sheet,sections,facts:[...(sheet.facts??[]),[only,[part,find.trim()&&"“"+find.trim()+"”"].filter(Boolean).join(" · ")]]};
}
/** One printable list: its choices (day, month, ward and so on), the rows read for them, and print or download. */
export function PrintListPage({id}:{id:string}){
 const [shell]=useShellLanguage(),lang:Lang=shell==="fr"?"fr":"en",t=T[lang],i=lang==="fr"?1:0;
 const def=findList(id);
 const [picked,setPicked]=useState<Record<string,string>>(()=>Object.fromEntries((def?.params??[]).filter(p=>p.kind!=="choice").map(p=>[p.key,p.kind==="month"?facilityToday().slice(0,7):facilityToday()])));
 // A list opened from another page starts with what was chosen there; it waits for it, so that it is not read twice.
 const [carried,setCarried]=useState(!def?.carries);
 useEffect(()=>{if(!def?.carries)return;const asked=new URLSearchParams(fullAddress().search);
  setPicked(old=>({...old,...Object.fromEntries(def.carries!.flatMap(k=>{const v=asked.get(k);return v&&v.length<=80?[[k,v]]:[];}))}));setCarried(true);},[def]);
 const [options,setOptions]=useState<Record<string,Option[]>>({});
 const [read,setRead]=useState<{sheet?:Sheet;problem?:ReadProblem}>({}),[turn,setTurn]=useState(0),[find,setFind]=useState(""),[part,setPart]=useState(""),[check,setCheck]=useState(false);
 // The choices first: the first one of each is taken, then the list is read.
 useEffect(()=>{if(!def)return;const stop=new AbortController();
  void Promise.all((def.params??[]).filter(p=>p.kind==="choice").map(async p=>[p.key,await p.options?.({lang,signal:stop.signal})??[]] as const)).then(all=>{
   if(stop.signal.aborted)return;setOptions(Object.fromEntries(all));
   setPicked(old=>({...old,...Object.fromEntries(all.filter(([k,o])=>!o.some(x=>x.value===old[k])).map(([k,o])=>[k,o[0]?.value??""]))}));
  }).catch(e=>{if(!stop.signal.aborted)setRead({problem:problemOf(e)});});
  return()=>stop.abort();},[def,lang,turn]);
 const ready=!!def&&carried&&(def.params??[]).every(p=>p.key in picked),key=JSON.stringify(picked);
 useEffect(()=>{if(!def||!ready)return;const stop=new AbortController();setRead({});
  void readCurrencyNames(stop.signal).then(()=>def.load({lang,param:JSON.parse(key) as Record<string,string>,signal:stop.signal})).then(sheet=>{if(!stop.signal.aborted)setRead({sheet});})
   .catch(e=>{if(!stop.signal.aborted)setRead({problem:problemOf(e)});});
  return()=>stop.abort();},[def,ready,key,lang,turn]);
 const title=def?.title[i]??"";
 if(!def)return <main className="pl-page"><p className="pl-said" role="alert">{t.none}</p><Link className="pl-btn" href="/workforce/print-lists"><ArrowLeft aria-hidden="true"/>{t.back}</Link></main>;
 const {problem}=read,whole=read.sheet,sheet=whole&&narrowed(whole,groupsHave(whole,part)?part:"",find,t.only),groups=[...new Set((whole?.sections??[]).filter(x=>x.title&&x.rows.length).map(x=>x.title!))];
 const chosen=(def.params??[]).map(p=>options[p.key]?.find(o=>o.value===picked[p.key])?.label??picked[p.key]).filter(Boolean).join(" · ");
 const save=()=>{if(!sheet)return;const many=sheet.sections.some(s=>s.title);
  const rows=sheet.sections.flatMap(s=>s.rows.map(r=>[...(many?[s.title??""]:[]),...sheet.cols.map((_,k)=>{const x=cellText(r[k]);return x==="–"?"":x;}),...(sheet.inFile??[]).map(([,v])=>v)]));
  const url=URL.createObjectURL(new Blob([csvOf([...(many?[lang==="fr"?"Groupe":"Group"]:[]),...sheet.cols.map(c=>c.label[i]),...(sheet.inFile??[]).map(([k])=>k[i])],rows,separatorFor(lang))],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=def.id+"-"+facilityToday()+".csv";a.click();URL.revokeObjectURL(url);};
 // The reference is of the moment it is printed: each paper has its own.
 const print=()=>{if(!sheet)return;const at=new Date();printDocument(listPaper({sheet,title,id:def.id,reference:referenceOf(def.ref,at),date:showTime(at.toISOString(),{zone:true}),lang,landscape:def.landscape,signs:def.signs,check}),lang,{onExport:countRows(sheet)?save:undefined});};
 return <div className="pl-page" data-print-list={def.id} data-state={sheet?"ready":problem??"reading"}>
  <div className="pl-top"><div><h1>{title}</h1><p>{def.say[i]}{sheet?" · "+countRows(sheet)+" "+t.rows:""}{chosen&&sheet?" · "+chosen:""}</p></div>
   <div className="pl-acts"><Link className="pl-btn" href="/workforce/print-lists"><ArrowLeft aria-hidden="true"/>{t.back}</Link>
    <button type="button" className="pl-btn" disabled={!sheet||!countRows(sheet)} onClick={save}><Download aria-hidden="true"/>{t.excel}</button>
    <button type="button" className="pl-btn pl-main" disabled={!sheet||(!countRows(sheet)&&!!whole&&countRows(whole)>0)} aria-haspopup="dialog" onClick={print}><Printer aria-hidden="true"/>{t.print}</button></div></div>
  {!!def.params?.length&&<div className="pl-choices">{def.params.map(p=><label key={p.key}>{p.label[i]}{p.kind==="choice"
   ?<select value={picked[p.key]??""} disabled={!options[p.key]?.length} onChange={e=>setPicked(o=>({...o,[p.key]:e.target.value}))}>{(options[p.key]??[]).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
   :<input type={p.kind} value={picked[p.key]??""} onChange={e=>{const v=e.target.value;if(v)setPicked(o=>({...o,[p.key]:v}));}}/>}</label>)}</div>}
  {!!whole&&countRows(whole)>0&&<div className="pl-choices" data-print-filter=""><label>{t.find}<input type="search" value={find} placeholder={t.findHint} onChange={e=>setFind(e.target.value)}/></label>
   {groups.length>1&&<label>{t.part}<select value={groups.includes(part)?part:""} onChange={e=>setPart(e.target.value)}><option value="">{t.all}</option>{groups.map(g=><option key={g} value={g}>{g}</option>)}</select></label>}</div>}
  {!!sheet&&<label className="pl-verify"><input type="checkbox" checked={check} onChange={e=>setCheck(e.target.checked)}/><span><b>{t.check}</b>{t.checkSay}</span></label>}
  {problem?<div className="pl-said" role="alert"><p>{READ_PROBLEMS[lang][problem]}</p><button type="button" className="pl-btn" onClick={()=>{setRead({});setTurn(n=>n+1);}}><RotateCcw aria-hidden="true"/>{t.again}</button></div>
  :!sheet?<p className="pl-said" role="status">{t.reading}</p>
  :!!whole&&countRows(whole)>0&&!countRows(sheet)?<p className="pl-said" role="status">{t.nothing}</p>
  :<div className="pl-stage" tabIndex={0} role="region" aria-label={title}><div className="pl-sheet" lang={lang}><PrintSheet sheet={sheet} lang={lang} icon={def.icon}/></div></div>}
 </div>;
}
