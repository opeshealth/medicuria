"use client";
/**
 * Who stands in for the hospital director, in one step for every service (owner, 28 December 2026): the person, the days, the decisions and a reason.
 * One form and one list, used by the director's page Delegation and by the control panel. The sign-in service keeps the record and holds every rule
 * (services/identity/db/director_stand_in_v1.sql, contract medicuria-staff-signin-v1.yaml): nobody names themselves, the rights last exactly the named
 * days, and ending takes them away in every service at once. Records made before in Human Resources or for the acting director account stay in the same
 * list, say what they cover, and can be ended.
 */
import {Check,Plus,Printer,SlidersHorizontal,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {answerLostText} from "../../lib/clinical/server-message";
import {facilityToday,useFacilityProfile} from "../../lib/facility-profile";
import {call as hrCall} from "../../lib/hr/client";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {call,type Result} from "../../lib/identity-and-access/client";
import {earlierOverlaps} from "../../lib/hr/stand-in-pages.mjs";
import {uuidV4} from "../../lib/uuid";
import {govPost} from "../analytics/director/shared";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {DateInput} from "../ui/DateInput";
import {Badge,Field,FormActions,FormSection,InFrontDialog,RequiredNote,StateMessage,WorklistTable} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";

type Words={code:string;en:string;fr:string};
type State="WAITING"|"UPCOMING"|"ACTIVE"|"OVER"|"REFUSED"|"ENDED";
type Named={id:string;person_id:string;name:string|null;starts_on:string;ends_on:string;decisions:string[];reason:string;named_by:string|null;version:number;state:State;may_decide?:boolean};
type Rules={version:number;namers:string[];max_days:number;decisions:string[];second_person:boolean};
type Page={items:Named[];may_name:boolean;may_set:boolean;settings:Rules;decisions:Words[];people:{person_id:string;name:string|null;staff_id:string|null}[]};
/** A record from before the one step: HR keeps it for staff changes and leave, operations for the acting director account. */
type HrRow={id:string;givenName:string|null;familyName:string|null;startsOn:string;endsOn:string;decisions:string[];reason:string;namedByName:string|null;version:number;state:"UPCOMING"|"ACTIVE"|"ENDED"|"EXPIRED"};
type OpsRow={delegationId:string;delegateId:string;startsOn:string;endsOn:string;reason:string|null;createdBy:string|null;version:number;state:"UPCOMING"|"ACTIVE"|"ENDED"|"EXPIRED"};
type Row={key:string;from:"NAMED"|"HR"|"ACTING";id:string;who:string;starts:string;ends:string;what:string;reason:string;by:string|null;version:number;state:State;mayDecide:boolean};
export type Letter={who:string;from:string;to:string;what:string;reason:string;by:string|null;state:string};

const BASE="/api/identity-and-access/workforce/",PATH="director-stand-ins",DELEGATIONS="/api/operations/proxy/governance/delegations";
const NOBODY={who:"",from:"",to:"",what:[] as string[],why:""};
const NAMERS:Record<string,[string,string]>={DIRECTOR:["Hospital director","Directeur de l’hôpital"],ADMINISTRATOR:["Administrator","Administrateur"],HR:["Human Resources","Ressources humaines"],
 MEDICAL_DIRECTOR:["Medical director","Directeur médical"]};
const day=(v:string)=>String(v).slice(0,10).split("-").reverse().join("/");
const daysOf=(from:string,to:string)=>Math.round((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000)+1;
const open=(x:Row)=>x.state==="ACTIVE"||x.state==="UPCOMING"||x.state==="WAITING";

export function StandIns({locale,onSaved,letter}:{locale:"en"|"fr";onSaved?:()=>void;/** Prints the decision for one row; the director's page gives it. */letter?:(x:Letter)=>void}){
 const tr=(en:string,fr:string)=>locale==="fr"?fr:en;
 const me=useCurrentStaff(),directory=useStaffDirectory(),today=facilityToday(useFacilityProfile().timeZone??null);
 const [page,setPage]=useState<Result<Page>|null>(null),[hr,setHr]=useState<HrRow[]>([]),[ops,setOps]=useState<OpsRow[]>([]);
 const [dialog,setDialog]=useState<"name"|"rules"|null>(null),[ending,setEnding]=useState<Row|null>(null),[deciding,setDeciding]=useState<{row:Row;approve:boolean}|null>(null);
 const [v,setV]=useState(NOBODY),[rules,setRules]=useState<{namers:string[];days:string;what:string[];second:boolean;why:string}>({namers:[],days:"",what:[],second:false,why:""});
 const [note,setNote]=useState(""),[tried,setTried]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 const load=useCallback(async(signal?:AbortSignal)=>{
  const [named,before,acting]=await Promise.all([call<Page>("GET",PATH,{base:BASE}),hrCall<{items:HrRow[]}>("GET",PATH,{signal}),
   fetch(DELEGATIONS,{cache:"no-store",credentials:"same-origin",signal}).then(r=>r.ok?r.json():null).catch(()=>null) as Promise<{items?:OpsRow[]}|null>]);
  if(signal?.aborted)return;
  setPage(named);setHr(before.ok&&Array.isArray(before.data.items)?before.data.items:[]);setOps(Array.isArray(acting?.items)?acting.items:[]);
 },[]);
 useEffect(()=>{const c=new AbortController();void load(c.signal);return()=>c.abort();},[load]);
 /* One command for one content: pressing again after a lost answer is the same command, and a corrected form is a new one. */
 const command=useRef({text:"",id:""});
 const commandFor=(path:string,body:object)=>{const text=path+JSON.stringify(body);if(command.current.text!==text)command.current={text,id:uuidV4()};return command.current.id;};

 const unknown=tr("Name not shown","Nom non affiché"),data=page?.ok?page.data:null;
 const word=(code:string)=>{const x=data?.decisions.find(d=>d.code===code);
  return x?tr(x.en,x.fr):code==="LEAVE"?tr("Leave","Congés"):code==="STAFF_CHANGES"?tr("Staff changes","Changements de personnel"):code;};
 const said=(s:string)=>s==="EXPIRED"?"OVER":s as State;
 const rows:Row[]=[
  ...(data?.items??[]).map(x=>({key:"n"+x.id,from:"NAMED" as const,id:x.id,who:x.name||unknown,starts:x.starts_on,ends:x.ends_on,
   what:data&&x.decisions.length===data.decisions.length?tr("Every decision in this list","Toutes les décisions de cette liste"):x.decisions.map(word).join(", "),reason:x.reason,by:x.named_by,version:x.version,state:x.state,mayDecide:x.may_decide===true})),
  ...hr.map(x=>({key:"h"+x.id,from:"HR" as const,id:x.id,who:[x.givenName,x.familyName].filter(Boolean).join(" ")||unknown,starts:x.startsOn,ends:x.endsOn,
   what:x.decisions.map(word).join(", ")+" · "+tr("earlier record, Human Resources only","ancien enregistrement, Ressources humaines seulement"),reason:x.reason,by:x.namedByName,version:x.version,state:said(x.state),mayDecide:false})),
  ...ops.map(x=>({key:"o"+x.delegationId,from:"ACTING" as const,id:x.delegationId,who:directory.find(x.delegateId)?.displayName??unknown,starts:x.startsOn,ends:x.endsOn,
   what:tr("Purchases, stock, money, complaints · earlier record, acting director account only","Achats, stocks, finances, plaintes · ancien enregistrement, compte de directeur intérimaire seulement"),
   reason:x.reason??"",by:directory.find(x.createdBy)?.displayName??null,version:x.version,state:said(x.state),mayDecide:false})),
 ].sort((a,b)=>Number(open(b))-Number(open(a))||(a.starts<b.starts?1:a.starts>b.starts?-1:0));

 const SAID:Record<string,[string,string]>={
  stand_in_overlap:["Somebody already stands in on these days for one of these decisions. End that first, or choose other days.","Une personne assure déjà le remplacement ces jours-là pour l’une de ces décisions. Mettez-y d’abord fin, ou choisissez d’autres jours."],
  stand_in_too_long:["The period is longer than the hospital allows.","La période dépasse la durée autorisée par l’hôpital."],
  stand_in_period:["Choose today or a later day, and a last day that is not before the first.","Choisissez aujourd’hui ou un jour suivant, et un dernier jour qui ne précède pas le premier."],
  stand_in_decisions:["The hospital does not hand over one of these decisions. Open the page again.","L’hôpital ne délègue pas l’une de ces décisions. Rouvrez la page."],
  stand_in_no_account:["This person has no open staff account with a running job.","Cette personne n’a pas de compte ouvert avec un poste en cours."],
  stand_in_job_conflict:["The hospital does not allow this person’s job together with these decisions.","L’hôpital n’autorise pas le poste de cette personne avec ces décisions."],
  stand_in_named_back:["This person named you, or confirmed your naming, for a period that is not over. Somebody else must name them.","Cette personne vous a désigné, ou a confirmé votre désignation, pour une période qui n’est pas terminée. Une autre personne doit la désigner."],
  stand_in_same_name:["This account carries your own name. Somebody else must name this person.","Ce compte porte votre propre nom. Une autre personne doit désigner cette personne."],
  self_grant_forbidden:["Nobody names themselves, and nobody gives themselves this right.","Personne ne se désigne soi-même ni ne se donne ce droit."],
  maker_checker_required:["Another person must confirm: not who named, and not who is named.","Une autre personne doit confirmer : ni celle qui a désigné, ni celle qui est désignée."],
  authority_denied:["The hospital did not give you this step.","L’hôpital ne vous a pas confié cette étape."],permission_denied:["The hospital did not give you this step.","L’hôpital ne vous a pas confié cette étape."],
  capability_denied:["Only the director ends this record.","Seul le directeur met fin à cet enregistrement."],
  invalid_transition:["It has changed meanwhile. Open the page again.","La situation a changé entre-temps. Rouvrez la page."],stale_version:["It has changed meanwhile. Open the page again.","La situation a changé entre-temps. Rouvrez la page."],
  reason_required:["Give the reason (5 letters or more).","Indiquez le motif (5 lettres ou plus)."],
  identity_answer_lost:[answerLostText("en"),answerLostText("fr")],
 };
 const refused=(code:string)=>SAID[code]?tr(...SAID[code]):/lost/.test(code)?answerLostText(locale):tr("Not saved. Try again in a moment.","Non enregistré. Réessayez dans un instant.");
 const close=()=>{setDialog(null);setEnding(null);setDeciding(null);setTried(false);setError("");};
 const after=(code:string|null,words:string)=>{
  setBusy(false);
  if(code){setError(refused(code));return;}
  command.current={text:"",id:""};setDone(words);close();void load();onSaved?.();
 };
 const post=async(path:string,body:object,words:string)=>{
  if(busy)return;
  setBusy(true);setError("");setDone("");
  const r=await call("POST",path,{base:BASE,body:{...body,commandId:commandFor(path,body)}});
  after(r.ok?null:r.code,words);
 };
 const end=async(x:Row)=>{
  const words=tr("Ended.","Terminé.");
  if(x.from==="NAMED")return post(PATH+"/"+x.id+"/end",{version:x.version},words);
  if(busy)return;
  setBusy(true);setError("");setDone("");
  if(x.from==="HR"){const r=await hrCall("POST",PATH+"/"+x.id+"/end",{body:{expectedVersion:x.version}});after(r.ok?null:r.code,words);return;}
  const path="delegations/"+x.id+"/end",body={expectedVersion:x.version};
  after(await govPost(path,body,commandFor(path,body))||null,words);
 };
 const max=data?.settings?.max_days??366;
 const bad={who:!v.who,from:!v.from||v.from<today,to:!v.to||v.to<v.from,long:!!v.from&&!!v.to&&v.to>=v.from&&daysOf(v.from,v.to)>max,what:!v.what.length,why:v.why.trim().length<5};
 const save=()=>{setTried(true);if(Object.values(bad).some(Boolean))return;
  void post(PATH,{personId:v.who,startsOn:v.from,endsOn:v.to,decisions:v.what,reason:v.why.trim()},
   data?.settings?.second_person?tr("Saved. It starts when a second person has confirmed it.","Enregistré. Cela commence dès qu’une seconde personne l’a confirmé."):tr("Saved. The person gets a message.","Enregistré. La personne reçoit un message."));};
 const both=earlierOverlaps(rows.map(x=>({...x,open:open(x),decisions:hr.find(h=>x.from==="HR"&&h.id===x.id)?.decisions})),v.from,v.to,v.what) as unknown as Row[];
 const days=Number(rules.days),wrong={namers:!rules.namers.length,days:!Number.isInteger(days)||days<1||days>366,what:!rules.what.length,why:rules.why.trim().length<5};
 const saveRules=()=>{setTried(true);if(Object.values(wrong).some(Boolean)||!data)return;
  void post(PATH+"/settings",{version:data?.settings?.version,namers:rules.namers,maxDays:days,decisions:rules.what,secondPerson:rules.second,reason:rules.why.trim()},tr("Saved.","Enregistré."));};
 const toggled=(list:string[],code:string,on:boolean)=>on?[...list,code]:list.filter(x=>x!==code);
 const ticks=(options:[string,string][],held:string[],change:(next:string[])=>void)=>options.map(([code,label])=>
  <div className="field-check" key={code}><label><input type="checkbox" value={code} checked={held.includes(code)} onChange={e=>{change(toggled(held,code,e.target.checked));setError("");}}/><span>{label}</span></label></div>);
 const stateWord=(x:Row)=>x.state==="ACTIVE"?tr("Active","Active"):x.state==="UPCOMING"?tr("Starts on ","Débute le ")+day(x.starts):x.state==="WAITING"?tr("Waits for confirmation","En attente de confirmation")
  :x.state==="REFUSED"?tr("Refused","Refusée"):x.state==="ENDED"?tr("Ended","Terminée"):tr("Over","Expirée");
 const why=(value:string,change:(t:string)=>void,wrongNow:boolean)=><Field lang={locale} label={tr("Reason","Motif")} required error={tried&&wrongNow?tr("Give the reason (5 letters or more).","Indiquez le motif (5 lettres ou plus)."):null}>
  <input type="text" maxLength={300} value={value} onChange={e=>{change(e.target.value);setError("");}}/></Field>;

 if(!page)return <StateMessage kind="loading" message={tr("Loading…","Chargement…")}/>;
 if(!page.ok&&page.status!==403)return <StateMessage kind="error" message={tr("The list could not be read.","La liste n’a pas pu être lue.")} action={<button type="button" className="button-secondary" onClick={()=>void load()}>{tr("Try again","Réessayer")}</button>}/>;
 if(!rows.length&&!data?.may_name&&!data?.may_set)return <StateMessage kind="denied" message={tr("The director and the administrator name who stands in.","Le directeur et l’administrateur désignent le remplaçant.")}/>;
 const offered=(data?.decisions??[]).filter(d=>data?.settings?.decisions.includes(d.code));
 return <>
  <PanelHead actions={<>
   {data?.may_name&&<HeadAction primary hook="stand-in-add" label={tr("Name a person","Désigner une personne")} icon={Plus}
    onClick={()=>{setDone("");setError("");setTried(false);setV({...NOBODY,from:today,what:[]});setDialog("name");}}/>}
   {data?.may_set&&<HeadAction hook="stand-in-rules" label={tr("Rules","Règles")} icon={SlidersHorizontal}
    onClick={()=>{const s=data.settings;setDone("");setError("");setTried(false);setRules({namers:s.namers,days:String(s.max_days),what:s.decisions,second:s.second_person,why:""});setDialog("rules");}}/>}
  </>}>{null}</PanelHead>
  <p className="fnote">{tr("On the named days this person also takes the chosen decisions of the director, in every service. Their own job stays. Nobody decides their own request. After the last day, or when you end it, the right is gone everywhere.",
   "Les jours indiqués, cette personne prend aussi les décisions choisies du directeur, dans tous les services. Elle garde son propre poste. Personne ne décide sa propre demande. Après le dernier jour, ou dès que vous y mettez fin, ce droit disparaît partout.")}</p>
  {done&&<p className="fnote" role="status">{done}</p>}
  <WorklistTable<Row> caption={tr("Who stands in for the director","Qui remplace le directeur")} rows={rows} rowKey={x=>x.key}
   state={rows.length?undefined:{kind:"empty",message:tr("Nobody was named yet.","Personne n’a encore été désigné.")}}
   columns={[{key:"who",label:tr("Person","Personne"),render:x=><b>{x.who}</b>},{key:"from",label:tr("From","Du"),render:x=>day(x.starts)},{key:"to",label:tr("To","Au"),render:x=>day(x.ends)},
    {key:"what",label:tr("Decides","Décide"),render:x=>x.what},{key:"by",label:tr("Named by","Désigné par"),render:x=>x.by??unknown},
    {key:"state",label:tr("State","État"),render:x=><Badge tone={x.state==="ACTIVE"?"good":undefined}>{stateWord(x)}</Badge>},
    {key:"act",label:tr("Change","Modifier"),render:x=><div className="button-row">
     {x.mayDecide&&<><button type="button" className="button-secondary" disabled={busy} aria-label={tr("Confirm","Confirmer")+": "+x.who} onClick={()=>{setDone("");setError("");setTried(false);setNote("");setDeciding({row:x,approve:true});}}><Check aria-hidden="true"/>{tr("Confirm","Confirmer")}</button>
      <button type="button" className="button-secondary" disabled={busy} aria-label={tr("Refuse","Refuser")+": "+x.who} onClick={()=>{setDone("");setError("");setTried(false);setNote("");setDeciding({row:x,approve:false});}}><X aria-hidden="true"/>{tr("Refuse","Refuser")}</button></>}
     {open(x)&&(x.from!=="NAMED"||data?.may_name)&&<button type="button" className="button-secondary" disabled={busy} aria-label={tr("End now","Terminer")+": "+x.who} onClick={()=>{setDone("");setError("");setEnding(x);}}><X aria-hidden="true"/>{tr("End now","Terminer")}</button>}
     {letter&&x.state!=="REFUSED"&&<button type="button" className="button-secondary" aria-label={tr("Letter","Lettre")+": "+x.who} onClick={()=>letter({who:x.who,from:day(x.starts),to:day(x.ends),what:x.what,reason:x.reason,by:x.by,state:stateWord(x)})}><Printer aria-hidden="true"/>{tr("Letter","Lettre")}</button>}
    </div>}]}/>
  <InFrontDialog open={!!ending} onClose={close} title={tr("End now","Terminer")} icon={X} lang={locale} busy={busy}>
   {ending&&<form className="form-stack" onSubmit={e=>{e.preventDefault();void end(ending);}}>
    <p>{ending.from==="NAMED"?tr(ending.who+" stops deciding for the director at once, in every service, and signs in again. What they already decided stays.",ending.who+" cesse aussitôt de décider à la place du directeur, dans tous les services, et se reconnecte. Ce qui est déjà décidé reste.")
     :tr("This earlier record of "+ending.who+" ends at once. What they already decided stays.","Cet ancien enregistrement de "+ending.who+" prend fin aussitôt. Ce qui est déjà décidé reste.")}</p>
    {error&&<p role="alert">{error}</p>}
    <FormActions primary={tr("End now","Terminer")} icon={<X aria-hidden="true"/>} busy={busy}/></form>}
  </InFrontDialog>
  <InFrontDialog open={!!deciding} onClose={close} title={deciding?.approve?tr("Confirm the naming","Confirmer la désignation"):tr("Refuse the naming","Refuser la désignation")} icon={deciding?.approve?Check:X} lang={locale} busy={busy}>
   {deciding&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();setTried(true);if(!deciding.approve&&note.trim().length<5)return;
     void post(PATH+"/"+deciding.row.id+"/decision",{approve:deciding.approve,...(note.trim()?{note:note.trim()}:{})},tr("Saved.","Enregistré."));}}>
    <p>{deciding.row.who+" · "+day(deciding.row.starts)+" – "+day(deciding.row.ends)+" · "+deciding.row.what}</p>
    {!deciding.approve&&why(note,setNote,note.trim().length<5)}
    {error&&<p role="alert">{error}</p>}
    <FormActions primary={deciding.approve?tr("Confirm","Confirmer"):tr("Refuse","Refuser")} icon={deciding.approve?<Check aria-hidden="true"/>:<X aria-hidden="true"/>} busy={busy}/></form>}
  </InFrontDialog>
  <InFrontDialog open={dialog==="name"} onClose={close} title={tr("Name who stands in","Désigner le remplaçant")} icon={Plus} lang={locale} busy={busy}>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();save();}}>
    <RequiredNote lang={locale}/>
    <FormSection legend={tr("Who and when","Qui et quand")} columns={2}>
     <Field lang={locale} label={tr("Person","Personne")} required hint={tr("People with an open staff account and a running job.","Personnes ayant un compte ouvert et un poste en cours.")} error={tried&&bad.who?tr("Choose a person.","Choisissez une personne."):null}>
      <select value={v.who} onChange={e=>{setV({...v,who:e.target.value});setError("");}}><option value="">{tr("Choose","Choisir")}</option>
       {(data?.people??[]).filter(p=>p.person_id!==me).map(p=><option key={p.person_id} value={p.person_id}>{(p.name||unknown)+(p.staff_id?" · "+p.staff_id:"")}</option>)}</select></Field>
     <Field lang={locale} label={tr("From","Du")} required error={tried&&bad.from?tr("Choose today or a later day.","Choisissez aujourd’hui ou un jour suivant."):null}><DateInput type="date" min={today} value={v.from} onChange={e=>{setV({...v,from:e.target.value});setError("");}}/></Field>
     <Field lang={locale} label={tr("To (last day, included)","Au (dernier jour inclus)")} required error={tried&&bad.to?tr("The last day is not before the first.","Le dernier jour ne précède pas le premier."):tried&&bad.long?tr("At most "+max+" days.",max+" jours au plus."):null}><DateInput type="date" min={v.from||today} value={v.to} onChange={e=>{setV({...v,to:e.target.value});setError("");}}/></Field>
     {why(v.why,t=>setV({...v,why:t}),bad.why)}
    </FormSection>
    <FormSection legend={tr("What they decide for the director","Ce qu’elle décide à la place du directeur")} columns={2}>
     {ticks(offered.map(d=>[d.code,tr(d.en,d.fr)]),v.what,what=>setV({...v,what}))}
    </FormSection>
    {both.length>0&&<p className="fnote" role="status" data-stand-in-overlap="">{tr("An earlier record covers some of these days and decisions too: ","Un ancien enregistrement couvre aussi une partie de ces jours et de ces décisions : ")
     +both.map(x=>x.who+" ("+day(x.starts)+" – "+day(x.ends)+")").join(", ")+tr(". Both people could decide. End the earlier record in the list if only one should.",". Les deux personnes pourraient décider. Mettez fin à l’ancien enregistrement dans la liste si une seule doit le faire.")}</p>}
    {tried&&bad.what&&<p role="alert">{tr("Tick at least one.","Cochez au moins une case.")}</p>}
    {error&&<p role="alert">{error}</p>}
    <FormActions primary={tr("Save","Enregistrer")} icon={<Plus aria-hidden="true"/>} busy={busy}/>
   </form>
  </InFrontDialog>
  <InFrontDialog open={dialog==="rules"} onClose={close} title={tr("Rules for standing in","Règles du remplacement")} icon={SlidersHorizontal} lang={locale} busy={busy}>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();saveRules();}}>
    <RequiredNote lang={locale}/>
    <FormSection legend={tr("Who may name","Qui peut désigner")} columns={2}>{ticks(Object.entries(NAMERS).map(([code,w])=>[code,tr(...w)]),rules.namers,namers=>setRules({...rules,namers}))}</FormSection>
    {tried&&wrong.namers&&<p role="alert">{tr("Tick at least one.","Cochez au moins une case.")}</p>}
    <FormSection legend={tr("How long, and who confirms","Durée et confirmation")} columns={2}>
     <Field lang={locale} label={tr("Longest period in days","Durée maximale en jours")} required error={tried&&wrong.days?tr("A whole number from 1 to 366.","Un nombre entier de 1 à 366."):null}>
      <input type="number" inputMode="numeric" min={1} max={366} step={1} value={rules.days} onChange={e=>{setRules({...rules,days:e.target.value});setError("");}}/></Field>
     <div className="field-check"><label><input type="checkbox" checked={rules.second} onChange={e=>{setRules({...rules,second:e.target.checked});setError("");}}/><span>{tr("A second person confirms each naming","Une seconde personne confirme chaque désignation")}</span></label></div>
    </FormSection>
    <FormSection legend={tr("Decisions that may be handed over","Décisions qui peuvent être confiées")} columns={2}>{ticks((data?.decisions??[]).map(d=>[d.code,tr(d.en,d.fr)]),rules.what,what=>setRules({...rules,what}))}</FormSection>
    {tried&&wrong.what&&<p role="alert">{tr("Tick at least one.","Cochez au moins une case.")}</p>}
    {why(rules.why,t=>setRules({...rules,why:t}),wrong.why)}
    <p className="fnote">{tr("What was named before keeps the rules of its day.","Ce qui a été désigné auparavant garde les règles de son jour.")}</p>
    {error&&<p role="alert">{error}</p>}
    <FormActions primary={tr("Save","Enregistrer")} icon={<Check aria-hidden="true"/>} busy={busy}/>
   </form>
  </InFrontDialog>
 </>;
}
