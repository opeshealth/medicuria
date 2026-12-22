"use client";
/**
 * <total-nurse-2> The nurse's "Patient identity profile" (3-nurse.html, menu Patients, second tab = M01-S03), exactly as drawn: the page buttons
 * (Consent, Health record, Emergency access), the head "Patients" with "Patient identity profile · Who the patient is, from registration" and the
 * day chip, the two tabs, then the card "Patient identity profile (n)" with "Search patient or MRN" and "View history", the list tools
 * ("Search this list", "n of t", chips All / Verified / Active) and the list Field | Value | Source | State | Action, then "Showing a–b of n".
 * Same page kit and style sheet as the nurse's Patient search (DoctorPatientsPage role "nurse"), which is the drawn first tab.
 *
 * Reads through the existing registry BFF (the server decides what the role sees): read/{patient} and attributes/{patient}.
 * "More" on a row opens the existing patient-attribute correction panel (PatientAttributesPanel, editable only where
 * canRequestCorrection allows: add a corrected attribute or retire one with a reason, through attributes/{patient}).
 * The patient comes from Patient search's "Open record" (memory hand-over, never the address) or from the card's own search.
 * Phone numbers are never shown in full: "On file" as drawn.
 */
import {PatientAttributesPanel} from "../registry/PatientAttributes";
import {canRequestCorrection} from "../../lib/registry/patient-filter";
import {useCallback,useEffect,useMemo,useState} from "react";
import {Activity,Clock,FolderOpen,History,IdCard,MoreVertical,MousePointerClick,Phone,User,Users} from "lucide-react";
import {bff,csrfHeader} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {stateLabel} from "../../lib/clinical/server-message";
import {recordNumber} from "../../lib/registry/patient-search";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {StateMessage,type StateProps} from "../dashboards/kit";
import {DrawnCard,DrawnHead,ThIcon,drawn} from "../dashboards/doctor/DrawnPage";
import {Dw2Page} from "../dashboards/doctor/Dw2Page";
import {drawnMore} from "../dashboards/doctor/DrawnMore";
import {PageMore} from "../dashboards/doctor/PageMore";
import {GroupTabs,Pill,TodayChip,usePageItems,fill,usePageLang,type Lang,type Tone} from "../dashboards/doctor/pages/PageKit";
import {PATIENT_TABS,PATIENT_TOP} from "../dashboards/doctor/pages/PatientsPage";

type Detail={patientId:string;identityStatus:string;mergedInto:string|null;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;birthInformation:string;
 history:{supersededRevision:number;changeKind:string;reasonCode:string;supersededAt:string}[]};
type Attr={attributeId:string;kind:string;code?:string|null;fields:Record<string,string>};
type Hit={id:string;name:string;mrn:string|null};
type Row={key:string;field:string;icon?:typeof Clock;value:string;source:string;state:"verified"|"active"|"other";stateWord:string;tone:Tone};

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NURSE_TOP=PATIENT_TOP.filter(b=>b.id!=="M01-S02");
export const IDENTITY_TEXT={
 en:{title:"Patients",line:"Patient identity profile · Who the patient is, from registration",tabs:"Patients pages",card:"Patient identity profile",
  searchPatient:"Search patient or MRN",viewHistory:"View history",searchList:"Search this list",ofN:"{a} of {b}",all:"All",verified:"Verified",active:"Active",
  field:"Field",value:"Value",source:"Source",state:"State",action:"Action",showing:"Showing {a}–{b} of {n}",more:"More",moreWhy:"No further action on one identity detail yet.",
  name:"Name",mrn:"MRN",dob:"Date of birth",phone:"Phone",registration:"Registration",hospital:"Hospital",identityCard:"Identity card",stated:"Stated by the patient",patientSrc:"Patient",
  onFile:"On file",notRecorded:"Not recorded",estimated:"about {n} years (estimated)",merged:"Merged",provisional:"Provisional",
  choose:"Open a patient from Patient search, or search for one here.",searching:"Searching…",noHit:"No patient found.",searchFailed:"The search could not be run. Try again.",
  pick:"Open record",loading:"Opening the patient record…",login:"Sign in to open patient records.",denied:"This record is not available to your role.",
  unavailable:"The patient record could not be read. Try again in a moment.",phoneUnread:"Phone could not be read.",
  historyTitle:"Earlier versions of these details",noHistory:"No earlier versions.",none:"No detail matches this search."},
 fr:{title:"Patients",line:"Profil d’identité du patient · Qui est le patient, d’après l’enregistrement",tabs:"Pages des patients",card:"Identité du patient",
  searchPatient:"Nom du patient ou dossier",viewHistory:"Voir l’historique",searchList:"Rechercher dans cette liste",ofN:"{a} sur {b}",all:"Tous",verified:"Vérifié",active:"Actif",
  field:"Champ",value:"Valeur",source:"Source",state:"État",action:"Action",showing:"Affichage de {a} à {b} sur {n}",more:"Plus",moreWhy:"Aucune autre action sur un détail d’identité pour l’instant.",
  name:"Nom",mrn:"N° de dossier",dob:"Date de naissance",phone:"Téléphone",registration:"Enregistrement",hospital:"Hôpital",identityCard:"Carte d’identité",stated:"Déclaré par le patient",patientSrc:"Patient",
  onFile:"Enregistré",notRecorded:"Non renseigné",estimated:"environ {n} ans (estimé)",merged:"Fusionné",provisional:"Provisoire",
  choose:"Ouvrez un patient depuis la recherche de patient, ou cherchez-le ici.",searching:"Recherche…",noHit:"Aucun patient trouvé.",searchFailed:"La recherche n’a pas pu être faite. Réessayez.",
  pick:"Ouvrir le dossier",loading:"Ouverture du dossier patient…",login:"Connectez-vous pour ouvrir les dossiers patients.",denied:"Ce dossier n’est pas accessible à votre rôle.",
  unavailable:"Le dossier patient n’a pas pu être lu. Réessayez dans un instant.",phoneUnread:"Le téléphone n’a pas pu être lu.",
  historyTitle:"Versions antérieures de ces données",noHistory:"Aucune version antérieure.",none:"Aucun détail ne correspond à cette recherche."},
} as const;

export function NurseIdentityProfile({lang:asked}:{lang?:Lang}){
 const lang=usePageLang(asked),t=IDENTITY_TEXT[lang],links=usePageItems(NURSE_TOP,lang);
 const [sel,setSel]=useState<Detail|null>(null),[state,setState]=useState<StateProps|null>(null);
 const [phone,setPhone]=useState<"on"|"none"|"unread"|null>(null);
 const [showHistory,setShowHistory]=useState(false);
 const [showAttrs,setShowAttrs]=useState(false);
 const [chip,setChip]=useState<"all"|"verified"|"active">("all"),[listQ,setListQ]=useState("");
 const [q,setQ]=useState(""),[hits,setHits]=useState<{state:"idle"|"busy"|"ready"|"failed";rows:Hit[]}>({state:"idle",rows:[]});
 const open=useCallback(async(id:string)=>{
  setSel(null);setPhone(null);setShowHistory(false);setShowAttrs(false);setState({kind:"loading",message:t.loading});
  const r=await bff<Detail>("registry","GET","read/"+id);
  if(!r.ok){setState(r.status===401?{kind:"login",message:t.login}:r.status===403||r.status===404?{kind:"denied",message:t.denied}:{kind:"unavailable",message:t.unavailable});return;}
  if(r.data?.patientId!==id){setState({kind:"unavailable",message:t.unavailable});return;}
  setSel(r.data);setState(null);setQ("");
  const a=await bff<{items:Attr[]}>("registry","GET","attributes/"+id);
  setPhone(a.ok&&Array.isArray(a.data?.items)?(a.data.items.some(x=>x.kind==="CONTACT")?"on":"none"):"unread");
 },[t]);
 useEffect(()=>{const handed=takeActivePatient();if(handed&&UUID.test(handed.patient))void open(handed.patient.toLowerCase());},[open]);
 // The card's own search: the same registry search as Patient search.
 const query=q.trim();
 useEffect(()=>{
  if(query.length<2){setHits({state:"idle",rows:[]});return;}
  const c=new AbortController();setHits(h=>({state:"busy",rows:h.rows}));
  const timer=setTimeout(()=>{void (async()=>{
   try{
    const r=await fetch("/api/registry/proxy/search",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":uuidV4(),...csrfHeader()},
     credentials:"same-origin",cache:"no-store",body:JSON.stringify({query,legalName:query,limit:20}),signal:c.signal});
    if(!r.ok){setHits({state:"failed",rows:[]});return;}
    const body=await r.json() as unknown;
    const raw=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[];patients?:unknown[]}).items??(body as {patients?:unknown[]}).patients??[]):[];
    setHits({state:"ready",rows:(raw as unknown[]).filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object").map(x=>({id:String(x.patientId??x.id??"").toLowerCase(),
     name:typeof x.legalName==="string"?x.legalName:typeof x.displayName==="string"?x.displayName:"",mrn:typeof x.mrn==="string"?x.mrn:typeof x.recordNumber==="string"?x.recordNumber:null})).filter(h=>UUID.test(h.id))});
   }catch{if(!c.signal.aborted)setHits({state:"failed",rows:[]});}
  })();},250);
  return()=>{clearTimeout(timer);c.abort();};
 },[query]);
 const status=sel?.mergedInto?"MERGED":sel?.identityStatus??"";
 const idState=(s:string):{state:Row["state"];word:string;tone:Tone}=>s==="VERIFIED"?{state:"verified",word:t.verified,tone:"good"}:s==="MERGED"?{state:"other",word:t.merged,tone:"info"}:{state:"other",word:s==="PROVISIONAL"?t.provisional:stateLabel(s,lang),tone:"warning"};
 const rows:Row[]=useMemo(()=>{
  if(!sel)return [];
  const id=idState(status);
  const dob=sel.dateOfBirth?sel.dateOfBirth.split("-").reverse().join("/"):sel.estimatedAgeYears!=null?fill(t.estimated,{n:sel.estimatedAgeYears}):t.notRecorded;
  const dobSource=/DOCUMENT|CARD|ID/i.test(sel.birthInformation??"")?t.identityCard:sel.dateOfBirth?t.registration:t.stated;
  return [
   {key:"name",field:t.name,value:sel.legalName??t.notRecorded,source:t.registration,state:id.state,stateWord:id.word,tone:id.tone},
   {key:"mrn",field:t.mrn,value:recordNumber(sel.patientId),source:t.hospital,state:sel.mergedInto?"other":"active",stateWord:sel.mergedInto?t.merged:t.active,tone:sel.mergedInto?"info":"good"},
   {key:"dob",field:t.dob,icon:Clock,value:dob,source:dobSource,state:id.state,stateWord:id.word,tone:id.tone},
   {key:"phone",field:t.phone,icon:Phone,value:phone==="on"?t.onFile:phone==="none"?t.notRecorded:phone==="unread"?t.phoneUnread:"…",source:t.patientSrc,state:phone==="on"?"active":"other",stateWord:phone==="on"?t.active:"—",tone:phone==="on"?"good":"neutral"},
  ];
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[sel,phone,lang,status]);
 const counts={all:rows.length,verified:rows.filter(r=>r.state==="verified").length,active:rows.filter(r=>r.state==="active").length};
 const lq=listQ.trim().toLocaleLowerCase(lang);
 const shown=rows.filter(r=>(chip==="all"||r.state===chip)&&(!lq||[r.field,r.value,r.source,r.stateWord].join(" ").toLocaleLowerCase(lang).includes(lq)));
 const searching=query.length>=2;
 return <Dw2Page data-drawn-patients="identity" data-total-nurse-2="">
  <DrawnHead icon={Users} title={t.title} line={t.line} id="pi-title" actions={<><TodayChip lang={lang}/><PageMore lang={lang} items={links}/></>}/>
  <GroupTabs tabs={PATIENT_TABS} current="M01-S03" lang={lang} label={t.tabs}/>
  <DrawnCard icon={IdCard} title={t.card+(sel?" ("+rows.length+")":"")} titleId="pi-list-h"
   actions={<><input className={drawn.search} type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder={t.searchPatient} aria-label={t.searchPatient}/>
    <button type="button" className={"button-primary "+drawn.rowAction} disabled={!sel} aria-expanded={showHistory} aria-controls="pi-history" onClick={()=>setShowHistory(v=>!v)}><History aria-hidden="true"/>{t.viewHistory}</button></>}>
   {searching?<>
    {hits.state==="busy"&&<StateMessage kind="loading" message={t.searching}/>}
    {hits.state==="failed"&&<StateMessage kind="unavailable" message={t.searchFailed}/>}
    {hits.state==="ready"&&(!hits.rows.length?<p className={drawnMore.none}>{t.noHit}</p>:<div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{t.searchPatient}</caption>
     <thead><tr><th scope="col"><ThIcon icon={User}/>{t.name}</th><th scope="col"><ThIcon icon={IdCard}/>{t.mrn}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
     <tbody>{hits.rows.map(h=><tr key={h.id}><td data-primary="" data-label={t.name}><b>{h.name||t.notRecorded}</b></td><td data-label={t.mrn}>{h.mrn??recordNumber(h.id)}</td>
      <td data-action=""><button type="button" className={"button-primary "+drawn.rowAction} onClick={()=>void open(h.id)}><FolderOpen aria-hidden="true"/>{t.pick}</button></td></tr>)}</tbody></table></div>)}
   </>:state?<StateMessage {...state}/>:!sel?<p className={drawnMore.none}>{t.choose}</p>:<>
    <div className={drawn.tools} data-drawn-tools="">
     <input className={drawn.search} type="search" value={listQ} onChange={e=>setListQ(e.target.value)} placeholder={t.searchList} aria-label={t.searchList}/>
     <span className={drawn.count} aria-live="polite">{fill(t.ofN,{a:shown.length,b:rows.length})}</span>
    </div>
    <div className={drawnMore.chips} role="group" aria-label={t.state}>{(["all","verified","active"] as const).map(k=>
     <button key={k} type="button" aria-pressed={chip===k} onClick={()=>setChip(k)}><span>{t[k]}</span> <em>{counts[k]}</em></button>)}</div>
    {!shown.length?<p className={drawnMore.none}>{t.none}</p>:<div className="list-rows-wrap"><table className={"list-rows "+drawn.list} data-identity-rows="">
     <caption className="visually-hidden">{t.card}</caption>
     <thead><tr><th scope="col">{t.field}</th><th scope="col">{t.value}</th><th scope="col">{t.source}</th><th scope="col"><ThIcon icon={Activity}/>{t.state}</th><th scope="col">{t.action}</th></tr></thead>
     <tbody>{shown.map((r,i)=>{const I=r.icon;return <tr key={r.key}>
      <td data-primary="" data-label={t.field}>{I&&<I className={drawn.thIcon} aria-hidden="true"/>}{r.field}</td>
      <td data-label={t.value}>{r.value}</td>
      <td data-label={t.source}>{r.source}</td>
      <td data-label={t.state}>{r.stateWord==="—"?"—":<Pill tone={r.tone}>{r.stateWord}</Pill>}</td>
      <td data-action=""><button type="button" className={(i===0?"button-primary ":"button-secondary ")+drawn.rowAction} aria-expanded={showHistory} aria-controls="pi-history" onClick={()=>setShowHistory(v=>!v)}><History aria-hidden="true"/>{t.viewHistory}</button>
       <button type="button" className={"button-secondary "+drawn.rowAction} aria-expanded={showAttrs} aria-controls="pi-attrs" onClick={()=>setShowAttrs(v=>!v)} data-more-attrs=""><MoreVertical aria-hidden="true"/>{t.more}</button></td>
     </tr>;})}</tbody></table></div>}
    <p className={drawn.count}>{fill(t.showing,{a:shown.length?1:0,b:shown.length,n:rows.length})}</p>
    {showAttrs&&<section id="pi-attrs" aria-label={t.card} data-identity-attrs="">
     <PatientAttributesPanel key={sel.patientId} patientId={sel.patientId} lang={lang} editable={canRequestCorrection(sel.identityStatus,sel.mergedInto)}/>
    </section>}
    {showHistory&&<section id="pi-history" aria-label={t.historyTitle} data-identity-history="">
     {!sel.history.length?<p className={drawnMore.none}>{t.noHistory}</p>:<ul>{sel.history.map(h=><li key={h.supersededRevision}>{stateLabel(h.changeKind,lang)} · {stateLabel(h.reasonCode,lang)} · {h.supersededAt.slice(0,10)}</li>)}</ul>}
    </section>}
   </>}
  </DrawnCard>
 </Dw2Page>;
}
export default NurseIdentityProfile;
