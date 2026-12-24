"use client";
// What is known about one data breach (an INCIDENT case): when it was found, what and how many, who was told. Entries are only added.
import {useCallback,useEffect,useRef,useState} from "react";
import {Save} from "lucide-react";
import {FacilityDateTimeInput,Field,FormActions,FormError,FormSection,Panel,RequiredNote} from "../dashboards/kit";
import {failureText,type Locale} from "../../lib/privacy/strings";
import {usePrivacyRequest} from "./session-access";

type Entry={entry:number;found_at:string;data_kinds:string;people_count:number|null;authority_told_at:string|null;persons_told_at:string|null;measures:string|null};
const TEXT={
 en:{title:"Data breach record",found:"Found on",kinds:"What information is concerned",people:"Number of people (if known)",authority:"Authority told on",persons:"People concerned told on",
  measures:"What was done",save:"Add to the record",busy:"Saving",missing:"Enter when it was found and what information is concerned. Nobody can be told before it was found.",notYet:"Not yet told",none:"Nothing is recorded yet.",entry:"Entry",failed:"The record could not be read."},
 fr:{title:"Suivi de la violation de données",found:"Découverte le",kinds:"Informations concernées",people:"Nombre de personnes (si connu)",authority:"Autorité informée le",persons:"Personnes concernées informées le",
  measures:"Mesures prises",save:"Ajouter au suivi",busy:"Enregistrement",missing:"Indiquez la date de découverte et les informations concernées. Personne ne peut être informé avant la découverte.",notYet:"Pas encore informé",none:"Rien n’est encore enregistré.",entry:"Entrée",failed:"Le suivi n’a pas pu être lu."}
};
const blank={foundAt:"",dataKinds:"",people:"",authority:"",persons:"",measures:""};
const iso=(v:string)=>v?new Date(v).toISOString():null;

/** What is known of a data breach: when it was found, which data and how many people. Entries are added, never changed. */
export function BreachRecord({caseId,lang,open,when}:{caseId:string;lang:Locale;open:boolean;when:(v?:string|null)=>string}){
 const t=TEXT[lang],call=usePrivacyRequest();
 const [rows,setRows]=useState<Entry[]|null>(null);
 const [form,setForm]=useState(blank);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const shownCase=useRef(caseId);shownCase.current=caseId;
 const load=useCallback(async()=>{
  const r=await call<Entry[]>("GET","cases/"+caseId+"/breach");
  if(shownCase.current!==caseId)return;
  if(r.ok){
   setRows(r.data);const last=r.data[0];
   // The next entry starts from what is already known, so a later step only adds its own date.
   setForm(last?{foundAt:last.found_at,dataKinds:last.data_kinds,people:last.people_count===null?"":String(last.people_count),authority:last.authority_told_at??"",persons:last.persons_told_at??"",measures:last.measures??""}:blank);
  }else setError(TEXT[lang].failed);
 },[call,caseId,lang]);
 useEffect(()=>{setRows(null);setForm(blank);setError(null);void load();},[load]);
 const set=(k:keyof typeof blank)=>(v:string)=>setForm(f=>({...f,[k]:v}));
 const save=async()=>{
  const found=Date.parse(form.foundAt),told=[form.authority,form.persons].filter(Boolean).map(v=>Date.parse(v));
  if(!Number.isFinite(found)||!form.dataKinds.trim()||(form.people!==""&&!/^\d{1,9}$/.test(form.people))||told.some(v=>!(v>=found))){setError(t.missing);return;}
  setBusy(true);setError(null);
  const r=await call("POST","cases/"+caseId+"/breach",{body:{foundAt:iso(form.foundAt),dataKinds:form.dataKinds.trim(),peopleCount:form.people===""?null:Number(form.people),
   authorityToldAt:iso(form.authority),personsToldAt:iso(form.persons),measures:form.measures.trim()||null}});
  setBusy(false);
  if(r.ok)await load();else setError(failureText(lang,r.code));
 };
 return <Panel title={t.title}>
  {rows?.length===0&&<p>{t.none}</p>}
  {rows?.map(r=><dl key={r.entry} aria-label={t.entry+" "+r.entry}>
   <dt>{t.found}</dt><dd>{when(r.found_at)}</dd><dt>{t.kinds}</dt><dd>{r.data_kinds}{r.people_count===null?"":" ("+r.people_count+")"}</dd>
   <dt>{t.authority}</dt><dd>{r.authority_told_at?when(r.authority_told_at):t.notYet}</dd><dt>{t.persons}</dt><dd>{r.persons_told_at?when(r.persons_told_at):t.notYet}</dd>
   {r.measures&&<><dt>{t.measures}</dt><dd>{r.measures}</dd></>}
  </dl>)}
  {open&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.title} columns={2}>
    <Field label={t.found} lang={lang} required><FacilityDateTimeInput mode="iso" required lang={lang} value={form.foundAt} onChange={set("foundAt")}/></Field>
    <Field label={t.people} lang={lang}><input inputMode="numeric" maxLength={9} value={form.people} onChange={e=>set("people")(e.target.value)}/></Field>
    <Field label={t.kinds} lang={lang} required><input maxLength={500} value={form.dataKinds} onChange={e=>set("dataKinds")(e.target.value)}/></Field>
    <Field label={t.measures} lang={lang}><input maxLength={2000} value={form.measures} onChange={e=>set("measures")(e.target.value)}/></Field>
    <Field label={t.authority} lang={lang}><FacilityDateTimeInput mode="iso" lang={lang} value={form.authority} onChange={set("authority")}/></Field>
    <Field label={t.persons} lang={lang}><FacilityDateTimeInput mode="iso" lang={lang} value={form.persons} onChange={set("persons")}/></Field>
   </FormSection>
   <FormActions primary={t.save} busyLabel={t.busy} busy={busy} icon={<Save aria-hidden="true"/>}/>
  </form>}
  <FormError message={error}/>
 </Panel>;
}
