"use client";
import {DateInput} from "../ui/DateInput";
import {BedMark} from "../ui/BedMark";
import {ChevronDown,Search as SearchIcon} from "lucide-react";
import {stateLabel} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {bff,uuid} from "../../lib/clinical-bff";
import {readNamesTogether,rememberedName,type NameRecord} from "../../lib/registry/names-together";
import {ageOf,classifyQuery,recordNumber,sexShort} from "../../lib/registry/patient-search";
import {LIVE_SEARCH_WAIT_MS,liveSearch} from "../../lib/registry/live-search.ts";
import {ageLine,identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {patientNumber,patientNumberSearch} from "../../lib/registry/patient-number.mjs";
import {everyPage} from "../../lib/clinical/vitals-line.mjs";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import css from "./pickers.module.css";

/** M01-M06 patient, encounter, ward and triage-case pickers. They replace free-typed identifiers. Data comes only from authorized same-origin BFF routes, and every
 * refusal is shown as what it is: search that is not configured or not permitted is reported, never hidden behind an empty list. The server stays authoritative. */
export type PickerLocale="en"|"fr";
type PatientRow={patientId:string;identityStatus:string;revision?:number};
type Page={items:PatientRow[];nextCursor?:string};
/** A date of birth as people read it here, day first; the services keep year first. */
const dayFirst=(v:string|null|undefined)=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v??"");return m?m[3]+"/"+m[2]+"/"+m[1]:v||"—";};
type Detail={legalName:string|null;dateOfBirth:string|null};
type Search={items:PatientRow[]};
export type EncounterRow={patientId:string;encounterId:string;stage:string;revision:number;startedAt:string|null;updatedAt:string};
export type WardRow={wardId:string;ward:string;name:string;free?:number};
export type TriageRow={patientId:string;caseId:string;stage:string;revision:number;station:string|null;assignee:string|null;arrivedAt:string;paused:boolean;safetyHold:boolean;manualEscalation:boolean};
const text={
 en:{patient:"Patient",encounter:"Encounter",ward:"Ward",triageCase:"Triage case",none:"Select",name:"Patient name",dob:"Date of birth (optional)",needDob:"Enter a name or date of birth to search.",search:"Search",list:"Patients",fromList:"Or choose from the list",limited:"Too many searches in a short time. Wait a minute and try again.",short:"Type at least 2 letters of the name, a phone number or a record number.",unnamed:"Name not shown",ref:"Ref",choose:"Choose",find:"Name, phone or record number",findHint:"Search for the patient by name, phone or record number. Add a date of birth (day/month/year) after the name to narrow the list.",searching:"Searching…",found:(n:number)=>n===1?"1 patient in the list":n+" patients in the list",
  noSearch:"Name search is not configured for this facility. Choose from the facility list.",cannotSearch:"Your role cannot search patients by name. Choose from the facility list.",noResults:"No patient matched. Absence of a match is not proof that the patient is absent.",
  searchFail:"Name search is unavailable.",listSignin:"Hospital sign-in required.",listDenied:"Your role cannot list patients.",listFail:"Patient list unavailable.",listEmpty:"No patients in your facility list.",
  firstShown:(n:number)=>"Only the first "+n+" patients of the hospital are shown. Search to find another patient.",firstOnly:(n:number)=>"Only the first "+n+" patients of the hospital are shown, and this list cannot reach the others. Ask the reception to help.",selected:"Selected",
  encPick:"Select a patient first.",encEmpty:"No open visit for this patient, or the patient is not in your care. A doctor opens the visit first, in the consultation.",encDenied:"Your job does not open the list of visits, or this is not one of your patients.",encFail:"Encounter list unavailable.",started:"started",notStarted:"not started",
  wardDenied:"Your role cannot list wards.",wardFail:"Ward list unavailable.",wardEmpty:"No wards in your facility.",free:"free",
  caseEmpty:"None of your patients is in triage now.",caseDenied:"Your role cannot view the triage queue.",caseFail:"Triage queue unavailable.",caseTrunc:"The list was truncated by the service; not every case is shown.",arrived:"arrived"},
 fr:{patient:"Patient",encounter:"Consultation",ward:"Service",triageCase:"Dossier de triage",none:"Choisir",name:"Nom du patient",dob:"Date de naissance (facultative)",needDob:"Saisissez un nom ou une date de naissance pour rechercher.",search:"Rechercher",list:"Patients",fromList:"Ou choisissez dans la liste",limited:"Trop de recherches en peu de temps. Patientez une minute puis réessayez.",short:"Saisissez au moins 2 lettres du nom, un numéro de téléphone ou un numéro de dossier.",unnamed:"Nom non affiché",ref:"Réf",choose:"Choisir",find:"Nom, téléphone ou n° de dossier",findHint:"Cherchez le patient par nom, téléphone ou numéro de dossier. Ajoutez une date de naissance (jour/mois/année) après le nom pour réduire la liste.",searching:"Recherche en cours…",found:(n:number)=>n<2?n+" patient dans la liste":n+" patients dans la liste",
  noSearch:"La recherche par nom n'est pas configurée pour cet établissement. Choisissez dans la liste.",cannotSearch:"Votre rôle ne permet pas de rechercher un patient par nom. Choisissez dans la liste.",noResults:"Aucun patient trouvé. L'absence de résultat ne prouve pas que le patient est absent.",
  searchFail:"Recherche par nom indisponible.",listSignin:"Connexion hospitalière requise.",listDenied:"Votre rôle ne permet pas de lister les patients.",listFail:"Liste des patients indisponible.",listEmpty:"Aucun patient dans la liste de votre établissement.",
  firstShown:(n:number)=>"Seuls les "+n+" premiers patients de l’hôpital sont affichés. Faites une recherche pour trouver un autre patient.",firstOnly:(n:number)=>"Seuls les "+n+" premiers patients de l’hôpital sont affichés, et cette liste ne donne pas accès aux autres. Demandez l’aide de la réception.",selected:"Sélection",
  encPick:"Choisissez d'abord un patient.",encEmpty:"Aucune consultation ouverte pour ce patient, ou patient hors de vos soins. Un médecin ouvre d’abord la consultation.",encDenied:"Votre poste n’ouvre pas la liste des visites, ou ce n’est pas un de vos patients.",encFail:"Liste des consultations indisponible.",started:"début",notStarted:"non démarrée",
  wardDenied:"Votre rôle ne permet pas de lister les services.",wardFail:"Liste des services indisponible.",wardEmpty:"Aucun service dans votre établissement.",free:"libres",
  caseEmpty:"Aucun de vos patients n’est au triage en ce moment.",caseDenied:"Votre rôle ne permet pas de voir la file de triage.",caseFail:"File de triage indisponible.",caseTrunc:"La liste a été tronquée par le service ; tous les dossiers ne sont pas affichés.",arrived:"arrivée"}
} as const;
const when=(v:string|null|undefined)=>v?showTime(v):"—";

/** The words typed in the compact search box as one registry search: a patient number, a phone, or a name with an optional date of birth after it. Null: too short to search. */
function compactSearch(raw:string):Record<string,string>|null{
 const words=raw.trim().replace(/\s+/g," ");
 const numbered=patientNumberSearch(words);
 if(numbered)return numbered;
 if(/^[0-9a-f]{8}$/i.test(words))return {recordPrefix:words.toLowerCase()};
 const born=/^(.*\D) (\d{2})\/(\d{2})\/(\d{4})$/.exec(words),q=classifyQuery(born?born[1]:words);
 return q.kind==="phone"?{phone:q.phone}:q.kind==="name"?{legalName:q.legalName,...(born?{dateOfBirth:born[4]+"-"+born[3]+"-"+born[2]}:{})}:null;
}
/** Picks one patient. The patients found show directly under the box while a name, a phone or a record number is typed (after a short pause, from
 *  two letters; an answer to earlier words is dropped): no button has to be pressed. Keys: Down or Up moves, Enter chooses (or searches at once),
 *  Escape closes the list. The Search button and the facility list below stay as the second way. onChange receives the canonical patient id.
 *  id is the facility list (a select); id+"-name" is the box; id+"-found" the list under it, each entry carrying data-patient-id. */
export function PatientPicker({id,value,onChange,lang="en",label,includeMerged=false,"aria-describedby":describedBy}:{id:string;value:string;onChange:(patientId:string)=>void;lang?:PickerLocale;label?:string;includeMerged?:boolean;"aria-describedby"?:string}){
 const t=text[lang],list=id+"-found";
 const [rows,setRows]=useState<PatientRow[]>([]),[note,setNote]=useState("");
 const [listNote,setListNote]=useState("");
 const [name,setName]=useState(""),[dob,setDob]=useState(""),[busy,setBusy]=useState(false);
 /** The answer for the words now in the box (null: nothing searched, or the words changed since); shown directly under the box. */
 const [found,setFound]=useState<PatientRow[]|null>(null),[open,setOpen]=useState(false),[active,setActive]=useState("");
 const [detail,setDetail]=useState<{patient:string;data:Detail}|null>(null);
 /** The list is the first page of the facility and more patients follow; the search was refused. Both are said, never left to be guessed. */
 const [more,setMore]=useState(false),[refused,setRefused]=useState(false);
 const noRight=!useMayRead("patientSearch");
 const mayList=useMayRead("patients");
 useEffect(()=>{let live=true;if(!mayList){setListNote(t.listDenied);return;}void (async()=>{
  const r=await bff<Page>("registry","GET","page",{query:{limit:25}});
  if(!live)return;
  if(r.ok){setRows(r.data.items);setMore(!!r.data.nextCursor);setListNote(r.data.items.length?"":t.listEmpty);}
  else setListNote(r.status===401?t.listSignin:r.status===403||r.status===404?t.listDenied:t.listFail);
 })();return()=>{live=false;};},[t,mayList]);
 useEffect(()=>{let live=true;setDetail(null);if(value)void (async()=>{const r=await bff<Detail>("registry","GET","read/"+value);if(live&&r.ok)setDetail({patient:value,data:r.data});})();return()=>{live=false;};},[value]);
 // Search while typing: one search at a time, the one before it cancelled, a late answer never shown under newer words.
 const say=useRef(t);say.current=t;
 const live=useMemo(()=>liveSearch((body:Record<string,string>)=>bff<Search>("registry","POST","search",{body}),{
  searching:setBusy,
  answer:r=>{const t=say.current;
   if(r.ok){setRows(r.data.items);setFound(r.data.items);setOpen(true);setMore(false);setNote(r.data.items.length?"":t.noResults);}
   else{setRefused(r.error==="search_not_configured"||r.status===403||r.status===404);setNote(r.error==="search_not_configured"?t.noSearch:r.status===403||r.status===404?t.cannotSearch:r.status===401?t.listSignin:r.status===429?t.limited:t.searchFail);}},
  failed:()=>setNote(say.current.searchFail)
 }),[]);
 useEffect(()=>()=>live.cancel(),[live]);
 /** asked: Enter or the Search button, which search at once and say when the words are too short; typing waits and stays quiet. */
 const search=(raw:string,born:string,asked:boolean)=>{
  setNote("");setActive("");setFound(null);
  const words=noRight?null:compactSearch(raw),body=words&&born&&words.legalName&&!words.dateOfBirth?{...words,dateOfBirth:born}:words;
  if(!body){setOpen(false);if(asked&&!noRight&&raw.trim())setNote(t.short);}
  live.type(body,asked?0:LIVE_SEARCH_WAIT_MS);
 };
 const options=rows.filter(r=>includeMerged||r.identityStatus!=="MERGED");
 // All the names of the list in one read. Read one by one, the list said "Name not shown" for most patients for many seconds.
 const names=usePatientIdentities(options.map(r=>r.patientId));
 const rowLabel=(id:string)=>{const d=names[id];return (d?.name??(d?.loading?patientLabel(d,lang):t.unnamed))+" · "+dayFirst(d?.dob)+" · "+recordNumber(id);};
 const known=!value||options.some(r=>r.patientId===value);
 // The entries under the box: name, then sex, age and record number. An entry can be chosen once its name is read (or was refused).
 const hits=(found??[]).filter(r=>includeMerged||r.identityStatus!=="MERGED"),shown=open&&!busy&&hits.length>0;
 const current=shown&&hits.some(r=>r.patientId===active)?active:"";
 const facts=(patient:string)=>{const d=names[patient];return [sexShort(d?.sex,lang),identityAge(d,lang),recordNumber(patient)].filter(Boolean).join(" · ");};
 const pick=(patient:string)=>{if(names[patient]?.loading)return;setOpen(false);setActive("");onChange(patient);};
 const move=(step:1|-1)=>{
  if(!hits.length)return;
  if(!shown){setOpen(true);return;}
  const at=hits.findIndex(r=>r.patientId===active);
  setActive(hits[at<0?(step>0?0:hits.length-1):(at+step+hits.length)%hits.length].patientId);
 };
 useEffect(()=>{if(active)document.getElementById(id+"-hit-"+active)?.scrollIntoView?.({block:"nearest"});},[active,id]);
 const status=busy?t.searching:note||(noRight?t.cannotSearch:shown?t.found(hits.length):"");
 return <div className={css.picker} data-patient-picker={id} role="group" aria-labelledby={id+"-group"}>
  <span id={id+"-group"} className={css.legend}>{label??t.patient}</span>
  <div className={css.search}>
   <div className={css.label}><label htmlFor={id+"-name"}>{t.name}</label>
    <div className={css.live}>
     <input id={id+"-name"} type="text" role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls={list} aria-activedescendant={current?id+"-hit-"+current:undefined}
      aria-describedby={id+"-status"} title={t.findHint} value={name} maxLength={200} autoComplete="off" spellCheck={false} data-live-search=""
      onChange={e=>{setName(e.target.value);search(e.target.value,dob,false);}} onFocus={()=>{if(hits.length)setOpen(true);}} onBlur={()=>setOpen(false)}
      onKeyDown={e=>{
       if(e.nativeEvent.isComposing)return;
       if(e.key==="ArrowDown"||e.key==="ArrowUp"){if(hits.length){e.preventDefault();move(e.key==="ArrowDown"?1:-1);}}
       else if(e.key==="Enter"){e.preventDefault();if(current)pick(current);else search(name,dob,true);}
       else if(e.key==="Escape"&&shown){e.preventDefault();e.stopPropagation();setOpen(false);setActive("");}
      }}/>
     <ul id={list} role="listbox" aria-label={t.list} className={css.options+" "+css.found} hidden={!shown} data-patients-found="" onMouseDown={e=>e.preventDefault()}>
      {hits.map(r=>{const d=names[r.patientId];return <li key={r.patientId} id={id+"-hit-"+r.patientId} role="option" data-patient-id={r.patientId} data-active={r.patientId===current?"":undefined}
       aria-selected={r.patientId===value} aria-disabled={d?.loading||undefined} onClick={()=>pick(r.patientId)}><strong>{d?.name??(d?.loading?patientLabel(d,lang):t.unnamed)}</strong><span>{facts(r.patientId)}</span></li>;})}
     </ul>
    </div>
   </div>
   <label htmlFor={id+"-dob"} className={css.label}>{t.dob}<DateInput id={id+"-dob"} type="date" value={dob} onChange={e=>{setDob(e.target.value);if(name.trim())search(name,e.target.value,false);}}/></label>
   <button type="button" className="button-secondary" disabled={noRight||!name.trim()} aria-busy={busy||undefined} onClick={()=>search(name,dob,true)}><SearchIcon aria-hidden="true"/>{t.search}</button>
  </div>
  <p id={id+"-status"} className={busy||note||noRight?css.note:"visually-hidden"} role="status" aria-live="polite">{status}</p>
  <label htmlFor={id} className={css.label}>{t.fromList}
   <select id={id} value={value} aria-describedby={describedBy} onChange={e=>onChange(e.target.value)}>
    <option value="">{t.none}</option>
    {!known&&<option value={value}>{detail?.patient===value?(detail.data.legalName??t.unnamed)+" · "+dayFirst(detail.data.dateOfBirth)+" · ":""}{recordNumber(value)}</option>}
    {options.map(r=><option key={r.patientId} value={r.patientId}>{rowLabel(r.patientId)}</option>)}
   </select></label>
  {listNote&&<p className={css.note} role="status">{listNote}</p>}
  {more&&<p className={css.note} data-more-patients="">{(noRight||refused?t.firstOnly:t.firstShown)(rows.length)}</p>}
  {value&&detail?.patient===value&&<p className={css.note}>{t.selected}: <strong>{detail.data.legalName??"—"}</strong>{detail.data.dateOfBirth?" · "+dayFirst(detail.data.dateOfBirth):""}</p>}
 </div>;
}

/** Reception's booking and waiting-list forms: the drawn "Patient" pick list as one search-and-pick field (WAI-ARIA combobox with a list box).
 *  Entries read "name · record number"; the empty field reads "Choose". Nothing is read until the list opens. What the box shows is always what is
 *  chosen: typing takes the choice away, and leaving the box without choosing empties it, so a form can never save another patient than the one shown.
 *  Keys: Down or Up opens and moves, Enter chooses (or searches at once), Escape closes, then empties; Tab leaves without choosing.
 *  id is a hidden field holding the chosen patient id; id+"-name" is the box; each entry carries data-patient-id. */
export function PatientCombobox({id,value,onChange,lang="en",label}:{id:string;value:string;onChange:(patientId:string)=>void;lang?:PickerLocale;label?:string}){
 const t=text[lang],list=id+"-list";
 const [open,setOpen]=useState(false),[active,setActive]=useState("");
 /** The words being typed; null while the box shows the chosen patient. */
 const [words,setWords]=useState<string|null>(null);
 const [facility,setFacility]=useState<PatientRow[]|null>(null),[found,setFound]=useState<PatientRow[]|null>(null);
 const [busy,setBusy]=useState(false),[note,setNote]=useState(""),[listNote,setListNote]=useState("");
 /** More patients follow the first page of the facility; the search was refused. */
 const [more,setMore]=useState(false),[refused,setRefused]=useState(false);
 const noRight=!useMayRead("patientSearch");
 const [names,setNames]=useState<Record<string,string|null>>({});
 const box=useRef<HTMLInputElement>(null),typing=useRef<{timer:ReturnType<typeof setTimeout>|null;run:number}>({timer:null,run:0});
 const entry=(patient:string)=>(names[patient]===undefined?"…":names[patient]??t.unnamed)+" · "+recordNumber(patient);
 const typed=(words??"").trim();

 // The facility list, read when the field is first opened. A refused read is asked again at the next opening.
 useEffect(()=>{
  if(!open||facility)return;
  let live=true;
  void (async()=>{
   const r=await bff<Page>("registry","GET","page",{query:{limit:25}});
   if(!live)return;
   if(r.ok){setFacility(r.data.items);setMore(!!r.data.nextCursor);setListNote(r.data.items.length?"":t.listEmpty);}
   else setListNote(r.status===401?t.listSignin:r.status===403||r.status===404?t.listDenied:t.listFail);
  })();
  return()=>{live=false;};
 },[open,facility,t]);
 // Search while typing, after a short pause; Enter searches at once. An answer to earlier words is dropped.
 useEffect(()=>{const p=typing.current;return()=>{if(p.timer)clearTimeout(p.timer);p.run++;};},[]);
 const search=(raw:string,wait:number)=>{
  const p=typing.current;if(p.timer)clearTimeout(p.timer);
  const run=++p.run,body=compactSearch(raw);
  setNote("");setFound(null);setActive("");setBusy(!!body);
  if(!body)return;
  p.timer=setTimeout(()=>void (async()=>{
   const r=await bff<Search>("registry","POST","search",{body});
   if(run!==p.run)return;
   setBusy(false);
   if(r.ok){setFound(r.data.items);setNote(r.data.items.length?"":t.noResults);}
   else{setRefused(r.error==="search_not_configured"||r.status===403||r.status===404);setNote(r.error==="search_not_configured"?t.noSearch:r.status===403||r.status===404?t.cannotSearch:r.status===401?t.listSignin:t.searchFail);}
  })(),wait);
 };
 // Entries: the search's answer, or the facility list while nothing can be searched: its entries that hold the words, and those whose name is still
 // being read. Words that fit nobody offer nobody, so another patient is never taken by mistake.
 const matches=(rows:PatientRow[])=>{
  if(!typed||note)return rows;
  return rows.filter(r=>names[r.patientId]===undefined||entry(r.patientId).toLowerCase().includes(typed.toLowerCase()));
 };
 const options=!open||busy?[]:(found??matches((facility??[]).filter(r=>r.identityStatus!=="MERGED"))).filter(r=>r.identityStatus!=="MERGED");
 // Names of the entries on show and of the chosen patient, one read each. An entry can be chosen once its name is known (or was refused).
 const wanted=[...new Set([...(value?[value]:[]),...options.map(r=>r.patientId)])].filter(p=>uuid.test(p)&&names[p]===undefined).join(",");
 useEffect(()=>{
  if(!wanted)return;
  let live=true;
  void (async()=>{
   const patient=wanted.split(",")[0],d=await bff<Detail>("registry","GET","read/"+patient);
   if(live)setNames(p=>({...p,[patient]:d.ok?d.data.legalName??null:null}));
  })();
  return()=>{live=false;};
 },[wanted]);
 useEffect(()=>{if(active)document.getElementById(id+"-opt-"+active)?.scrollIntoView({block:"nearest"});},[active,id]);

 // The chosen patient's name can arrive just after the click. The shown words then change and lose their selection, and typing would be added behind them.
 const shown=value&&words===null?entry(value):"";
 useLayoutEffect(()=>{if(shown&&document.activeElement===box.current)box.current?.select();},[shown]);

 const close=()=>{setOpen(false);setActive("");};
 const reset=()=>{const p=typing.current;if(p.timer)clearTimeout(p.timer);p.run++;setBusy(false);setWords(null);setFound(null);setNote("");close();};
 const pick=(patient:string)=>{if(names[patient]===undefined)return;reset();onChange(patient);};
 const move=(step:1|-1)=>{
  if(!open){setOpen(true);return;}
  if(!options.length)return;
  const at=options.findIndex(r=>r.patientId===active);
  setActive(options[at<0?(step>0?0:options.length-1):(at+step+options.length)%options.length].patientId);
 };
 const current=options.some(r=>r.patientId===active)?active:"";
 const nobody=open&&!busy&&!note&&!found&&!!typed&&!!facility?.length&&!options.length?t.noResults:"";
 const count=open&&options.length?t.found(options.length):"";
 const first=open&&!busy&&!found&&more&&facility?(noRight||refused?t.firstOnly:t.firstShown)(facility.length):"";
 return <div className={css.picker} data-patient-picker={id}>
  <label id={id+"-label"} htmlFor={id+"-name"} className={css.legend}>{label??t.patient}</label>
  <input type="hidden" id={id} value={value} readOnly/>
  <div className={css.combo}>
   <input ref={box} id={id+"-name"} type="text" className="in" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={list} aria-required="true"
    aria-activedescendant={current?id+"-opt-"+current:undefined} aria-describedby={id+"-status"} aria-description={t.findHint} title={t.findHint}
    value={words??(value?entry(value):"")} maxLength={200} autoComplete="off" spellCheck={false} placeholder={t.choose}
    onClick={()=>setOpen(true)} onFocus={e=>{if(value)e.currentTarget.select();}}
    onChange={e=>{const raw=e.target.value,next=shown&&raw.length>shown.length&&raw.startsWith(shown)?raw.slice(shown.length).trimStart():raw; /* typed behind a chosen patient: only what was typed counts */
     setWords(next);setOpen(true);if(value)onChange("");search(next.split(" · ")[0],LIVE_SEARCH_WAIT_MS);}}
    onBlur={e=>{if(document.activeElement!==e.currentTarget)reset();}}
    onKeyDown={e=>{
     if(e.nativeEvent.isComposing)return;
     if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();move(e.key==="ArrowDown"?1:-1);}
     else if(e.key==="Enter"){e.preventDefault();if(open&&current)pick(current);else if(typed)search(typed.split(" · ")[0],0);else setOpen(true);}
     else if(e.key==="Escape"){if(open){e.preventDefault();e.stopPropagation();close();}else if(words!==null||value){e.preventDefault();e.stopPropagation();reset();if(value)onChange("");}}
    }}/>
   <ChevronDown aria-hidden="true"/>
   <ul id={list} role="listbox" aria-labelledby={id+"-label"} aria-busy={busy||undefined} className={css.options} hidden={!open||!options.length} onMouseDown={e=>e.preventDefault()}>
    {options.map(r=>{const ready=names[r.patientId]!==undefined;return <li key={r.patientId} id={id+"-opt-"+r.patientId} role="option" data-patient-id={r.patientId} data-active={r.patientId===current?"":undefined}
     aria-selected={r.patientId===value} aria-disabled={!ready||undefined} onClick={()=>pick(r.patientId)}>{entry(r.patientId)}</li>;})}
   </ul>
  </div>
  <p id={id+"-status"} className={busy||note||nobody||(open&&listNote)?css.note:"visually-hidden"} role="status">{busy?t.searching:note||nobody||(open&&listNote)||count}</p>
  {first&&<p className={css.note} data-more-patients="">{noRight&&!note?t.cannotSearch+" ":""}{first}</p>}
 </div>;
}

/** Picks one encounter of the chosen patient from the worklist index. */
export function EncounterPicker({id,patient,value,onChange,lang="en",label,onLoaded,autoSelectSingle=true}:{id:string;patient:string;value:string;autoSelectSingle?:boolean;onChange:(encounterId:string)=>void;lang?:PickerLocale;label?:string;onLoaded?:(rows:EncounterRow[],listed?:boolean)=>void}){
 useFacilityProfile();
 const t=text[lang];
 const [result,setResult]=useState<{patient:string;rows:EncounterRow[];note:string;ready:boolean}>({patient:"",rows:[],note:"",ready:false});
 const valueRef=useRef(value);valueRef.current=value;
 useEffect(()=>{
  let live=true;
  setResult({patient,rows:[],note:patient?"":t.encPick,ready:false});
  if(!patient){onLoaded?.([],false);return()=>{live=false;};}
  void (async()=>{
   const r=await bff<{items:EncounterRow[]}>("beds","GET","encounter-worklist-patient/"+patient);
   if(!live)return;
   if(r.ok){
    const items=r.data?.items;
    const valid=Array.isArray(items)&&items.every(row=>row&&row.patientId===patient&&uuid.test(row.encounterId)&&typeof row.stage==="string"&&Number.isSafeInteger(row.revision)&&row.revision>=0)&&new Set(items.map(row=>row.encounterId)).size===items.length;
    const accepted=valid?items:[];
    setResult({patient,rows:accepted,note:valid?(accepted.length?"":t.encEmpty):t.encFail,ready:valid});
    if(autoSelectSingle&&valid&&accepted.length===1&&!valueRef.current)onChange(accepted[0].encounterId);
    onLoaded?.(accepted,valid);
   }else{
    setResult({patient,rows:[],note:r.status===401?t.listSignin:r.status===403||r.status===404?t.encDenied:t.encFail,ready:false});
    onLoaded?.([],false);
   }
  })();
  return()=>{live=false;};
 },[patient,t,onLoaded,autoSelectSingle]);
 const current=result.patient===patient;
 const rows=current?result.rows:[];
 const note=current?result.note:(patient?"":t.encPick);
 const known=!value||rows.some(r=>r.encounterId===value);
 return <div className={css.picker} data-encounter-picker={id}>
  <label htmlFor={id} className={css.label}>{label??t.encounter}
   <select id={id} value={value} disabled={!patient||!current||!result.ready} onChange={e=>{if(!e.target.value||rows.some(row=>row.encounterId===e.target.value))onChange(e.target.value);}}>
    <option value="">{t.none}</option>
    {!known&&<option value={value}>{t.selected}</option>}
    {rows.map(r=><option key={r.encounterId} value={r.encounterId}>{stateLabel(r.stage,lang)} · {r.startedAt?t.started+" "+when(r.startedAt):t.notStarted}{/* The short code only when two visits would read the same. */rows.some(x=>x!==r&&x.stage===r.stage&&x.startedAt===r.startedAt)?" · "+r.encounterId.slice(0,8):""}</option>)}
   </select></label>
  {note&&<p className={css.note} role="status">{note}</p>}
 </div>;
}

/** Picks one ward from the facility occupancy list. */
export function WardPicker({id,value,onChange,lang="en",label}:{id:string;value:string;onChange:(wardId:string)=>void;lang?:PickerLocale;label?:string}){
 const t=text[lang];
 const [rows,setRows]=useState<WardRow[]>([]),[note,setNote]=useState("");
 useEffect(()=>{let live=true;void (async()=>{
  const r=await bff<{wards:WardRow[]}>("beds","GET","occupancy");
  if(!live)return;
  if(r.ok){setRows(r.data.wards);setNote(r.data.wards.length?"":t.wardEmpty);}
  else setNote(r.status===401?t.listSignin:r.status===403||r.status===404?t.wardDenied:t.wardFail);
 })();return()=>{live=false;};},[t]);
 return <div className={css.picker}><label htmlFor={id} className={css.label}>{label??t.ward}
  <select id={id} value={value} onChange={e=>onChange(e.target.value)}><option value="">{t.none}</option>
   {rows.map(w=><option key={w.wardId} value={w.wardId}>{w.ward}{w.name&&w.name!==w.ward?" · "+w.name:""}{typeof w.free==="number"?" · "+w.free+" "+t.free:""}</option>)}</select></label>
  {note&&<p className={css.note} role="status">{note}</p>}</div>;
}

/**
 * Name and age of each patient, read from the patient registry. While a patient is being read the entry is marked `loading`, which is
 * not the same as "no name on record": a read that was refused, failed or found no name leaves the entry without a name and without the mark.
 * A patient already read is not read again when the list changes, and the same read asked by several panels at once is sent once.
 */
export type PatientIdentity={name:string|null;age:number|null;sex?:string|null;/** Birth date (YYYY-MM-DD) when recorded. */dob?:string|null;/** The hospital patient number (SPH-0000123); null when this person has not been given it. */number?:string|null;
 /** True when nobody knows the birth date and the age is the estimate of the registration: every page then says so. */ageEstimated?:boolean;
 /** Whole months, only under two years and from a birth date: a baby is never "0 years". */ageMonths?:number|null;
 /** A death is recorded for this patient (the registry's death mark). */deceased?:boolean;
 /** True only while the registry has not answered yet for this patient. Check it before putting a name in a sentence or acting on a row. */
 loading?:boolean};
const identityOf=(v:NameRecord):PatientIdentity=>{
 const name=typeof v.legalName==="string"&&v.legalName.trim()?v.legalName.trim().slice(0,120):null;
 const birth=typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?v.dateOfBirth:null,{ageYears:age,ageMonths,ageEstimated}=ageOf(birth,v.estimatedAgeYears);
 return {name,age,ageEstimated,ageMonths,deceased:v.deceased===true,sex:typeof v.administrativeSex==="string"?v.administrativeSex:null,dob:birth,number:typeof v.patientNumber==="string"?v.patientNumber:patientNumber(String(v.patientId??""))||null};
};
const LOADING_IDENTITY:PatientIdentity=Object.freeze({name:null,age:null,loading:true});
/** Names of many patients, read together. A name that is still loading or cannot be read is told apart from "no name". */
export function usePatientIdentities(patientIds:string[]):Record<string,PatientIdentity>{
 const [found,setFound]=useState<Record<string,PatientIdentity>>({});
 /** Patients whose read has a final answer (a record, or a refusal): they are not asked again. A read that failed on the way is tried again at the next change of the list. */
 const settled=useRef(new Set<string>());
 const key=[...new Set(patientIds)].sort().join(",");
 useEffect(()=>{
  const queue=(key?key.split(","):[]).filter(patient=>uuid.test(patient)&&!settled.current.has(patient));
  if(!queue.length)return;
  const controller=new AbortController(),asked=new Map(queue.map(id=>[id.toLowerCase(),id]));
  // The whole list in one read: the names arrive together, not row by row. ttlMs 0: the read always goes out, shared by the panels asking at the same moment; until it answers a name read a few minutes ago is shown.
  void readNamesTogether(queue,answers=>{
   const read:Record<string,PatientIdentity>={},without:Record<string,PatientIdentity>={};
   for(const [lower,v] of Object.entries(answers)){
    const id=asked.get(lower);if(!id)continue;
    if(v!==undefined)settled.current.add(id);
    // A read that failed on the way keeps the answer of a few minutes ago; a refusal has removed it.
    const last=v??(v===undefined?rememberedName(lower):null);
    if(!last){without[id]={name:null,age:null};continue;}
    (v?read:without)[id]=identityOf(last);
   }
   // The read is over: with what it found, or with no name (which also ends "loading"). An earlier answer is never replaced by a failed one.
   setFound(p=>({...without,...p,...read}));
  },{signal:controller.signal});
  return()=>controller.abort();
 },[key]);
 return useMemo(()=>{
  const waiting=(key?key.split(","):[]).filter(patient=>uuid.test(patient)&&!(patient in found));
  return waiting.length?{...found,...Object.fromEntries(waiting.map(patient=>{const last=rememberedName(patient);return [patient,last?identityOf(last):LOADING_IDENTITY];}))}:found;
 },[found,key]);
}
/** "Name, 42 yrs" in the chosen language ("7 months" for a baby, "(est.)" for an estimated age, "Deceased" after a recorded death); never shows an identifier. "Loading name…" while the registry has not answered, "Name not known" when it has no name to give. */
export function patientLabel(who:PatientIdentity|undefined,lang:PickerLocale):string{
 if(who?.loading)return lang==="fr"?"Chargement du nom…":"Loading name…";
 const name=who?.name??(lang==="fr"?"Nom inconnu":"Name not known");
 const age=who?.ageMonths!=null?ageLine({ageMonths:who.ageMonths},lang):who?.age!=null?who.age+" "+(lang==="fr"?"ans":"yrs")+(who.ageEstimated?(lang==="fr"?" (estimé)":" (est.)"):""):"";
 return name+(age?", "+age:"")+(who?.deceased?(lang==="fr"?" · Décédé(e)":" · Deceased"):"");
}

/** Picks one triage case from the facility queue. Delivers the row so the patient and case travel together. */
type CaseNote=""|"listSignin"|"caseDenied"|"caseFail"|"caseEmpty";
/** Chooses a case from the triage queue, so nobody types a case number. */
export function TriageCasePicker({id,value,onChange,lang="en",label}:{id:string;value:string;onChange:(row:TriageRow|null)=>void;lang?:PickerLocale;label?:string}){
 useFacilityProfile();
 const t=text[lang];
 // The message is kept as a code and translated at render, so it follows a language switch.
 const [rows,setRows]=useState<TriageRow[]>([]),[note,setNote]=useState<CaseNote>(""),[truncated,setTruncated]=useState(false);
 const latest=useRef({value,onChange});latest.current={value,onChange};
 useEffect(()=>{let live=true;void (async()=>{
  try{
   const r=await fetch("/api/clinical/triage/facility-queue?view=FACILITY_QUEUE",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(!live)return;
   if(r.status!==200){setNote(r.status===401?"listSignin":r.status===403||r.status===404?"caseDenied":"caseFail");return;}
   const v=await r.json() as {items?:TriageRow[];truncated?:boolean};
   if(!live)return;
   if(!Array.isArray(v.items)){setNote("caseFail");return;}
   setRows(v.items);setTruncated(v.truncated===true);setNote(v.items.length?"":"caseEmpty");
   // An alert opens the page with its case and no patient: the case is chosen once the list, which the service limits to what this person may see, holds it.
   const asked=latest.current.value?null:new URLSearchParams(fullAddress().search).get("case")?.toLowerCase(),named=asked?v.items.find(r=>r.caseId.toLowerCase()===asked):undefined;
   if(named)latest.current.onChange(named);
  }catch{if(live)setNote("caseFail");}
 })();return()=>{live=false;};},[]);
 const who=usePatientIdentities(rows.map(r=>r.patientId));
 return <div className={css.picker} data-triage-case-picker={id}><label htmlFor={id} className={css.label}>{label??t.patient}
  <select id={id} value={value} onChange={e=>onChange(rows.find(r=>r.caseId===e.target.value)??null)}><option value="">{t.none}</option>
   {rows.map(r=><option key={r.caseId} value={r.caseId}>{patientLabel(who[r.patientId],lang)} · {stateLabel(r.stage,lang)} · {t.arrived} {when(r.arrivedAt)}</option>)}</select></label>
  {truncated&&<p className={css.note} role="note">{t.caseTrunc}</p>}
  {note&&<p className={css.note} role="status">{t[note]}</p>}</div>;
}

type BedRow={bedId:string;bed:string;status:string;assignmentId:string|null;/** Free, and nobody can be placed in it before it is clean. */waitsForCleaning?:boolean};
/** Free, in-service beds of the chosen ward (bed board route). */
export function BedPicker({id,ward,value,onChange,lang="en"}:{id:string;ward:string;value:string;onChange:(bedId:string)=>void;lang?:PickerLocale}){
 const [result,setResult]=useState<{ward:string;rows:BedRow[];note:string;ready:boolean}>({ward:"",rows:[],note:"",ready:false});
 const copy=lang==="fr"?{label:"Lit",none:"Choisir",selected:"Sélection",pick:"Choisissez d'abord un service.",empty:"Aucun lit libre dans ce service.",dirty:" · pas encore nettoyé",fail:"Liste des lits indisponible."}:{label:"Bed",none:"Select",selected:"Selected",pick:"Select a ward first.",empty:"No free bed in this ward.",dirty:" · not cleaned yet",fail:"Bed list unavailable."};
 useEffect(()=>{
  let live=true;
  setResult({ward,rows:[],note:ward?"":copy.pick,ready:false});
  if(!ward)return()=>{live=false;};
  void (async()=>{
   try{
    const response=await bff<{beds:BedRow[]}>("beds","GET","board/"+ward);
    if(!live)return;
    const beds=response.ok?response.data?.beds:undefined;
    const valid=Array.isArray(beds)&&beds.every(bed=>
     bed&&uuid.test(bed.bedId)&&typeof bed.bed==="string"&&
     (bed.status==="IN_SERVICE"||bed.status==="OUT_OF_SERVICE")&&
     (bed.assignmentId===null||(typeof bed.assignmentId==="string"&&uuid.test(bed.assignmentId)))
    )&&new Set(beds.map(bed=>bed.bedId)).size===beds.length;
    const rows=valid?beds.filter(bed=>bed.status==="IN_SERVICE"&&bed.assignmentId===null):[];
    setResult({ward,rows,note:valid?(rows.length?"":copy.empty):copy.fail,ready:valid});
   }catch{if(live)setResult({ward,rows:[],note:copy.fail,ready:false});}
  })();
  return()=>{live=false;};
 },[ward,copy.pick,copy.empty,copy.fail]);
 const current=result.ward===ward;
 const rows=current?result.rows:[];
 const note=current?result.note:(ward?"":copy.pick);
 return <div className={css.picker}><label htmlFor={id} className={css.label}><span><BedMark/>{copy.label}</span><select id={id} value={value} disabled={!ward||!current||!result.ready} onChange={e=>{if(!e.target.value||rows.some(row=>row.bedId===e.target.value))onChange(e.target.value);}}><option value="">{copy.none}</option>{value&&!rows.some(row=>row.bedId===value)&&<option value={value}>{copy.selected}</option>}{rows.map(bed=><option key={bed.bedId} value={bed.bedId}>{bed.bed+(bed.waitsForCleaning?copy.dirty:"")}</option>)}</select></label>{note&&<p className={css.note} role="status">{note}</p>}</div>;
}

type NoteRow={id:string;status:string;title:string;confidential:boolean};
/** Notes of the chosen encounter from the note index route. */
export function NotePicker({id,patient,encounter,value,onChange,lang="en",label}:{id:string;patient:string;encounter:string;value:string;onChange:(noteId:string)=>void;lang?:PickerLocale;label?:string}){
 const [result,setResult]=useState<{patient:string;encounter:string;rows:NoteRow[];note:string;ready:boolean}>({patient:"",encounter:"",rows:[],note:"",ready:false});
 const copy=lang==="fr"?{label:"Note",none:"Choisir",selected:"Sélection",pick:"Choisissez d'abord la consultation.",empty:"Aucune note pour cette consultation.",fail:"Index des notes indisponible, ou accès refusé."}:{label:"Note",none:"Select",selected:"Selected",pick:"Choose the visit first.",empty:"No notes for this visit.",fail:"Note index unavailable, or access refused."};
 useEffect(()=>{
  let live=true;
  setResult({patient,encounter,rows:[],note:patient&&encounter?"":copy.pick,ready:false});
  if(!patient||!encounter)return()=>{live=false;};
  void (async()=>{
   try{
    // The service answers fifty notes at a time: every page is read, so a later note can be chosen too. A page of another visit is not used.
    const notes=await everyPage<NoteRow>("/api/clinical/longitudinal/"+patient+"/"+encounter+"/note-index",async address=>{
     const response=await fetch(address,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
     const body=response.status===200?await response.json() as {patientId?:string;encounterId?:string}:null;
     return body?.patientId===patient&&body.encounterId===encounter?body:null;
    });
    if(!live)return;
    const valid=!!notes&&notes.every(note=>note&&uuid.test(note.id)&&typeof note.title==="string"&&typeof note.status==="string"&&typeof note.confidential==="boolean")&&new Set(notes.map(note=>note.id)).size===notes.length;
    const rows=valid?notes:[];
    setResult({patient,encounter,rows,note:valid?(rows.length?"":copy.empty):copy.fail,ready:valid});
   }catch{if(live)setResult({patient,encounter,rows:[],note:copy.fail,ready:false});}
  })();
  return()=>{live=false;};
 },[patient,encounter,copy.pick,copy.empty,copy.fail]);
 const current=result.patient===patient&&result.encounter===encounter;
 const rows=current?result.rows:[];
 const note=current?result.note:(patient&&encounter?"":copy.pick);
 return <div className={css.picker}><label htmlFor={id} className={css.label}>{label??copy.label}<select id={id} value={value} disabled={!patient||!encounter||!current||!result.ready} onChange={e=>{if(!e.target.value||rows.some(row=>row.id===e.target.value))onChange(e.target.value);}}><option value="">{copy.none}</option>{value&&!rows.some(row=>row.id===value)&&<option value={value}>{copy.selected}</option>}{rows.map(row=><option key={row.id} value={row.id}>{row.title} · {stateLabel(row.status,lang)}</option>)}</select></label>{note&&<p className={css.note} role="status">{note}</p>}</div>;
}
