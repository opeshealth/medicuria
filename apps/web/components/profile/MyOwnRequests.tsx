"use client";
/**
 * "My requests" of the profile: one button, one form and one list for what a person asks Human Resources about themselves (lib/hr/own-requests.ts).
 * Leave keeps its own tab. Somebody else always decides; the answer and its note are read here.
 */
import {Check,ClipboardList,Send} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {Badge,Field,InFrontDisclosure,Panel,StateMessage,WorklistTable} from "../dashboards/kit";
import type {Column} from "../dashboards/kit";
import {DateInput} from "../ui/DateInput";
import {call,newKey} from "../../lib/hr/client";
import type {Result} from "../../lib/hr/client";
import {enumLabel,errorKey,translate} from "../../lib/hr/i18n";
import {OWN_FIELDS,OWN_KINDS,OWN_LETTERS,ownOptions,ownRequest,ownWord,readChoices} from "../../lib/hr/own-requests";
import type {Choices,OwnKind} from "../../lib/hr/own-requests";
import {facilityToday,showTime} from "../../lib/facility-profile";
import {day,label as word,LoadFailure} from "./profile-ui";
import type {Lang} from "./profile-ui";
import styles from "./profile.module.css";

type Own={id:string;kind:string;workDate?:string|null;clockIn?:string|null;clockOut?:string|null;reason:string;status:string;decisionNote?:string|null;requestedAt:string};
type Swap={id:string;startsAt:string;templateCode:string;reason:string;status:string;version?:number;decisionNote?:string|null;createdAt?:string|null;colleagueStaffId?:string;colleagueAcceptedAt?:string|null;givenName?:string;familyName?:string};
type Letter={id:string;kind:string;status:string;createdAt:string;lastNote?:string|null;fields?:Record<string,string>};
type Question={id:string;payMonth:string;question:string;status:string;answer?:string|null;createdAt:string};

const copy={
 en:{title:"My requests",note:"Overtime, a shift swap, a transfer, a resignation, your badge, your clock times, a letter or your pay. Somebody else answers; the answer shows here.",ask:"Ask Human Resources",what:"What do you ask?",
  send:"Send the request",sent:"Request sent.",none:"You have no requests.",loading:"Loading your requests…",unlinked:"Your account is not linked to a staff record yet.",
  empty:{shift:"You have no coming shift on a published roster.",with:"Nobody else works in your department.",post:"No post is set up yet."} as Record<string,string>,
  kind:"Request",when:"Day",reason:"Why",state:"State",answer:"Answer",unread:"The choices could not be read. Close this and open it again.",
  answered:"Answered",partly:"Some of your requests could not be read.",accept:"Accept",accepted:"You accepted. It now waits for the person in charge of the roster.",asksYou:"{who} asks you to take this shift.",yourAnswer:"Your part",caption:"My requests"},
 fr:{title:"Mes demandes",note:"Heures supplémentaires, échange de garde, mutation, démission, badge, pointage, attestation ou paie. Une autre personne répond ; la réponse s’affiche ici.",ask:"Demander aux Ressources humaines",what:"Que demandez-vous ?",
  send:"Envoyer la demande",sent:"Demande envoyée.",none:"Vous n’avez aucune demande.",loading:"Chargement de vos demandes…",unlinked:"Votre compte n’est pas encore associé à un dossier du personnel.",
  empty:{shift:"Vous n’avez aucune garde à venir sur un planning publié.",with:"Personne d’autre ne travaille dans votre service.",post:"Aucun poste n’est encore défini."} as Record<string,string>,
  kind:"Demande",when:"Jour",reason:"Motif",state:"État",answer:"Réponse",unread:"Les choix n’ont pas pu être lus. Fermez et rouvrez.",
  answered:"Répondu",partly:"Certaines de vos demandes n’ont pas pu être lues.",accept:"Accepter",accepted:"Vous avez accepté. La demande attend maintenant le responsable du planning.",asksYou:"{who} vous demande de prendre cette garde.",yourAnswer:"Votre part",caption:"Mes demandes"}
};
const TONE:Record<string,"good"|"urgent"|"warning"|undefined>={APPROVED:"good",REJECTED:"urgent",SUBMITTED:"warning",REQUESTED:"warning",ISSUED:"good",ANSWERED:"good"};

function Ask({lang,onSent}:{lang:Lang;onSent:()=>void}){
 const t=copy[lang],fr=lang==="fr";
 const [choices,setChoices]=useState<Result<Choices>|null>(null);
 const [kind,setKind]=useState<OwnKind|"">("");
 const [v,setV]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);
 const [note,setNote]=useState<{ok:boolean;text:string}|null>(null);
 const key=useRef(newKey());   // renewed when the words change, so a retry after a lost answer asks once
 useEffect(()=>{const c=new AbortController();void readChoices(c.signal).then(r=>{if(!c.signal.aborted)setChoices(r);});return()=>c.abort();},[]);
 const data=choices?.ok?choices.data:null;
 const set=(k:string,x:string)=>{key.current=newKey();setNote(null);setV(o=>({...o,[k]:x}));};
 async function send(){
  if(!kind||!data||busy)return;
  const r=ownRequest(kind,v,data);
  if(!r.ok){setNote({ok:false,text:r.message[fr?1:0]});return;}
  setBusy(true);setNote(null);
  const res=await call("POST",r.path,{key:key.current,body:r.body});
  setBusy(false);
  if(!res.ok){setNote({ok:false,text:translate(lang,errorKey(res.code))});return;}
  key.current=newKey();setKind("");setV({});setNote({ok:true,text:t.sent});onSent();
 }
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void send();}}>
  <Field label={t.what} lang={lang} required><select value={kind} onChange={e=>{key.current=newKey();setNote(null);setV({});setKind(e.target.value as OwnKind|"");}}>
   <option value="">—</option>{OWN_KINDS.map(k=><option key={k} value={k}>{ownWord(k,fr)}</option>)}</select></Field>
  {kind&&OWN_FIELDS[kind].map(f=>{
   const label=f.l[fr?1:0],options=f.type==="select"&&data?ownOptions(f.k,data,iso=>showTime(iso),{fr,today:facilityToday()}):[];
   return <Field key={kind+f.k} label={label} lang={lang} required={!f.optional} hint={f.type==="select"&&data&&!options.length?t.empty[f.k]:undefined}>
    {f.type==="select"?<select value={v[f.k]??""} onChange={e=>set(f.k,e.target.value)}><option value="">—</option>{options.map(([id,word])=><option key={id} value={id}>{word}</option>)}</select>
     :f.type==="area"?<textarea rows={3} maxLength={300} value={v[f.k]??""} onChange={e=>set(f.k,e.target.value)}/>
     :<DateInput type={f.type} maxLength={f.type==="text"?200:undefined} value={v[f.k]??""} onChange={e=>set(f.k,e.target.value)}/>}</Field>;})}
  {choices&&!choices.ok&&<p className="field-error" role="alert">{t.unread}</p>}
  {note&&<p className={note.ok?undefined:"field-error"} role={note.ok?"status":"alert"}>{note.text}</p>}
  <div className={styles.actions}><button type="submit" className="button-primary" disabled={busy||!kind||!data}><Send aria-hidden="true"/>{t.send}</button></div>
 </form>;
}

export function MyOwnRequests({lang}:{lang:Lang}){
 const t=copy[lang],fr=lang==="fr";
 const [state,setState]=useState<Result<{linked:boolean;items:Own[]}>|null>(null);
 const [swaps,setSwaps]=useState<Swap[]>([]);
 const [letters,setLetters]=useState<Letter[]>([]);
 const [questions,setQuestions]=useState<Question[]>([]);
 const [me,setMe]=useState("");
 const [partly,setPartly]=useState(false);
 const [note,setNote]=useState<{ok:boolean;text:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const keys=useRef<Record<string,string>>({});   // one key for each swap, so a retry accepts once
 const [tick,setTick]=useState(0);
 const [open,setOpen]=useState(false);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  const c=new AbortController();setPartly(false);
  void call<{linked:boolean;items:Own[]}>("GET","me/requests",{signal:c.signal}).then(r=>{if(!c.signal.aborted)setState(r);});
  void call<{items?:Letter[]}>("GET","me/staff-records",{signal:c.signal}).then(r=>{if(c.signal.aborted)return;if(r.ok)setLetters((r.data.items??[]).filter(x=>x.kind==="letters"));else setPartly(true);});
  // The swaps are kept with the roster and the questions with payroll. Payroll reads everybody's questions, so the own staff file is named.
  void readChoices(c.signal).then(async r=>{
   if(c.signal.aborted)return;
   if(!r.ok){setPartly(true);return;}
   const staffId=r.data.staffId;
   if(!staffId)return;
   setMe(staffId);
   const [own,asked]=await Promise.all([call<{items?:Swap[]}>("GET","roster-swaps",{signal:c.signal,query:{staffId,size:50}}),call<{items?:(Question&{staffId:string})[]}>("GET","pay-questions",{signal:c.signal,query:{staffId,size:100}})]);
   if(c.signal.aborted)return;
   if(own.ok)setSwaps(own.data.items??[]);
   if(asked.ok)setQuestions((asked.data.items??[]).filter(x=>x.staffId===staffId));
   if(!own.ok||!asked.ok)setPartly(true);});
  return()=>c.abort();
 },[tick]);
 /** The colleague's own part of a swap (POST /roster-swaps/{id}/accept). The person in charge of the roster still decides. */
 async function accept(x:Swap){
  if(busy)return;
  setBusy(true);setNote(null);
  const r=await call("POST","roster-swaps/"+x.id+"/accept",{key:keys.current[x.id]??=newKey(),body:{expectedVersion:x.version}});
  setBusy(false);
  setNote(r.ok?{ok:true,text:t.accepted}:{ok:false,text:translate(lang,errorKey(r.code))});
  if(r.ok||r.code==="stale_version"){delete keys.current[x.id];reload();}
 }
 type Line={id:string;kind:string;when:string;reason:string;status:string;answer:string;at:string;swap?:Swap};
 const hours=(x:Own)=>x.clockIn||x.clockOut?` ${x.clockIn?.slice(0,5)??"—"}–${x.clockOut?.slice(0,5)??"—"}`:"";
 const lines:Line[]=[...(state?.ok?state.data.items??[]:[]).map((x):Line=>({id:x.id,kind:x.kind,when:x.workDate?day(x.workDate)+hours(x):"—",reason:x.reason,status:x.status,answer:x.decisionNote||"—",at:x.requestedAt})),
  ...swaps.map((x):Line=>{const asked=!!me&&x.colleagueStaffId===me;
   return {id:x.id,kind:"SWAP",when:showTime(x.startsAt),reason:asked?t.asksYou.replace("{who}",[x.givenName,x.familyName].filter(Boolean).join(" "))+" "+x.reason:x.reason,status:x.status==="REQUESTED"?"SUBMITTED":x.status,answer:x.decisionNote||"—",at:x.createdAt??"",
    swap:asked&&x.status==="REQUESTED"&&!x.colleagueAcceptedAt&&x.version!==undefined?x:undefined};}),
  ...letters.map((x):Line=>({id:x.id,kind:"LETTER",when:"—",reason:[OWN_LETTERS[x.fields?.kind??""]?.[fr?1:0],x.fields?.for].filter(Boolean).join(" · ")||"—",status:x.status,answer:x.status==="REJECTED"&&x.lastNote||"—",at:x.createdAt})),
  ...questions.map((x):Line=>({id:x.id,kind:"PAY_QUESTION",when:String(x.payMonth).slice(0,7),reason:x.question,status:x.status==="OPEN"?"SUBMITTED":x.status,answer:x.answer||"—",at:x.createdAt}))].sort((a,b)=>Number(!!b.swap)-Number(!!a.swap)||b.at.localeCompare(a.at));   // what waits for this person comes first
 const columns:Column<Line>[]=[
  {key:"kind",label:t.kind,render:r=>ownWord(r.kind,fr)},{key:"when",label:t.when,render:r=>r.when},{key:"reason",label:t.reason,render:r=>r.reason},
  {key:"state",label:t.state,render:r=><Badge tone={TONE[r.status]}>{r.status==="ISSUED"?word(r.status,lang):r.status==="ANSWERED"?t.answered:enumLabel(lang,"leave",r.status)}</Badge>},{key:"answer",label:t.answer,render:r=>r.answer},
  // The column is there only while a colleague waits for this person's yes.
  ...(lines.some(x=>x.swap)?[{key:"part",label:t.yourAnswer,render:(r:Line)=>r.swap?<button type="button" className="button-secondary" disabled={busy} onClick={()=>void accept(r.swap!)}><Check aria-hidden="true"/>{t.accept}</button>:"—"}]:[])];
 return <Panel title={t.title} icon={ClipboardList} description={t.note} action={<InFrontDisclosure label={t.ask} icon={Send} title={t.ask} lang={lang} onOpenChange={setOpen}>{open&&<Ask lang={lang} onSent={reload}/>}</InFrontDisclosure>}>
  {note&&<p className={note.ok?undefined:"field-error"} role={note.ok?"status":"alert"}>{note.text}</p>}
  {partly&&<p className={styles.quiet} role="status">{t.partly}</p>}
  {!state&&<StateMessage kind="loading" message={t.loading}/>}
  {state&&!state.ok&&<LoadFailure failure={state} lang={lang} onRetry={reload}/>}
  {state?.ok&&!state.data.linked&&<StateMessage kind="unavailable" message={t.unlinked}/>}
  {state?.ok&&state.data.linked&&(lines.length?<WorklistTable caption={t.caption} columns={columns} rows={lines} rowKey={r=>r.id}/>:<StateMessage kind="empty" message={t.none}/>)}
 </Panel>;
}
