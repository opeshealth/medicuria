"use client";
/**
 * The privacy office's page for restricted records: which records are marked, and who opened them and why. Goes through
 * /api/restricted-records/proxy.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {Eye,EyeOff,LockKeyhole,LockOpen,RefreshCw} from "lucide-react";
import {csrfHeader,newIntentKey} from "../../lib/clinical-bff";
import {answerLostText} from "../../lib/clinical/server-message";
import {mayBeSaved} from "../../lib/answer-lost";
import {showTime} from "../../lib/facility-profile";
import {MARK_REASONS,reasonWords,type Lang} from "../../lib/restricted-records/words";
import {Badge,Button,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,RequiredNote,StateMessage,WorklistTable,useConfirmDialog,type Column} from "../dashboards/kit";
import {PrintShownButton} from "../drawn-support/PrintShownButton";
import {SubjectPicker} from "../privacy/SubjectPicker";
import {usePatientLabel,useStaffLabel} from "../privacy/people";
import styles from "../../app/workforce/privacy/privacy.module.css";

type Marked={patientId:string;version:number;reasonCode:string;note:string|null;setBy:string;setAt:string;openings:number};
type Opening={openingId:string;actorId:string;reasonCode:string|null;note:string|null;openedAt:string};
type List={askReason:boolean;reasonHours:number;records:Marked[];listCap:number};
const BASE="/api/restricted-records/proxy/";
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const words={
 en:{tab:"Marked records",title:"Marked records",help:"Whoever opens a marked record is asked for a reason. Nobody is refused, and care is not delayed.",refresh:"Refresh",
  on:(h:number)=>"A reason is asked and holds for "+h+" h.",off:"The hospital has switched the question off. Openings are not recorded here.",
  patient:"Patient",why:"Why it is marked",since:"Marked on",by:"Marked by",openings:"Openings",actions:"Actions",show:"Who opened it",hide:"Close the list",remove:"Take the mark away",
  removeConfirm:"The record then opens without a question. What was written down stays.",empty:"No record is marked.",loading:"Loading the marked records…",failed:"The marked records could not be loaded. Nothing was changed.",
  denied:"You are not permitted to view or mark records.",add:"Mark a record",note:"Note",noteHint:"Optional. Only the privacy officer reads it.",choose:"Choose the patient.",reason:"Reason",busy:"Saving",
  saved:"Saved.",saveFailed:"This could not be saved. Try again.",already:"This record is already marked.",notMarked:"This record is no longer marked.",
  openedTitle:"Who opened the record of ",person:"Person",when:"When",given:"Reason given",none:"Nobody has opened it since it was marked.",noReason:"No reason was asked",noReasonHelp:"“No reason was asked” means that a phone app, a list or another service read the record and could not show the question.",openFailed:"The openings could not be loaded."},
 fr:{tab:"Dossiers marqués",title:"Dossiers marqués",help:"Toute personne qui ouvre un dossier marqué doit donner un motif. Personne n’est refusé et les soins ne sont pas retardés.",refresh:"Actualiser",
  on:(h:number)=>"Un motif est demandé et reste valable "+h+" h.",off:"L’hôpital a désactivé la question. Les ouvertures ne sont pas enregistrées ici.",
  patient:"Patient",why:"Pourquoi il est marqué",since:"Marqué le",by:"Marqué par",openings:"Ouvertures",actions:"Actions",show:"Qui l’a ouvert",hide:"Fermer la liste",remove:"Retirer la marque",
  removeConfirm:"Le dossier s’ouvrira alors sans question. Ce qui a été noté est conservé.",empty:"Aucun dossier n’est marqué.",loading:"Chargement des dossiers marqués…",failed:"Les dossiers marqués n’ont pas pu être chargés. Rien n’a été modifié.",
  denied:"Vous n’êtes pas autorisé à consulter ou à marquer des dossiers.",add:"Marquer un dossier",note:"Note",noteHint:"Facultatif. Seul le responsable de la confidentialité la lit.",choose:"Choisissez le patient.",reason:"Motif",busy:"Enregistrement",
  saved:"Enregistré.",saveFailed:"L’enregistrement a échoué. Réessayez.",already:"Ce dossier est déjà marqué.",notMarked:"Ce dossier n’est plus marqué.",
  openedTitle:"Qui a ouvert le dossier de ",person:"Personne",when:"Quand",given:"Motif donné",none:"Personne ne l’a ouvert depuis qu’il est marqué.",noReason:"Aucun motif demandé",noReasonHelp:"« Aucun motif demandé » signifie qu’une application mobile, une liste ou un autre service a lu le dossier sans pouvoir poser la question.",openFailed:"Les ouvertures n’ont pas pu être chargées."},
} as const;
/** The name of the tab in the privacy office. */
export const restrictedTab=(lang:Lang)=>words[lang].tab;

async function read<T>(path:string):Promise<{status:number;value:T|null}>{
 try{
  const res=await fetch(BASE+path,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(12_000)});
  return {status:res.status,value:res.ok?await res.json() as T:null};
 }catch{return {status:0,value:null};}
}

/** The privacy officer's marked records: mark one, take a mark away, and see who opened it and why (clinical-core V1332). */
export function RestrictedRecords({lang}:{lang:Lang}){
 const t=words[lang],[list,setList]=useState<List|null>(null),[state,setState]=useState<"loading"|"ready"|"denied"|"error">("loading");
 const [patient,setPatient]=useState(""),[reason,setReason]=useState<string>(MARK_REASONS[0].code),[note,setNote]=useState(""),[tried,setTried]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<{ok:boolean;text:string}|null>(null);
 const [open,setOpen]=useState<{patient:string;rows:Opening[]|null;failed:boolean}|null>(null);
 const {ask,dialog}=useConfirmDialog(lang),sent=useRef<{body:string;id:string}|null>(null);
 const patientName=usePatientLabel((list?.records??[]).map(r=>r.patientId),lang),staffName=useStaffLabel(lang);
 const refresh=useCallback(async()=>{
  const r=await read<List>("records");
  if(r.value&&Array.isArray(r.value.records)){setList(r.value);setState("ready");}
  else setState(r.status===403?"denied":"error");
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 /** The same change sent again after a lost answer keeps its key, so it is written once. */
 const mark=async(id:string,restricted:boolean,reasonCode:string,text:string)=>{
  if(busy)return false;
  setBusy(true);setNotice(null);
  const body=JSON.stringify([id,restricted,reasonCode,text]);
  if(sent.current?.body!==body)sent.current={body,id:newIntentKey()};
  try{
   const res=await fetch(BASE+id+"/mark",{method:"POST",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(12_000),
    headers:{"Accept":"application/json","Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({commandId:sent.current.id,restricted,reasonCode,...(text?{note:text}:{})})});
   if(!res.ok){
    const code=(await res.json().catch(()=>null))?.code;
    // Any answer that did not come from the service itself (502, 503, 504) keeps the key: the change may be written.
    if(res.status<500)sent.current=null;
    setNotice({ok:false,text:code==="already_restricted"?t.already:code==="not_restricted"?t.notMarked:res.status===403?t.denied:mayBeSaved({status:res.status,code:String(code??"")})?answerLostText(lang):t.saveFailed});
    if(res.status===409)await refresh();
    return false;
   }
   sent.current=null;setNotice({ok:true,text:t.saved});await refresh();return true;
  }catch{setNotice({ok:false,text:answerLostText(lang)});return false;}
  finally{setBusy(false);}
 };
 /** The form that marks a record: open in front of the list, from the button in the head of the panel. */
 const [adding,setAdding]=useState(false);
 const add=async()=>{
  setTried(true);
  if(!UUID.test(patient))return;
  if(await mark(patient.toLowerCase(),true,reason,note.trim())){setPatient("");setNote("");setTried(false);setAdding(false);}
 };
 const remove=async(r:Marked)=>{
  if(!await ask({title:t.remove,patientName:patientName(r.patientId),message:t.removeConfirm,confirmLabel:t.remove,tone:"danger"}))return;
  if(await mark(r.patientId,false,"NO_LONGER_NEEDED",""))setOpen(o=>o?.patient===r.patientId?null:o);
 };
 const show=async(id:string)=>{
  if(open?.patient===id){setOpen(null);return;}
  setOpen({patient:id,rows:null,failed:false});
  const r=await read<{openings:Opening[]}>(id+"/openings");
  setOpen(o=>o?.patient===id?{patient:id,rows:r.value?.openings??null,failed:!r.value}:o);
 };
 const columns:Column<Marked>[]=[
  {key:"patient",label:t.patient,render:r=>patientName(r.patientId)},
  {key:"why",label:t.why,render:r=>reasonWords(r.reasonCode,lang)+(r.note?" · "+r.note:"")},
  {key:"since",label:t.since,render:r=>showTime(r.setAt)},
  {key:"by",label:t.by,render:r=>staffName(r.setBy)},
  {key:"openings",label:t.openings,numeric:true,render:r=>r.openings},
  {key:"actions",label:t.actions,render:r=><div className={styles.actions}>
   <button type="button" className="button-secondary" aria-expanded={open?.patient===r.patientId} aria-label={(open?.patient===r.patientId?t.hide:t.show)+" · "+patientName(r.patientId)} onClick={()=>void show(r.patientId)}>{open?.patient===r.patientId?<EyeOff aria-hidden="true"/>:<Eye aria-hidden="true"/>}{open?.patient===r.patientId?t.hide:t.show}</button>
   <button type="button" className="button-secondary" disabled={busy} aria-label={t.remove+" · "+patientName(r.patientId)} onClick={()=>void remove(r)}><LockOpen aria-hidden="true"/>{t.remove}</button></div>},
 ];
 const opened:Column<Opening>[]=[
  {key:"person",label:t.person,render:o=>staffName(o.actorId)},
  {key:"when",label:t.when,render:o=>showTime(o.openedAt)},
  {key:"reason",label:t.given,render:o=>o.reasonCode===null?<Badge tone="warning">{t.noReason}</Badge>:reasonWords(o.reasonCode,lang)+(o.note?" · "+o.note:"")},
 ];
 if(state!=="ready"||!list)return <StateMessage kind={state==="denied"?"denied":state==="error"?"error":"loading"} message={state==="denied"?t.denied:state==="error"?t.failed:t.loading} onRetry={state==="error"?()=>void refresh():undefined} lang={lang}/>;
 return <><Panel title={t.title} description={t.help+" "+(list.askReason?t.on(list.reasonHours):t.off)} action={<div className="button-row" data-head-actions="">
   <button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>{setNotice(null);setAdding(true);}}><LockKeyhole aria-hidden="true"/>{t.add}</button>
   <PrintShownButton lang={lang} title={t.title} scope="section" warnings={[list.records.length>=list.listCap&&(lang==="fr"?"Seuls les "+list.records.length+" premiers ont été lus.":"Only the first "+list.records.length+" were read.")]}/>
   <Button icon={RefreshCw} disabled={busy} onClick={()=>void refresh()}>{t.refresh}</Button></div>}>
  <div className={styles.stack}>
   {notice&&!(adding&&!notice.ok)&&(notice.ok?<p className={styles.result} role="status" aria-live="polite">{notice.text}</p>:<FormError message={notice.text}/>)}
   <WorklistTable caption={t.title} columns={columns} rows={list.records} rowKey={r=>r.patientId} state={list.records.length?undefined:{kind:"empty",message:t.empty}}/>
  </div>
 </Panel>
 {open&&<Panel title={t.openedTitle+patientName(open.patient)} description={t.noReasonHelp} action={<PrintShownButton lang={lang} title={t.openedTitle+patientName(open.patient)} scope="section"/>}>
  <WorklistTable caption={t.openings} columns={opened} rows={open.rows??[]} rowKey={o=>o.openingId}
   state={open.failed?{kind:"error",message:t.openFailed}:open.rows===null?{kind:"loading",message:t.loading}:open.rows.length?undefined:{kind:"empty",message:t.none}}/>
 </Panel>}
 <InFrontDialog open={adding} onClose={()=>setAdding(false)} title={t.add} icon={LockKeyhole} lang={lang} busy={busy}>
  {adding&&notice&&!notice.ok&&<FormError message={notice.text}/>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void add();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.patient}><SubjectPicker id="m32-marked-subject" lang={lang} value={patient} onChange={setPatient} error={tried&&!UUID.test(patient)?t.choose:null}/></FormSection>
   <FormSection legend={t.why} columns={2}>
    <Field label={t.reason} lang={lang} required><select value={reason} onChange={e=>setReason(e.target.value)}>{MARK_REASONS.filter(r=>r.code!=="NO_LONGER_NEEDED").map(r=><option key={r.code} value={r.code}>{r.words[lang]}</option>)}</select></Field>
    <Field label={t.note} lang={lang} optional hint={t.noteHint}><input value={note} maxLength={300} autoComplete="off" onChange={e=>setNote(e.target.value)}/></Field>
   </FormSection>
   <FormActions primary={t.add} busyLabel={t.busy} busy={busy} icon={<LockKeyhole aria-hidden="true"/>}/>
  </form>
 </InFrontDialog>{dialog}</>;
}
