"use client";
/**
 * "Cancel or keep": what is still open when a doctor ends a stay (discharge or death), line by line. Nothing is chosen beforehand and nothing is cancelled
 * without a press on Save; a line without a decision stays open. Signing the discharge or the death never waits for this list.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {Save} from "lucide-react";
import {bff,uuid} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {serverMessage} from "../../lib/clinical/server-message";
import {api} from "../../lib/blood-bank/client";
import {get} from "../surgery-and-theatre/theatre-data";
import {post} from "../surgery-and-theatre/cssd-data";
import {bloodLines,decided,outcomeText,parseStayWork,stayWork,theatreLines,type StayDecision,type StayItem,type StayLine,type StayWorkRead} from "../../lib/clinical/stay-work.mjs";
import act from "../shared-pickers/actions.module.css";

const TEXT={
 en:{title:"Cancel or keep what is still open",reading:"Reading open work…",none:"No open test, task, operation or blood request.",cancel:"Cancel",keep:"Keep",save:"Save these decisions",
  note:"Nothing is cancelled by itself. What you do not decide stays open. You can sign without deciding.",choose:"Choose Cancel or Keep for at least one line.",failed:"Not saved: "},
 fr:{title:"Annuler ou garder ce qui est en cours",reading:"Lecture du travail en cours…",none:"Aucun examen, tâche, opération ni demande de sang en cours.",cancel:"Annuler",keep:"Garder",save:"Enregistrer ces décisions",
  note:"Rien n’est annulé automatiquement. Ce que vous ne décidez pas reste en cours. Vous pouvez signer sans décider.",choose:"Choisissez Annuler ou Garder pour au moins une ligne.",failed:"Non enregistré : "},
} as const;
const GROUP=50;
const isElsewhere=(x:{kind:string})=>x.kind==="theatre"||x.kind==="blood";
type Read={clinical:StayWorkRead|null;theatre:StayItem[]|null;blood:StayItem[]|null};

export function StayOpenWork({patient,encounter,lang}:{patient:string;encounter:string;lang:"en"|"fr"}){
 const known=uuid.test(patient)&&uuid.test(encounter);
 // Another patient starts with an empty form: a decision never moves to somebody else's work.
 return known?<Lines key={patient+encounter} patient={patient.toLowerCase()} encounter={encounter.toLowerCase()} lang={lang}/>:null;
}
function Lines({patient,encounter,lang}:{patient:string;encounter:string;lang:"en"|"fr"}){
 const t=TEXT[lang],route="stay-work/"+patient+"/"+encounter;
 const [read,setRead]=useState<Read|null>(null),[choice,setChoice]=useState<Record<string,StayDecision|undefined>>({});
 const [busy,setBusy]=useState(false),[said,setSaid]=useState<string[]>([]),[error,setError]=useState("");
 /** One command for each intent, kept until it is done, so a second press after a lost answer repeats and does not double. */
 const commands=useRef(new Map<string,string>()),live=useRef(true);
 const command=(intent:string)=>{let id=commands.current.get(intent);if(!id){id=uuidV4();commands.current.set(intent,id);}return id;};
 const load=useCallback(async()=>{
  const [c,th,b]=await Promise.all([bff<unknown>("beds","GET",route),get<unknown>("patients/"+patient+"/still-booked"),api<unknown>("GET","requests",{query:{patientRef:patient,limit:200}})]);
  if(live.current)setRead({clinical:c.ok?parseStayWork(c.data,patient,encounter):null,theatre:th.ok?theatreLines(th.data):null,blood:b.ok?bloodLines(b.data):null});
 },[route,patient,encounter]);
 useEffect(()=>{live.current=true;void load();return()=>{live.current=false;};},[load]);
 if(!read)return <p role="status">{t.reading}</p>;
 const view=stayWork(read.clinical,read.theatre,read.blood,lang);

 /** Theatre and the blood bank are asked first. Whoever may not cancel there asks the department instead. Returns the error code, or null. */
 const elsewhere=async(x:StayLine):Promise<string|null>=>{
  if(x.kind==="theatre")return x.direct
   ?post("cases/"+x.id+"/cancel",{commandId:command("cancel"+x.key+x.version),expectedVersion:x.version,reason:lang==="fr"?"Séjour terminé":"Stay ended"})
   :post("cases/"+x.id+"/stay-ended",{commandId:command("ask"+x.key+x.version)});
  const own=await api("POST","request-decision/"+x.id,{body:{commandId:command("cancel"+x.key+x.version),expectedVersion:x.version,action:"CANCEL"}});
  if(own.ok)return null;
  // Only the doctor who asked for the blood may cancel it; for anybody else the bank is told that the stay ended.
  if(own.error!=="capability_denied")return own.error;
  const told=await api("POST","request-stay-ended/"+x.id,{body:{commandId:command("ask"+x.key+x.version)}});
  return told.ok?null:told.error;
 };
 const save=async()=>{
  if(busy)return;
  const chosen=decided(view.lines,choice);
  if(!chosen.length){setError(t.choose);return;}
  setBusy(true);setError("");setSaid([]);
  const line=new Map(view.lines.map(x=>[x.key,x])),missed:string[]=[],words:string[]=[],finished:string[]=[],outside:typeof chosen=[];
  for(const d of chosen.filter(isElsewhere)){
   const x=line.get(d.kind+d.id)!,code=d.decision==="CANCEL"?await elsewhere(x):null;
   if(code)missed.push(x.text+": "+serverMessage(code,lang));else outside.push(d);
  }
  // Small groups: one message to the server stays under its size limit, and a group that failed is sent again exactly as it was.
  const inside=chosen.filter(d=>!isElsewhere(d)),groups=[outside];
  for(let i=0;i<inside.length;i+=GROUP)groups.push(inside.slice(i,i+GROUP));
  for(const lines of groups){
   if(!lines.length)continue;
   const intent="save"+JSON.stringify(lines),id=command(intent);
   const r=await bff<{items:{kind:string;id:string;outcome:string}[]}>("beds","POST",route,{body:{commandId:id,lines},idempotencyKey:id});
   if(!r.ok){missed.push(serverMessage(r.error,lang));continue;}
   const items=Array.isArray(r.data?.items)?r.data.items:[];
   words.push(...items.map(i=>(line.get(i.kind+i.id)?.text??"")+": "+outcomeText(i.outcome,lang)));
   if(items.some(i=>i.outcome==="NOT_DONE_YET"))continue;
   commands.current.delete(intent);finished.push(...lines.map(d=>d.kind+d.id));
  }
  if(!live.current)return;
  setSaid(words);
  if(missed.length)setError(t.failed+missed.join("; "));
  // An unfinished decision stays chosen, so Save can be pressed again.
  setChoice(c=>Object.fromEntries(Object.entries(c).filter(([k])=>!finished.includes(k))));
  if(finished.length)await load();
  if(live.current)setBusy(false);
 };
 if(view.none&&!said.length)return <p role="status">{t.none}</p>;
 return <section aria-label={t.title} data-stay-open-work="">
  <p><b>{t.title}</b></p>
  {view.lines.map(x=><fieldset key={x.key} disabled={busy}><legend>{x.text}</legend>
   {(["CANCEL","KEEP"] as const).filter(d=>d==="KEEP"||x.mayCancel).map(d=><label key={d}><input type="radio" name={"stay-work-"+x.key} checked={choice[x.key]===d} onChange={()=>setChoice(c=>({...c,[x.key]:d}))}/> {d==="CANCEL"?t.cancel:t.keep} </label>)}
   {x.why&&<small>{x.why}</small>}
  </fieldset>)}
  {view.gaps.map(g=><p key={g}>{g}</p>)}
  {view.lines.length>0&&<button type="button" className={act.secondary} disabled={busy} onClick={()=>void save()}><Save size={20} aria-hidden="true"/>{t.save}</button>}
  <div role="status">{said.map(w=><p key={w}>{w}</p>)}</div>
  {error&&<p role="alert">{error}</p>}
  <p><small>{t.note}</small></p>
 </section>;
}
