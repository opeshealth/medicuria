"use client";
/** Hospital settings, the questions a patient answers when registering at a consultation point (/check-in). Calls the arrivals service at
 * /api/clinical/triage/arrivals. The list starts empty: the hospital writes its own questions, in both languages. */
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {Ban,Check,ListChecks,Pencil,Plus,X} from "lucide-react";
import {CheckField,Field,FormActions,FormError,FormSection,InFrontDialog,RequiredNote} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";
import {csrfHeader} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {questionDraft,type QuestionDraft,type SelfQuestion} from "../../lib/consultation/arrivals.mjs";
import styles from "./arrivals.module.css";

type Lang="en"|"fr";
type Point={pointId:string;nameEn:string;nameFr:string};
type View={canManage:boolean;questions:SelfQuestion[]};
type Reply<T>={ok:true;data:T}|{ok:false;status:number;error:string};
const BASE="/api/clinical/triage/arrivals";
async function call<T>(path:string,body?:unknown):Promise<Reply<T>>{
 try{
  const res=await fetch(BASE+path,{method:body?"POST":"GET",cache:"no-store",credentials:"same-origin",
   headers:{Accept:"application/json",...(body?{"Content-Type":"application/json",...csrfHeader()}:{})},body:body?JSON.stringify(body):undefined});
  const value=await res.json() as {code?:unknown};
  return res.ok?{ok:true,data:value as T}:{ok:false,status:res.status,error:String(value.code??"")};
 }catch{return {ok:false,status:0,error:""};}
}

const TEXT={
 en:{title:"Self-registration questions",intro:"Questions a patient answers after scanning a consultation point’s QR code. The hospital writes them; none are supplied. With no question, the patient gives only a name and an optional phone number.",
  loading:"Loading the questions…",failed:"The questions could not be loaded.",none:"No question yet.",add:"Add a question",edit:"Edit",save:"Save",busy:"Saving…",
  position:"Order",promptEn:"Question in English",promptFr:"Question in French",kind:"Answer type",TEXT:"Short text",YES_NO:"Yes or no",CHOICE:"One choice from a list",
  choices:"Choices",choicesHint:"One per line, English | French. Example: Private insurance | Assurance privée",required:"The patient must answer",scope:"Asked at",all:"All consultation points",
  active:"Asked",inactive:"Not asked",deactivate:"Stop asking",reactivate:"Ask again",close:"Close",
  bad:{position:"Give an order from 1 to 99.",promptEn:"Write the question in English.",promptFr:"Write the question in French.",answerKind:"Choose the answer type.",choices:"Give between 1 and 12 choices."},
  stale:"Someone changed this question. The list has been read again.",forbidden:"Your role cannot change the questions.",unknown:"Not saved. Try again: nothing is recorded twice."},
 fr:{title:"Questions d’auto-enregistrement",intro:"Questions auxquelles répond un patient après avoir scanné le code QR d’un point de consultation. L’hôpital les rédige ; aucune n’est fournie. Sans question, le patient donne seulement son nom et, s’il le souhaite, son téléphone.",
  loading:"Chargement des questions…",failed:"Les questions n’ont pas pu être chargées.",none:"Aucune question pour l’instant.",add:"Ajouter une question",edit:"Modifier",save:"Enregistrer",busy:"Enregistrement…",
  position:"Ordre",promptEn:"Question en anglais",promptFr:"Question en français",kind:"Type de réponse",TEXT:"Texte court",YES_NO:"Oui ou non",CHOICE:"Un choix dans une liste",
  choices:"Choix",choicesHint:"Un par ligne, anglais | français. Exemple : Private insurance | Assurance privée",required:"Le patient doit répondre",scope:"Posée au",all:"Tous les points de consultation",
  active:"Posée",inactive:"Non posée",deactivate:"Ne plus poser",reactivate:"Poser de nouveau",close:"Fermer",
  bad:{position:"Indiquez un ordre de 1 à 99.",promptEn:"Rédigez la question en anglais.",promptFr:"Rédigez la question en français.",answerKind:"Choisissez le type de réponse.",choices:"Donnez entre 1 et 12 choix."},
  stale:"Quelqu’un a modifié cette question. La liste a été relue.",forbidden:"Votre rôle ne permet pas de modifier les questions.",unknown:"Non enregistré. Réessayez : rien n’est enregistré deux fois."}
} as const;

/** The administrator's self-registration question set (V484). It starts empty and nothing clinical is pre-filled. */
export function ArrivalQuestions({locale:lang}:{locale:Lang}){
 const t=TEXT[lang];
 const [view,setView]=useState<View|"failed"|null>(null),[points,setPoints]=useState<Point[]>([]);
 const [editing,setEditing]=useState<SelfQuestion|"new"|null>(null);
 const read=useCallback(async()=>{
  const [q,p]=await Promise.all([call<View>("/questions"),call<{points:Point[]}>("")]);
  setView(q.ok?q.data:"failed");
  if(p.ok)setPoints(p.data.points);
 },[]);
 useEffect(()=>{void read();},[read]);
 const data=view&&view!=="failed"?view:null;
 const pointName=(id:string|null)=>{if(!id)return t.all;const p=points.find(x=>x.pointId===id);return p?(lang==="fr"?p.nameFr:p.nameEn):t.all;};
 return <section className={styles.desk} aria-labelledby="arrival-questions-title">
  <div className={styles.head}><h3 id="arrival-questions-title"><ListChecks className="icon-md" aria-hidden="true"/>{t.title}</h3>
   {data?.canManage&&<button type="button" onClick={()=>setEditing("new")}><Plus className="icon-sm" aria-hidden="true"/>{t.add}</button>}</div>
  <p>{t.intro}</p>
  {view===null&&<p role="status">{t.loading}</p>}
  {view==="failed"&&<FormError message={t.failed}/>}
  {data&&(data.questions.length===0?<p>{t.none}</p>:<ul className={styles.questions}>{data.questions.map(q=><li key={q.questionId} className={styles.question}>
   <p><strong>{q.position}. {lang==="fr"?q.promptFr:q.promptEn}</strong>{q.required?" *":""}</p>
   <p>{t[q.answerKind]}{q.answerKind==="CHOICE"?": "+q.choices.map(c=>lang==="fr"?c.fr:c.en).join(", "):""} · {t.scope}: {pointName(q.pointId)} · {q.active?t.active:t.inactive}</p>
   {data.canManage&&<div className={styles.actions}><button type="button" className={actions.secondary} onClick={()=>setEditing(q)}><Pencil className="icon-sm" aria-hidden="true"/>{t.edit}</button>
    <Toggle lang={lang} question={q} onDone={read}/></div>}
  </li>)}</ul>)}
  <InFrontDialog open={editing!==null} onClose={()=>setEditing(null)} title={editing==="new"?t.add:t.edit} lang={lang}>
   {editing&&<QuestionForm lang={lang} points={points} question={editing==="new"?null:editing} onDone={async()=>{setEditing(null);await read();}}/>}
  </InFrontDialog>
 </section>;
}

/** The question as the service expects it, with the revision read, so that a change by another administrator is refused. */
function body(q:SelfQuestion,active:boolean){
 return {expectedRevision:q.revision,position:q.position,promptEn:q.promptEn,promptFr:q.promptFr,answerKind:q.answerKind,required:q.required,active,...(q.answerKind==="CHOICE"?{choices:q.choices}:{})};
}
function Toggle({lang,question:q,onDone}:{lang:Lang;question:SelfQuestion;onDone:()=>Promise<void>}){
 const t=TEXT[lang];
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 return <>
  <button type="button" className={actions.secondary} disabled={busy} onClick={async()=>{
   setBusy(true);setError("");
   const r=await call("/questions/"+q.questionId,body(q,!q.active));
   setBusy(false);
   if(!r.ok)setError(r.error==="stale_revision"?t.stale:r.status===403?t.forbidden:t.unknown);
   await onDone();
  }}>{q.active?<Ban className="icon-sm" aria-hidden="true"/>:<Check className="icon-sm" aria-hidden="true"/>}{q.active?t.deactivate:t.reactivate}</button>
  <FormError message={error}/>
 </>;
}

/** Adds or edits one question. Every edit is a new intent with a new command id; a retry of the same text keeps the id. */
function QuestionForm({lang,points,question,onDone}:{lang:Lang;points:Point[];question:SelfQuestion|null;onDone:()=>Promise<void>}){
 const t=TEXT[lang];
 const command=useRef<string|null>(null);
 const [d,setD]=useState<QuestionDraft&{pointId:string}>({position:question?.position??1,promptEn:question?.promptEn??"",promptFr:question?.promptFr??"",answerKind:question?.answerKind??"TEXT",
  choices:(question?.choices??[]).map(c=>c.en+" | "+c.fr).join("\n"),required:question?.required??false,pointId:question?.pointId??""});
 const [bad,setBad]=useState<string|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const set=(k:keyof typeof d,v:string|boolean)=>{setD(o=>({...o,[k]:v}));command.current=null;setError("");};
 async function submit(e:FormEvent){
  e.preventDefault();
  if(busy)return;
  const checked=questionDraft(d);
  if(checked.error!==null){setBad(checked.error);setError(t.bad[checked.error as keyof typeof t.bad]??t.unknown);return;}
  const v=checked.value;
  setBad(null);setBusy(true);setError("");
  command.current=command.current??uuidV4();
  const payload={position:v.position,promptEn:v.promptEn,promptFr:v.promptFr,answerKind:v.answerKind,required:v.required,...(v.answerKind==="CHOICE"?{choices:v.choices}:{})};
  const r=question?await call("/questions/"+question.questionId,{expectedRevision:question.revision,active:question.active,...payload})
   :await call("/questions",{commandId:command.current,...(d.pointId?{pointId:d.pointId}:{}),...payload});
  setBusy(false);
  if(r.ok){command.current=null;await onDone();return;}
  setError(r.error==="stale_revision"?t.stale:r.status===403?t.forbidden:t.unknown);
 }
 const err=(k:string)=>bad===k?t.bad[k as keyof typeof t.bad]:null;
 return <form className="form-stack" noValidate onSubmit={e=>void submit(e)}>
  <RequiredNote lang={lang}/>
  <FormSection legend={question?t.edit:t.add} columns={2}>
   <Field label={t.promptEn} lang={lang} required wide error={err("promptEn")}><input id="question-en" maxLength={200} value={d.promptEn} onChange={e=>set("promptEn",e.target.value)}/></Field>
   <Field label={t.promptFr} lang={lang} required wide error={err("promptFr")}><input id="question-fr" maxLength={200} value={d.promptFr} onChange={e=>set("promptFr",e.target.value)}/></Field>
   <Field label={t.kind} lang={lang} required error={err("answerKind")}><select id="question-kind" value={d.answerKind} onChange={e=>set("answerKind",e.target.value)}>
    <option value="TEXT">{t.TEXT}</option><option value="YES_NO">{t.YES_NO}</option><option value="CHOICE">{t.CHOICE}</option></select></Field>
   <Field label={t.position} lang={lang} required error={err("position")}><input id="question-position" type="number" inputMode="numeric" min={1} max={99} value={String(d.position)} onChange={e=>set("position",e.target.value)}/></Field>
   {d.answerKind==="CHOICE"&&<Field label={t.choices} lang={lang} required wide hint={t.choicesHint} error={err("choices")}><textarea id="question-choices" rows={4} value={d.choices} onChange={e=>set("choices",e.target.value)}/></Field>}
   {!question&&<Field label={t.scope} lang={lang} required><select id="question-point" value={d.pointId} onChange={e=>set("pointId",e.target.value)}>
    <option value="">{t.all}</option>{points.map(p=><option key={p.pointId} value={p.pointId}>{lang==="fr"?p.nameFr:p.nameEn}</option>)}</select></Field>}
   <CheckField label={t.required} lang={lang} checked={d.required} onChange={v=>set("required",v)}/>
  </FormSection>
  <FormError message={error}/>
  <FormActions primary={t.save} busyLabel={t.busy} busy={busy} icon={<Check className="icon-sm" aria-hidden="true"/>}
   secondary={<button type="button" className={actions.secondary} onClick={()=>void onDone()}><X className="icon-sm" aria-hidden="true"/>{t.close}</button>}/>
 </form>;
}
