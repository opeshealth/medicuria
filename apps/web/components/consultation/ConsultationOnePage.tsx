"use client";
/**
 * The consultation on one page, as drawn (2-doctor.html `onePage`), and the same cards one step at a time ("Step view", `journeyPage`).
 * Left: triage, vital signs, safety. Middle: history and examination, diagnosis and plan. Right: prescription, laboratory, imaging, blood.
 * It draws and asks; it holds no clinical rule. What is written goes into the visit's real note (use-visit-note), requests go through the same
 * commands as the full forms (ConsultationDrawers), and a request that needs answers (dose, safety questions, consent) opens its form.
 */
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {Activity,AlertTriangle,ArrowLeft,ArrowRight,Check,CheckCircle2,Circle,ClipboardCheck,ClipboardList,Clock,Droplet,FlaskConical,Gauge,HeartPulse,PenLine,Pill,Plus,Radiation,RefreshCw,Save,
 Send,ShieldCheck,Stethoscope,Thermometer,Undo2,Weight,Wind,X,type LucideIcon} from "lucide-react";
import {call} from "../../lib/content/client";
import {fetchTwice} from "../../lib/read-again.mjs";
import {api as bloodApi} from "../../lib/blood-bank/client";
import {showTime} from "../../lib/facility-profile";
import {stateLabel} from "../../lib/clinical/server-message";
import {sellingUnitLabel} from "../../lib/pharmacy/selling-unit.mjs";
import {routeWords} from "../../lib/medication/route-words.mjs";
import {NOTE_LIMITS,type NoteField} from "../../lib/consultation/visit-note.mjs";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {useBloodOptions} from "../../lib/blood-bank/options";
import {bloodProducts} from "../dashboards/doctor/drawn/TransfusionRequestForm";
import type {OfferedExam} from "../imaging/OfferedImagingPicker";
import type {ConsultationDesk,DrawerKind} from "./ConsultationDrawers";
import {notSavedMessage} from "./drawer-commands";
import {SearchPick} from "./SearchPick";
import {icd10Words} from "./use-icd10";
import type {VisitNoteDesk} from "./use-visit-note";

type Lang="en"|"fr";
type Tone="critical"|"good"|"warning"|"urgent";
/** One request of this visit with where it stands; `view` opens its result or report. */
export type RequestLine={key:string;what:string;state:string;tone?:Tone;result?:string;view?:ReactNode};
export type VitalTile={key:string;label:string;value:string|null;unit:string;at:string;abnormal:boolean;critical:boolean;/** Not all readings of this sign could be read: said in words, never shown as a value or as none. */unread?:boolean;/** How it was measured, shown under the value: "on oxygen". */note?:string};
/** null: being read; a node: why it is not shown (not permitted, failed), never an empty list. */
type Lines={lines:RequestLine[]}|{say:ReactNode};

const T={
 en:{triage:"Triage",vitals:"Vital signs",record:"Record",safety:"Safety and background",note:"History and examination",dx:"Diagnosis and plan",rx:"Prescription",lab:"Laboratory",img:"Imaging",blood:"Blood",
  history:"History — starts from the triage answers",exam:"Examination findings",plan:"Plan and advice to the patient",more:"Title and assessment",
  findDx:"Search diagnosis (ICD-10)…",findRx:"Search medicines…",findLab:"Search laboratory tests…",findImg:"Search scans and X-rays…",findBlood:"Order blood or cross-match…",
  noMatch:"Nothing matches.",noMeds:"No medicine is approved in the hospital’s list yet. Ask the pharmacist to add it.",noLabs:"No test is approved in the laboratory’s list yet. Ask the laboratory manager to add it.",noExams:"No examination is set up for this hospital yet. Ask the administrator, or write it in the full form.",otherDx:"Other diagnosis: type its code",fullForm:"Open the full form",reading:"Reading the list…",unread:"The list could not be read. This does not mean it is empty.",
  certainty:"Certainty",CONFIRMED:"Confirmed",PROVISIONAL:"Provisional",SUSPECTED:"Suspected",recordDx:"Record",remove:"Remove",chosen:"{n} chosen",
  question:"Question for the radiologist",bloodNote:"The blood bank reserves the units after the cross-match.",send:"Send requests",send1:"Send 1 request",sendN:"Send {n} requests",
  sendNone:"Choose a test, a scan or a blood product first.",needsForm:"The imaging request opens for its safety questions.",
  none:"None ordered.",noneRx:"None prescribed.",noVital:"Not recorded",critical:"Critical value",abnormal:"Out of range",
  asYouType:"Saved as you type.",readingNote:"Reading the note…",saving:"Saving…",saved:"Saved",waiting:"Not saved yet",signed:"Signed. A signed note no longer changes.",another:"Write another note",
  retry:"Try again",conflict:"This note was changed elsewhere since you opened it. Nothing was overwritten.",mine:"Keep this text",stored:"Use the saved text",
  bar:"Actions for this patient",holds:"What this visit holds",notes:"Notes",tests:"Tests",diagnosis:"Diagnosis",yes:"Saved for this visit",no:"Not yet saved",
  draft:"Save draft",draftSaved:"Draft saved.",draftNone:"Nothing is written yet.",
  steps:"Consultation in six steps",s0:"Review",s1:"History & exam",s2:"Lab & imaging",s3:"Results",s4:"Diagnosis & prescription",s5:"Finish",back:"Back",next:"Next: {s}",
  theNote:"Saved as you type. This text is the note — nothing is typed twice.",noTests:"No tests needed",request:"Request",result:"Result",state:"State",open:"Open",noResults:"No request in this visit.",
  check:"Check, then sign",part:"Part",what:"What will be signed",empty:"Nothing recorded",unsent:"Chosen, not sent: {l}"},
 fr:{triage:"Triage",vitals:"Constantes",record:"Saisir",safety:"Sécurité et antécédents",note:"Anamnèse et examen",dx:"Diagnostic et conduite à tenir",rx:"Ordonnance",lab:"Laboratoire",img:"Imagerie",blood:"Sang",
  history:"Anamnèse — part des réponses du triage",exam:"Résultats de l’examen clinique",plan:"Conduite à tenir et conseils au patient",more:"Titre et évaluation",
  findDx:"Rechercher un diagnostic (CIM-10)…",findRx:"Rechercher des médicaments…",findLab:"Rechercher des analyses…",findImg:"Rechercher des examens et radiographies…",findBlood:"Commander du sang ou une épreuve de compatibilité…",
  noMatch:"Aucune correspondance.",noMeds:"Aucun médicament n’est encore approuvé dans la liste de l’hôpital. Demandez au pharmacien de l’ajouter.",noLabs:"Aucune analyse n’est encore approuvée dans la liste du laboratoire. Demandez au responsable du laboratoire de l’ajouter.",noExams:"Aucun examen n’est encore configuré pour cet hôpital. Demandez à l’administrateur, ou écrivez-le dans le formulaire complet.",otherDx:"Autre diagnostic : saisir son code",fullForm:"Ouvrir le formulaire complet",reading:"Lecture de la liste…",unread:"La liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.",
  certainty:"Certitude",CONFIRMED:"Confirmé",PROVISIONAL:"Provisoire",SUSPECTED:"Suspecté",recordDx:"Enregistrer",remove:"Retirer",chosen:"{n} choisi(s)",
  question:"Question au radiologue",bloodNote:"La banque de sang réserve les poches après l’épreuve de compatibilité.",send:"Envoyer les demandes",send1:"Envoyer 1 demande",sendN:"Envoyer {n} demandes",
  sendNone:"Choisissez d’abord une analyse, un examen ou un produit sanguin.",needsForm:"La demande d’imagerie s’ouvre pour ses questions de sécurité.",
  none:"Aucune demande.",noneRx:"Aucune prescription.",noVital:"Non mesuré",critical:"Valeur critique",abnormal:"Hors norme",
  asYouType:"Enregistré au fil de la saisie.",readingNote:"Lecture de la note…",saving:"Enregistrement…",saved:"Enregistré",waiting:"Pas encore enregistré",signed:"Signée. Une note signée ne change plus.",another:"Écrire une autre note",
  retry:"Réessayer",conflict:"Cette note a été modifiée ailleurs depuis son ouverture. Rien n’a été remplacé.",mine:"Garder ce texte",stored:"Prendre le texte enregistré",
  bar:"Actions pour ce patient",holds:"Ce que contient cette consultation",notes:"Notes",tests:"Examens",diagnosis:"Diagnostic",yes:"Enregistré pour cette consultation",no:"Pas encore enregistré",
  draft:"Enregistrer le brouillon",draftSaved:"Brouillon enregistré.",draftNone:"Rien n’est encore écrit.",
  steps:"La consultation en six étapes",s0:"Revue",s1:"Anamnèse et examen",s2:"Labo et imagerie",s3:"Résultats",s4:"Diagnostic et ordonnance",s5:"Terminer",back:"Retour",next:"Suivant : {s}",
  theNote:"Enregistré au fil de la saisie. Ce texte est la note : rien n’est saisi deux fois.",noTests:"Aucun examen nécessaire",request:"Demande",result:"Résultat",state:"État",open:"Ouvrir",noResults:"Aucune demande dans cette consultation.",
  check:"Vérifier, puis signer",part:"Partie",what:"Ce qui sera signé",empty:"Rien d’enregistré",unsent:"Choisi, non envoyé : {l}"},
} as const;
const STEP_ICONS:readonly LucideIcon[]=[ClipboardCheck,Stethoscope,FlaskConical,ClipboardList,Pill,PenLine];
const VITAL_ICONS:Record<string,LucideIcon>={temp:Thermometer,bp:Gauge,pulse:HeartPulse,spo2:Activity,resp:Wind,wt:Weight};

/** The drawn card (`panelbox`): the navy number, the icon, the title and what stands at its right. */
function Box({n,icon:Icon,title,extra,children,card}:{n:ReactNode;icon:LucideIcon;title:string;extra?:ReactNode;children:ReactNode;card:string}){
 return <section className="cv1-box" aria-labelledby={"cv1-"+card} data-consult-card={card}>
  <div className="cv1-head"><span className="cv1-n" aria-hidden="true">{n}</span><Icon className="cv1-icon" aria-hidden="true"/><h3 id={"cv1-"+card}>{title}</h3>{extra}</div>
  {children}
 </section>;
}
/** Requests already sent, each with its state and, once released, its result. */
function Sent({of,none}:{of:Lines;none?:string}){
 if("say" in of)return <div className="cv1-say">{of.say}</div>;
 if(!of.lines.length)return none?<p className="cv1-muted">{none}</p>:null;
 return <ul className="cv1-lines">{of.lines.map(r=><li key={r.key} data-tone={r.tone}><span className="cv1-line-name">{r.what}</span>
  <span className="cv1-state" data-tone={r.tone??"wait"}>{r.tone==="urgent"||r.tone==="critical"?<AlertTriangle aria-hidden="true"/>:r.tone?<Check aria-hidden="true"/>:<Clock aria-hidden="true"/>}{r.result??r.state}</span>{r.view}</li>)}</ul>;
}
/** Chosen and not sent yet, with the way to take it back. */
function Chosen({items,icon:Icon,remove}:{items:{id:string;label:string}[];icon:LucideIcon;remove:(id:string)=>[string,()=>void]}){
 return items.length?<ul className="cv1-lines">{items.map(x=>{const [word,off]=remove(x.id);return <li key={x.id}><Icon aria-hidden="true"/><span className="cv1-line-name">{x.label}</span>
  <button type="button" className="cv1-x" aria-label={word+" "+x.label} onClick={off}><X aria-hidden="true"/></button></li>;})}</ul>:null;
}

export type OnePageProps={
 /** true while the visit is still being opened and the page is out of sight. */
 opening?:boolean;
 lang:Lang;view:"one"|"steps";step:number;onStep:(n:number)=>void;patientId:string;
 desk:ConsultationDesk;note:VisitNoteDesk;openForm:(kind:Exclude<DrawerKind,null>)=>void;openBlood:(product?:string)=>void;bloodTurn:number;
 triage:ReactNode;vitals:VitalTile[]|null;safety:ReactNode;
 diagnoses:Lines;prescriptions:Lines;labs:Lines;scans:Lines;
 holds:{note:boolean;tests:boolean;dx:boolean;rx:boolean};
 noTests?:{on:boolean;set:(on:boolean)=>void};
 /** Told what is chosen and not sent, by name. */
 onUnsent?:(names:string[])=>void;
 /** Refer, Document, Follow-up, Admit and Pause, as the page already offers them. */
 actions:ReactNode;finish:ReactNode;
};
type Formulary={id:string;versionNo:number;productCode:string;productDisplayEn?:string;formulation:string;route:string};

export function ConsultationOnePage(p:OnePageProps){
 const {lang,desk,note,view,step}=p,t=T[lang],s=note.state;
 const [said,setSaid]=useState<{ok:boolean;msg:string}|null>(null),[saving,setSaving]=useState(false);
 const say=(ok:boolean,msg:string)=>setSaid({ok,msg});

 // The approved medicines, searched on the server as the words change.
 const [meds,setMeds]=useState<Formulary[]|"reading"|"failed">("reading"),medRun=useRef(0),medWords=useRef(""),medTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const findMeds=useCallback((q:string)=>{
  clearTimeout(medTimer.current);const run=++medRun.current;medWords.current=q.trim();
  medTimer.current=setTimeout(()=>{void fetchTwice("/api/content/proxy/formulary?status=APPROVED&size=100"+(q.trim()?"&q="+encodeURIComponent(q.trim()):""),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(r=>{const v=r.status===200?r.body as {items?:Formulary[]}|null:null;if(run===medRun.current)setMeds(Array.isArray(v?.items)?v.items:"failed");});},q?300:0);
 },[]);
 useEffect(()=>()=>{medRun.current++;clearTimeout(medTimer.current);},[]);
 // The examinations this hospital offers.
 const [exams,setExams]=useState<OfferedExam[]|"reading"|"failed">("reading"),[examTurn,setExamTurn]=useState(0);
 useEffect(()=>{const c=new AbortController();
  void call<{items:OfferedExam[]}>("GET","stock-list/imaging/offered",{signal:c.signal}).then(r=>{if(!c.signal.aborted)setExams(r.ok&&Array.isArray(r.data?.items)?r.data.items:"failed");});
  return()=>c.abort();},[examTurn]);
 const examName=(e:OfferedExam)=>lang==="fr"&&e.examFr?e.examFr:e.examEn;
 // Blood already asked for this patient, from the blood bank itself.
 const bloodOn=useModuleOn("M15"),[blood,setBlood]=useState<Lines>({say:t.reading}),bloodOffer=useBloodOptions(),products=bloodProducts(lang),{patientId,bloodTurn}=p;
 useEffect(()=>{let live=true;
  void bloodApi<{requestId:string;product:string;units:number;status:string;createdAt:string}[]>("GET","requests",{query:{patientRef:patientId.toLowerCase(),limit:200}}).then(r=>{
   if(!live)return;
   if(!r.ok||!Array.isArray(r.data)){setBlood({say:T[lang].unread});return;}
   const names=bloodProducts(lang);
   // The newest five: the card is for this consultation; the rest is in the blood bank's own list.
   setBlood({lines:[...r.data].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,5).map(x=>({key:x.requestId,
    what:(names.find(y=>y.code===x.product)?.label??stateLabel(x.product,lang))+" × "+x.units+" · "+showTime(x.createdAt),state:stateLabel(x.status,lang)}))});
  });
  return()=>{live=false;};
 },[patientId,bloodTurn,lang,bloodOffer]);

 // The page opens ready to write: the cursor stands in the history, unless the doctor is already somewhere else. On a phone the page stays at its top,
 // where the reason, the vital signs and the allergies are.
 const page=useRef<HTMLDivElement>(null),placed=useRef(false);
 useEffect(()=>{
  // While the visit is still being opened the page is out of sight (EncounterOverview); the cursor waits for it.
  if(placed.current||s.phase==="loading"||p.opening)return;
  placed.current=true;
  const at=document.activeElement;
  if(view!=="one"||s.phase==="signed"||!window.matchMedia("(min-width:1024px)").matches||(at&&at!==document.body&&!at.matches("main,h1")))return;
  page.current?.querySelector<HTMLTextAreaElement>('[data-note-field="history"]')?.focus({preventScroll:true});
 },[s.phase,view,p.opening]);

 const labs=desk.lab.selected.length,scans=desk.img.exam?1:0,waiting=labs+scans;
 /** Tests go at once; the scan's request opens for the safety questions radiology needs before it may be sent. */
 const send=async()=>{
  setSaid(null);
  if(!waiting){say(false,t.sendNone);return;}
  if(labs&&!await desk.lab.send())return;
  if(scans){p.openForm("img");say(true,t.needsForm);}
 };
 const saveDraft=async()=>{
  setSaid(null);setSaving(true);
  try{
   // A diagnosis chosen on the page is part of the draft; the refusal of either is said, never hidden by the other.
   const dxChosen=desk.dx.code!=="",dx=dxChosen?await desk.dx.send():true,wrote=await note.flush();
   if(wrote&&dx)say(true,s.created||s.dirty||dxChosen?t.draftSaved:t.draftNone);
  }finally{setSaving(false);}
 };

 const failure=s.refusal?notSavedMessage(s.refusal.kind==="unknown"?{kind:"unknown",status:s.refusal.status}:{kind:"refused",status:s.refusal.status,code:s.refusal.code},lang):"";
 const noteSays=s.phase==="conflict"?<div className="cv1-fail" role="alert"><AlertTriangle aria-hidden="true"/><span>{t.conflict}</span>
   <button type="button" className="cvw-secondary" onClick={()=>void note.resolve("mine")}><PenLine aria-hidden="true"/>{t.mine}</button>
   <button type="button" className="cvw-secondary" onClick={()=>void note.resolve("stored")}><Undo2 aria-hidden="true"/>{t.stored}</button></div>
  :s.phase==="failed"?<div className="cv1-fail" role="alert"><AlertTriangle aria-hidden="true"/><span>{failure}</span>
   <button type="button" className="cvw-secondary" onClick={()=>void note.flush()}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>
  :<p className="cv1-saved" role="status" data-note-state={s.phase}>{s.phase==="signed"?<><CheckCircle2 aria-hidden="true"/>{t.signed} <button type="button" className="cv1-link" onClick={()=>note.another()}><Plus aria-hidden="true"/>{t.another}</button></>
   // The boxes are locked and empty until the stored note is there: that is said, or it looks like a note without text.
   :s.phase==="loading"?t.readingNote:s.phase==="saving"?t.saving:s.phase==="dirty"?t.waiting:s.phase==="saved"?<><CheckCircle2 aria-hidden="true"/>{t.saved}{s.savedAt?" · "+showTime(new Date(s.savedAt).toISOString()):""}</>:t.asYouType}</p>;
 const area=(field:NoteField,label:string,size:"h"|"p"|"s")=><textarea className="cv1-area" data-size={size} data-note-field={field} aria-label={label} placeholder={label} maxLength={NOTE_LIMITS[field]}
  readOnly={s.phase==="loading"||s.phase==="signed"||s.signing} value={s.fields[field]} onChange={e=>note.set({[field]:e.target.value})} onBlur={()=>{if(s.dirty&&s.phase!=="conflict")void note.flush();}}/>;
 const formLink=(kind:Exclude<DrawerKind,null>,word:string)=><button type="button" className="cv1-link" data-open-drawer={kind} onClick={()=>p.openForm(kind)}><Plus aria-hidden="true"/>{word}</button>;
 // A list that could not be read offers a second read on the spot; it never stays unread for the whole visit.
 const listState=(v:unknown,again?:()=>void)=>v==="reading"||v===null?t.reading:v!=="failed"?undefined:!again?t.unread
  :<>{t.unread} <button type="button" className="cv1-link" onClick={again}><RefreshCw aria-hidden="true"/>{t.retry}</button></>;
 const count=(n:number)=>n?<span className="cv1-muted">{t.chosen.replace("{n}",String(n))}</span>:null;

 const triage=<Box n="1" icon={ClipboardCheck} title={t.triage} card="triage">{p.triage}</Box>;
 const vitals=<Box n={<Check/>} icon={HeartPulse} title={t.vitals} card="vitals" extra={formLink("vitals",t.record)}>
  {p.vitals===null?<p className="cv1-muted" role="status">{t.reading}</p>:<ul className="cv1-vitals">{p.vitals.map(v=>{const I=VITAL_ICONS[v.key]??Activity;
   return <li key={v.key} data-abnormal={v.abnormal||v.critical||undefined} title={v.at||undefined}><I aria-hidden="true"/><span>{v.label}<b>{v.unread?(lang==="fr"?"Non lu":"Not read"):v.value===null?"—":v.value+(v.unit?" "+v.unit:"")}</b>{v.note&&<span data-vital-note="">{v.note}</span>}
    {!v.unread&&(v.value===null||v.critical||v.abnormal)&&<span className="visually-hidden">{v.value===null?t.noVital:v.critical?t.critical:t.abnormal}</span>}</span></li>;})}</ul>}</Box>;
 const safety=<Box n="!" icon={AlertTriangle} title={t.safety} card="safety">{p.safety}</Box>;
 const history=<Box n="2" icon={Stethoscope} title={t.note} card="note" extra={<button type="button" className="cv1-link" data-open-drawer="note" onClick={()=>p.openForm("note")}><PenLine aria-hidden="true"/>{t.more}</button>}>
  <div className="cv1-areas">{area("history",t.history,"h")}{area("examination",t.exam,"h")}</div>{noteSays}{view==="steps"&&<p className="cv1-muted">{t.theNote}</p>}</Box>;
 // The hospital's ICD-10 list, or the short common list; the card says which.
 const dxList=desk.dx.list,dxRows=typeof dxList.rows==="string"?[]:dxList.rows,dxSource=icd10Words(dxList,lang==="fr");
 const diagnosis=<Box n="3" icon={ClipboardList} title={t.dx} card="dx">
  <SearchPick name="dx" label={t.findDx} icon={ClipboardList} empty={t.noMatch} filter={false} onQuery={dxList.find} state={listState(dxList.rows)} options={dxRows.map(d=>({id:d.code,label:d[lang],detail:d.code,chosen:desk.dx.code===d.code}))}
   onPick={code=>{const d=dxRows.find(x=>x.code===code);if(d)desk.dx.choose(d.code,d[lang]);}} more={formLink("dx",t.otherDx)}/>
  {dxSource&&<p className="cv1-muted" data-dx-source={dxList.source}>{dxSource}</p>}
  {desk.dx.code&&<div className="cv1-dx" data-dx-chosen=""><span className="cv1-line-name">{desk.dx.code} · {desk.dx.display}</span>
   <select aria-label={t.certainty} value={desk.dx.certainty} onChange={e=>desk.dx.setCertainty(e.target.value)}>{(["CONFIRMED","PROVISIONAL","SUSPECTED"] as const).map(c=><option key={c} value={c}>{t[c]}</option>)}</select>
   <button type="button" className="cvw-secondary" disabled={desk.busy} onClick={()=>void desk.dx.send()}><Check aria-hidden="true"/>{t.recordDx}</button>
   <button type="button" className="cv1-x" aria-label={t.remove+" "+desk.dx.display} onClick={()=>desk.dx.choose("","")}><X aria-hidden="true"/></button></div>}
  <Sent of={p.diagnoses}/>{area("plan",t.plan,"p")}</Box>;
 const prescription=<Box n="4" icon={Pill} title={t.rx} card="rx">
  <SearchPick name="rx" label={t.findRx} icon={Pill} empty={medWords.current?t.noMatch:t.noMeds} filter={false} onQuery={findMeds} state={listState(meds,()=>{setMeds("reading");findMeds(medWords.current);})}
   options={Array.isArray(meds)?meds.map(m=>({id:m.id,label:m.productDisplayEn??m.productCode,detail:[sellingUnitLabel(m.formulation,lang),routeWords(m.route,lang)].filter(Boolean).join(" · ")})):[]}
   onPick={id=>{const m=Array.isArray(meds)?meds.find(x=>x.id===id):undefined;if(m){desk.rx.choose(m.id,String(m.versionNo),m.formulation,[m.productDisplayEn??m.productCode,sellingUnitLabel(m.formulation,lang),routeWords(m.route,lang)].filter(Boolean).join(" · "));p.openForm("rx");}}} more={formLink("rx",t.fullForm)}/>
  <Sent of={p.prescriptions} none={t.noneRx}/></Box>;
 const catalog=desk.lab.catalog,labName=(code:string)=>Array.isArray(catalog)?catalog.find(x=>x.testCode===code)?.display||stateLabel(code,lang):stateLabel(code,lang);
 const laboratory=<Box n="5" icon={FlaskConical} title={t.lab} card="lab" extra={count(labs)}>
  <SearchPick name="lab" label={t.findLab} icon={FlaskConical} empty={Array.isArray(catalog)&&!catalog.length?t.noLabs:t.noMatch} stayOpen state={listState(catalog,desk.lab.retry)}
   options={Array.isArray(catalog)?catalog.map(x=>({id:x.testCode,label:labName(x.testCode),group:x.specimenTypeCode?stateLabel(x.specimenTypeCode,lang):undefined,chosen:desk.lab.selected.includes(x.testCode)})).sort((a,b)=>(a.group??"").localeCompare(b.group??"")):[]}
   onPick={desk.lab.toggle} more={formLink("lab",t.fullForm)}/>
  <Chosen items={desk.lab.selected.map(id=>({id,label:labName(id)}))} icon={FlaskConical} remove={id=>[t.remove,()=>desk.lab.toggle(id)]}/>
  <Sent of={p.labs} none={labs?undefined:t.none}/></Box>;
 const imaging=<Box n="6" icon={Radiation} title={t.img} card="img" extra={count(scans)}>
  <SearchPick name="img" label={t.findImg} icon={Radiation} empty={/* An empty list is not a wrong word: say so. */Array.isArray(exams)&&!exams.length?t.noExams:t.noMatch} state={listState(exams,()=>{setExams("reading");setExamTurn(n=>n+1);})}
   options={Array.isArray(exams)?[...exams].sort((a,b)=>a.modality.localeCompare(b.modality)).map(e=>({id:e.refCode,label:examName(e),group:e.modality,chosen:desk.img.exam?.exam.refCode===e.refCode})):[]}
   onPick={id=>{const e=Array.isArray(exams)?exams.find(x=>x.refCode===id):undefined;if(e){desk.img.choose({exam:e,display:examName(e)});p.openForm("img");}}} more={formLink("img",t.fullForm)}/>
  {desk.img.exam&&<><Chosen items={[{id:desk.img.exam.exam.refCode,label:desk.img.exam.display}]} icon={Radiation} remove={()=>[t.remove,()=>desk.img.choose(null)]}/>
   <textarea className="cv1-area" data-size="s" aria-label={t.question} placeholder={t.question} value={desk.img.question} onChange={e=>desk.img.setQuestion(e.target.value)}/></>}
  <Sent of={p.scans} none={scans?undefined:t.none}/></Box>;
 // No blood card while the hospital has the blood bank module switched off: nothing could be asked there.
 const bloodCard=bloodOn&&<Box n="7" icon={Droplet} title={t.blood} card="blood">
  <SearchPick name="blood" label={t.findBlood} icon={Droplet} empty={t.noMatch} options={products.map(x=>({id:x.code,label:x.label}))} onPick={p.openBlood}/>
  <Sent of={blood} none={t.none}/><p className="cv1-muted">{t.bloodNote}</p></Box>;
 const sendBar=<>
  <button type="button" className="cvw-primary cv1-send" data-send-requests="" disabled={desk.busy} onClick={()=>void send()}><Send aria-hidden="true"/>{waiting>1?t.sendN.replace("{n}",String(waiting)):waiting?t.send1:t.send}</button>
  {(said??desk.said)&&<p className={(said??desk.said)!.ok?"cvw-drawer-ok":"cvw-drawer-err"} role="status" data-page-says="">{(said??desk.said)!.ok?<CheckCircle2 aria-hidden="true"/>:<AlertTriangle aria-hidden="true"/>}<span>{(said??desk.said)!.msg}</span></p>}
 </>;
 const draft=<button type="button" className="cvw-secondary" data-save-draft="" disabled={saving||s.phase==="saving"} onClick={()=>void saveDraft()}><Save aria-hidden="true"/>{t.draft}</button>;

 const names=[t.s0,t.s1,t.s2,t.s3,t.s4,t.s5],both=[p.labs,p.scans].flatMap(x=>"lines" in x?x.lines:[]);
 const failedReads=[p.labs,p.scans].flatMap(x=>"say" in x?[x.say]:[]);
 const words=(of:Lines)=>"say" in of?of.say:of.lines.map(x=>x.what).join(", ")||t.empty;
 const reached=[true,p.holds.note,p.holds.tests,both.length>0&&both.every(x=>x.tone),p.holds.dx&&p.holds.rx,false];
 const body=[
  <div className="cv1-two" key="0">{triage}<div className="cv1-col">{vitals}{safety}</div></div>,
  <div key="1">{history}</div>,
  <div className="cv1-col" key="2"><div className="cv1-three">{laboratory}{imaging}{bloodCard}</div>
   {p.noTests&&<label className="cvw-check"><input type="checkbox" checked={p.noTests.on} onChange={e=>p.noTests?.set(e.target.checked)}/>{t.noTests}</label>}{sendBar}</div>,
  <Box key="3" n="4" icon={FlaskConical} title={t.s3} card="results">{failedReads.map((x,i)=><div key={i} className="cv1-say">{x}</div>)}
   {!both.length?!failedReads.length&&<p className="cv1-muted">{t.noResults}</p>:<div className="cvw-table-wrap"><table className="cvw-table list-look"><thead><tr><th scope="col">{t.request}</th><th scope="col">{t.result}</th><th scope="col">{t.state}</th><th scope="col">{t.open}</th></tr></thead>
    <tbody>{both.map(r=><tr key={r.key}><td data-label={t.request}><strong>{r.what}</strong></td><td data-label={t.result}>{r.result??"—"}</td><td data-label={t.state}>{r.state}</td><td data-label={t.open}>{r.view??"—"}</td></tr>)}</tbody></table></div>}</Box>,
  <div className="cv1-two" key="4">{diagnosis}{prescription}</div>,
  <Box key="5" n="6" icon={PenLine} title={t.check} card="check"><div className="cvw-table-wrap"><table className="cvw-table list-look"><thead><tr><th scope="col">{t.part}</th><th scope="col">{t.what}</th></tr></thead><tbody>
   {([[t.s1,[s.fields.history,s.fields.examination].filter(x=>x.trim()).join("\n")||t.empty],[t.tests,failedReads[0]??(both.map(x=>x.what).join(", ")||t.empty)],[t.diagnosis,words(p.diagnoses)],[t.rx,words(p.prescriptions)],[t.plan,s.fields.plan.trim()||t.empty]] as [string,ReactNode][])
    .map(([k,v])=><tr key={k}><td data-label={t.part}><strong>{k}</strong></td><td data-label={t.what} className="cv1-lines-text">{v}</td></tr>)}</tbody></table></div>{noteSays}</Box>,
 ][step];
 const unsent=[...desk.lab.selected.map(labName),desk.img.exam?.display??"",desk.dx.code?desk.dx.display:""].filter(Boolean),unsentKey=unsent.join("\n"),{onUnsent}=p;
 useEffect(()=>{onUnsent?.(unsentKey?unsentKey.split("\n"):[]);},[unsentKey,onUnsent]);

 return <div ref={page} className="cv1" data-consult-view={view}>
  {view==="one"?<div className="cv1-grid">
    <div className="cv1-col">{triage}{vitals}{safety}</div>
    <div className="cv1-col">{history}{diagnosis}</div>
    <div className="cv1-col">{prescription}{laboratory}{imaging}{bloodCard}{sendBar}</div>
   </div>
  :<><nav aria-label={t.steps}><ol className="cv1-steps">{names.map((name,i)=>{const I=STEP_ICONS[i],done=reached[i]&&i<step;
     return <li key={name}><button type="button" className="cv1-step" data-step={i} data-done={done||undefined} aria-current={i===step?"step":undefined} onClick={()=>p.onStep(i)}><span className="cv1-step-i" aria-hidden="true">{done?<Check/>:<I/>}</span>{i+1}. {name}</button></li>;})}</ol></nav>
    {body}</>}
  {/* One bar at the foot of the page: what the visit holds, then the actions; finishing ends it. The step view adds Back and Next. */}
  <nav className="cv1-bar cvw-noprint" aria-label={t.bar}>
   {view==="steps"&&step>0&&<button type="button" className="cvw-secondary" data-step-back="" onClick={()=>p.onStep(step-1)}><ArrowLeft aria-hidden="true"/>{t.back}</button>}
   {view==="one"&&<ul className="cvw-done" aria-label={t.holds}>{([["note",t.notes],["tests",t.tests],["dx",t.diagnosis],["rx",t.rx]] as const).map(([k,name])=>
    <li key={k} className="cvw-done-pill" data-holds={k} data-step-state={p.holds[k]?"saved":undefined}>{p.holds[k]?<CheckCircle2 aria-hidden="true"/>:<Circle aria-hidden="true"/>}{name}<span className="visually-hidden">: {p.holds[k]?t.yes:t.no}</span></li>)}</ul>}
   {unsent.length>0&&<p className="visually-hidden" role="status">{t.unsent.replace("{l}",unsent.join(", "))}</p>}
   <ul className="cvw-actions">{p.actions}<li className="cvw-step">{draft}</li>
    {view==="steps"&&step<5?<li className="cvw-step cvw-step-end"><button type="button" className="cvw-primary" data-step-next="" onClick={()=>p.onStep(step+1)}>{t.next.replace("{s}",names[step+1])}<ArrowRight aria-hidden="true"/></button></li>
     :<li className="cvw-step cvw-step-end" id="cvw-finish">{p.finish}</li>}</ul>
  </nav>
 </div>;
}
/** The allergy and background lines of the safety card, in the drawn order: the allergies, the lasting problems, the last visit. */
export function SafetyLines({allergies,gap,none,problems,lastVisit,medicines}:{/** The medicines the patient takes now, from any visit; words when they could not be read. */medicines?:string;allergies:string[];/** Why no allergy is named; null only when the record says there is none. */gap:string|null;none:string;problems:string[];lastVisit:string}){
 return <div className="cv1-safety">{allergies.length?allergies.map(a=><span key={a} className="cv1-pill" data-tone="urgent"><AlertTriangle aria-hidden="true"/>{a}</span>)
  :<span className="cv1-pill" data-tone={gap===null?"good":"urgent"}>{gap===null?<ShieldCheck aria-hidden="true"/>:<AlertTriangle aria-hidden="true"/>}{gap??none}</span>}
  {problems.map(x=><p key={x}>{x}</p>)}{medicines&&<p data-current-medicines="">{medicines}</p>}{lastVisit&&<p>{lastVisit}</p>}</div>;
}
