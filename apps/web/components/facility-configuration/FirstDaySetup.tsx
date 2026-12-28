"use client";
/** First-day clinical set-up: what each ward still needs before it can work, read from the content, clinical and other services. It uses their ordinary
 * commands, so the second person and every other check still apply. */
import {isControlledName} from "../../lib/pharmacy/controlled-names.mjs";
import {ArrowRight,Check,CheckCheck,Clock,Eye,RefreshCw,Send,TriangleAlert,X} from "lucide-react";
import Link from "next/link";
import {useCallback,useContext,useEffect,useMemo,useState,type ReactNode} from "react";
import {serverMessage} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {canRefuse,controlProposal,decision,GROUPS,ITEMS,LINKS,listPath,listSystem,proposal,RULES_KEY,settled,stateOf,versionsOf,withoutControl,type FormularyEntry,type SetupCall,type SetupContext,type SetupItem,type SetupVersion,type Words} from "../../lib/clinical/first-day-setup.mjs";
import {csrf} from "../../lib/facility-configuration/api";
import {packageInForce,routesFor} from "../../lib/content/package-draft.mjs";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {ViewerAccess} from "../../lib/app-shell/viewer-access";
import {useOpsLang} from "../OpsLang";
import {Badge,Field,InFrontDialog,StateMessage} from "../dashboards/kit";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {AcuityPolicyGovernance} from "../triage/AcuityPolicyGovernance";
import styles from "./facility-configuration.module.css";
/**
 * First-day clinical set-up: every rule the wards need before they can work, its true state as each service reports it, the content before it is sent, and
 * the approval by another person. It sends only the ordinary commands of each service, which keep deciding who may propose and who may approve.
 */
type Lang="en"|"fr";
type Answer={ok:boolean;status:number;data:unknown;code:string};
const TEXT={
 en:{title:"First-day clinical set-up",lead:"The rules that must be in force before staff can prescribe, dispense, give medicines and request imaging. Allergies can be recorded from the first day: the lists they need come with Medicuria. One person proposes, another approves, unless your hospital lets one person do both. Nothing applies before it is approved.",
  refresh:"Refresh",loading:"Reading the current state...",done:"{n} of {m} in force",missing:"Missing",waiting:"Waiting for approval by: {who}",inForce:"In force",unread:"Your job cannot read this state",failed:"The state could not be read. Refresh to try again.",
  stops:"Stopped until it is in force",proposes:"Proposed by",approves:"Approved by",propose:"Propose the standard starting set",review:"Read and decide",view:"Read the content",send:"Send for approval",approve:"Approve",refuse:"Refuse",cancel:"Close",
  sent:"Sent. It now waits for approval by: {who}.",approved:"Approved. It is in force.",refused:"Refused. It was not put in force.",own:"You proposed this. Another person must decide.",noRefuse:"This rule has no refusal step: if you do not agree, do not approve it, and ask for a corrected proposal.",
  read:"Read everything below before you send it. It is a starting set your hospital can change later, by a new proposal.",decide:"Read everything below before you decide.",reason:"Reason for refusing",needReason:"Write the reason (at least 3 characters).",fill:"Fill in every field with the hospital’s own value.",
  waits:"This needs the published list of units, routes and prescribing rules first. See “Published prescribing content” below.",by:"Proposed by {who}",
  rules:"Published prescribing content",rulesText:"The units, routes and prescribing rules are published in clinical content, not from this page.",rulesWho:{THREE_JOBS:"A pharmacist writes and validates the rule package. The head pharmacist does the policy review. The medical director does the clinical review and puts it in force. They are three different people.",MEDICAL_DIRECTORS:"At this hospital only medical directors do this: one writes the rule package, two others approve it, one for the clinical side and one for the policy side.",unread:"Who writes and approves the rule package is a hospital setting."},openRules:"Write and validate the rules",openApproval:"Submit and review the rules",rulesReady:"Published",
  others:"Set up on their own page",openPage:"Open the set-up page",
  meds:"Medicines on the hospital’s list",medsLead:"A medicine can be dispensed only when it is approved on the hospital’s list and has a rule saying whether it is controlled and the largest quantity per dispense. Names and forms are shown exactly as loaded; strength is shown only when it is part of the loaded name.",
  drafts:"{n} waiting to be sent to the medical director",sendDrafts:"Send up to 25 for approval",submitted:"{n} waiting for the medical director",openList:"Open the hospital’s list",noRoute:"{n} approved medicines cannot be prescribed by any doctor: their route is not in the prescribing rules in force",noRule:"{n} approved with no dispensing rule",ruleWait:"{n} dispensing rules waiting for another pharmacist",
  qty:"Largest quantity per dispense, in units, for the medicines ticked",qtyHint:"The hospital decides this number; none is suggested.",controlled:"Controlled",include:"Include",medicine:"Medicine",form:"Form and route",sendRules:"Propose for the ticked medicines",controlledHint:"Tick “Controlled” for every narcotic or controlled medicine. A controlled medicine always needs a witness.",
  sentCount:"{n} sent, {f} not sent.",none:"Nothing is waiting here.",tests:"Laboratory tests, reference ranges and critical limits come from your laboratory. None is suggested; the laboratory manager enters them.",openLab:"Open laboratory settings"},
 fr:{title:"Mise en service clinique",lead:"Les règles qui doivent être en vigueur avant que le personnel puisse prescrire, délivrer, administrer les médicaments et demander des examens d’imagerie. Les allergies peuvent être enregistrées dès le premier jour : les listes nécessaires sont fournies avec Medicuria. Une personne propose, une autre approuve, sauf si votre hôpital permet à une seule personne de faire les deux. Rien ne s’applique avant l’approbation.",
  refresh:"Actualiser",loading:"Lecture de l’état actuel...",done:"{n} sur {m} en vigueur",missing:"Manquant",waiting:"En attente d’approbation par : {who}",inForce:"En vigueur",unread:"Votre poste ne permet pas de lire cet état",failed:"L’état n’a pas pu être lu. Actualisez pour réessayer.",
  stops:"Bloqué tant que ce n’est pas en vigueur",proposes:"Proposé par",approves:"Approuvé par",propose:"Proposer le jeu de départ standard",review:"Lire et décider",view:"Lire le contenu",send:"Envoyer pour approbation",approve:"Approuver",refuse:"Refuser",cancel:"Fermer",
  sent:"Envoyé. En attente d’approbation par : {who}.",approved:"Approuvé. C’est en vigueur.",refused:"Refusé. Ce n’est pas entré en vigueur.",own:"Vous avez fait cette proposition. Une autre personne doit décider.",noRefuse:"Cette règle n’a pas d’étape de refus : si vous n’êtes pas d’accord, ne l’approuvez pas et demandez une proposition corrigée.",
  read:"Lisez tout le contenu ci-dessous avant de l’envoyer. C’est un jeu de départ que votre hôpital pourra modifier par une nouvelle proposition.",decide:"Lisez tout le contenu ci-dessous avant de décider.",reason:"Motif du refus",needReason:"Écrivez le motif (au moins 3 caractères).",fill:"Remplissez chaque champ avec la valeur de l’hôpital.",
  waits:"Il faut d’abord la liste publiée des unités, des voies et des règles de prescription. Voir « Contenu de prescription publié » ci-dessous.",by:"Proposé par {who}",
  rules:"Contenu de prescription publié",rulesText:"Les unités, les voies et les règles de prescription sont publiées dans le contenu clinique, pas depuis cette page.",rulesWho:{THREE_JOBS:"Un pharmacien rédige et valide l’ensemble de règles. Le pharmacien responsable du service fait la revue de politique. Le directeur médical fait la revue clinique et le met en vigueur. Ce sont trois personnes différentes.",MEDICAL_DIRECTORS:"Dans cet hôpital, seuls des directeurs médicaux le font : l’un rédige l’ensemble de règles, deux autres l’approuvent, l’un pour le volet clinique, l’autre pour le volet politique.",unread:"Qui rédige et approuve l’ensemble de règles est un paramètre de l’hôpital."},openRules:"Rédiger et valider les règles",openApproval:"Soumettre et revoir les règles",rulesReady:"Publié",
  others:"À mettre en place sur leur propre page",openPage:"Ouvrir la page de mise en place",
  meds:"Médicaments de la liste de l’hôpital",medsLead:"Un médicament ne peut être délivré que s’il est approuvé sur la liste de l’hôpital et s’il a une règle indiquant s’il est contrôlé et la quantité maximale par délivrance. Les noms et les formes sont affichés exactement comme chargés ; le dosage n’apparaît que s’il fait partie du nom chargé.",
  drafts:"{n} à envoyer au directeur médical",sendDrafts:"En envoyer jusqu’à 25 pour approbation",submitted:"{n} en attente du directeur médical",openList:"Ouvrir la liste de l’hôpital",noRoute:"{n} médicaments approuvés ne peuvent être prescrits par aucun médecin : leur voie n’est pas dans les règles de prescription en vigueur",noRule:"{n} approuvés sans règle de délivrance",ruleWait:"{n} règles de délivrance en attente d’un autre pharmacien",
  qty:"Quantité maximale par délivrance, en unités, pour les médicaments cochés",qtyHint:"L’hôpital décide de ce nombre ; aucun n’est proposé.",controlled:"Contrôlé",include:"Inclure",medicine:"Médicament",form:"Forme et voie",sendRules:"Proposer pour les médicaments cochés",controlledHint:"Cochez « Contrôlé » pour chaque stupéfiant ou médicament contrôlé. Un médicament contrôlé exige toujours un témoin.",
  sentCount:"{n} envoyés, {f} non envoyés.",none:"Rien n’est en attente ici.",tests:"Les examens de laboratoire, les valeurs de référence et les limites critiques viennent de votre laboratoire. Aucun n’est proposé ; le responsable du laboratoire les saisit.",openLab:"Ouvrir les réglages du laboratoire"},
};
const fill=(s:string,v:Record<string,string|number>)=>Object.entries(v).reduce((x,[k,y])=>x.replace("{"+k+"}",String(y)),s);
async function read(path:string):Promise<Answer>{
 try{const r=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});const d=await r.json();return {ok:r.ok,status:r.status,data:d,code:String(d?.code??d?.error??"request_failed")};}
 catch{return {ok:false,status:0,data:null,code:"request_failed"};}
}
/** One command per intent: a retry after a lost answer sends the same id, so nothing is proposed or approved twice. */
async function send(call:SetupCall):Promise<Answer>{
 const intent=requestIntent("POST",call.path,call.body),id=clientIntents.id(intent);
 try{
  const r=await fetch(call.path,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":id,"x-synq-ops-csrf":csrf()},body:JSON.stringify(call.command?{commandId:id,...call.body}:call.body)});
  clientIntents.settle(intent,r.status);const d=await r.json().catch(()=>null);
  return {ok:r.ok,status:r.status,data:d,code:String(d?.code??d?.error??"request_failed")};
 }catch{return {ok:false,status:0,data:null,code:"request_failed"};}
}
const FR:Record<string,string>={inputs:"Informations exigées",requiredInputIds:"Informations exigées",requiredSafetyInputIds:"Informations exigées",identityMethods:"Contrôles d’identité",manualIdentityMethods:"Contrôles d’identité sans scanner",
 witnessRequiredFlags:"Témoin exigé pour",correctionWitnessRequired:"Témoin exigé pour une correction",checkValidSeconds:"Validité du contrôle (secondes)",earlyToleranceSeconds:"Avance permise (secondes)",lateToleranceSeconds:"Retard permis (secondes)",lateEntryAfterSeconds:"Motif demandé après (secondes)",
 requiredPrivilegeCodes:"Privilège exigé",reasonCodes:"Motifs",labels:"Libellés affichés",escalationRequiredOutcomes:"Résultats à signaler",ticketTtlSeconds:"Validité (secondes)",overrideReasonCodes:"Motifs pour passer outre un avertissement",rules:"Règles",m30PackageKey:"Ensemble de règles publié",
 codes:"Liste",questions:"Questions",title:"Titre",sections:"Rubriques",source:"Source",sourceRef:"Source",substanceSystems:"Listes de substances",manifestationSystems:"Listes de réactions",allowUncodedSubstance:"Substance hors liste acceptée",doseUnitSystems:"Liste des unités",routeSystems:"Liste des voies",siteSystems:"Liste des sites",
 unconfirmedExceptionSeconds:"Signalée après (secondes)",escalationSeconds:"Transmise après (secondes)",controlled:"Contrôlé",witnessRequired:"Témoin exigé",maxDispenseQuantity:"Quantité maximale par délivrance",unit:"Unité",downtimeProcedureRef:"Procédure en cas de panne",sourceModule:"Module d’origine",sourceField:"Champ d’origine",affectsDecisions:"Décisions concernées",inputId:"Information",freshnessRuleRef:"Règle d’ancienneté",asyncAllowed:"Lecture différée acceptée",reasonCode:"Code du motif",display:"Libellé"};
const words=(k:string)=>k.replace(/([a-z0-9])([A-Z])/g,"$1 $2").replace(/_/g," ").toLowerCase().replace(/^\w/,c=>c.toUpperCase());
/** Everything that is proposed, to the last value: an approver never approves a summary. */
function Content({value,lang}:{value:unknown;lang:Lang}):ReactNode{
 if(value===null||value===undefined||(Array.isArray(value)&&!value.length))return lang==="fr"?"Aucun":"None";
 if(typeof value==="boolean")return value?(lang==="fr"?"Oui":"Yes"):(lang==="fr"?"Non":"No");
 if(Array.isArray(value))return <ul className={styles.plain}>{value.map((v,i)=><li key={i}><Content value={v} lang={lang}/></li>)}</ul>;
 if(typeof value==="object")return <dl className={styles.values}>{Object.entries(value).map(([k,v])=><div key={k}><dt>{(lang==="fr"&&FR[k])||words(k)}</dt><dd><Content value={v} lang={lang}/></dd></div>)}</dl>;
 return String(value);
}
type Open={item:SetupItem;version?:SetupVersion};
export function FirstDaySetup({pharmacyProposes,pharmacyReviews}:{pharmacyProposes:boolean;pharmacyReviews:boolean}){
 const {lang}=useOpsLang(),t=TEXT[lang],say=(w:Words)=>w[lang];
 const staff=useStaffNames(),access=useContext(ViewerAccess);
 const [answers,setAnswers]=useState<Record<string,Answer>|null>(null),[rights,setRights]=useState<string[]>([]),[ctx,setCtx]=useState<SetupContext>({units:null,routes:null,rulesKey:null}),[published,setPublished]=useState(false),[rule,setRule]=useState<{who:"THREE_JOBS"|"MEDICAL_DIRECTORS"|"unread";reach:boolean}>({who:"unread",reach:false});
 const [open,setOpen]=useState<Open|null>(null),[form,setForm]=useState<Record<string,string>>({}),[note,setNote]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[turn,setTurn]=useState(0);
 const load=useCallback(async()=>{
  const paths=[...new Set(ITEMS.map(listPath))];
  const [caps,systems,active,approval,...lists]=await Promise.all([read("/api/clinical/my-capabilities"),read("/api/content/proxy/code-systems?size=100"),read("/api/content/proxy/activations/active"),read("/api/content/proxy/packages/approval-rule"),...paths.map(read)]);
  const items=(a:Answer)=>a.ok&&Array.isArray((a.data as {items?:unknown[]})?.items)?(a.data as {items:Record<string,unknown>[]}).items:[];
  const own=(caps.data as {capabilities?:unknown})?.capabilities;setRights(caps.ok&&Array.isArray(own)?own.filter((x):x is string=>typeof x==="string"):[]);
  const packages=items(active).filter(a=>a.subjectType==="RULE_PACKAGE").map(a=>String(a.subjectKey)),known=items(systems) as {systemUri:string;effectiveVersion:unknown}[];
  // Who writes and approves the rule package is the hospital's setting; only a person who may read the packages gets the way in.
  const chosen=approval.ok?(approval.data as {rulePackageApproval?:unknown})?.rulePackageApproval:null;setRule({who:chosen==="THREE_JOBS"||chosen==="MEDICAL_DIRECTORS"?chosen:"unread",reach:approval.ok});
  setPublished(systems.ok&&active.ok);setCtx({units:listSystem(known,"units"),routes:listSystem(known,"routes"),rulesKey:packages.includes(RULES_KEY)?RULES_KEY:packages[0]??null});
  setAnswers(Object.fromEntries(paths.map((p,i)=>[p,lists[i]])));
 },[]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the services; state is set after the answers
 useEffect(()=>{void load();},[load,turn]);
 const may=(item:SetupItem,step:"propose"|"approve")=>item.service==="pharmacy"?(step==="propose"?pharmacyProposes:pharmacyReviews):rights.includes(item[step]);
 const states=useMemo(()=>new Map(ITEMS.map(item=>{const a=answers?.[listPath(item)];const v=a?.ok?versionsOf(item,a.data):null;return [item.id,{read:v?stateOf(v):null,refused:a?.status===403}] as const;})),[answers]);
 const ready=ITEMS.filter(i=>settled(i,states.get(i.id)?.read)).length;
 const start=(item:SetupItem,version?:SetupVersion)=>{setForm(Object.fromEntries((item.fields??[]).map(f=>[f.name,f.value??""])));setNote("");setError("");setNotice("");setOpen({item,version});};
 const plan=open&&!open.version?proposal(open.item,form,ctx):null;
 const run=async(call:SetupCall|null,ok:string)=>{
  if(!call||busy)return;setBusy(true);setError("");const r=await send(call);setBusy(false);
  if(!r.ok){setError(serverMessage(r.code,lang));return;}
  setOpen(null);setNotice(ok);setTurn(n=>n+1);
 };
 const propose=()=>{if(!plan?.path||!plan.body){setError(plan?.waitsFor?t.waits:t.fill);return;}void run({path:plan.path,body:plan.body,command:plan.command===true},fill(t.sent,{who:say(open!.item.approver)}));};
 const decide=(approve:boolean)=>{if(!open?.version)return;if(!approve&&note.trim().length<3){setError(t.needReason);return;}void run(decision(open.item,open.version.id,approve,note.trim()),approve?t.approved:t.refused);};
 const deciding=!!open?.version&&open.version.state==="waiting"&&may(open.item,"approve")&&!open.version.mine;
 return <div className={styles.page}>
  <header className={styles.head}><div><h1>{t.title}</h1><p className={styles.lead}>{t.lead}</p></div>
   <div className={styles.toolbar}>{answers&&<Badge tone={ready===ITEMS.length?"good":"warning"}>{fill(t.done,{n:ready,m:ITEMS.length})}</Badge>}<button type="button" className="button-secondary" onClick={()=>setTurn(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div></header>
  <p role="status" className={styles.status}>{notice}</p>
  {!answers?<StateMessage kind="loading" message={t.loading} lang={lang}/>:<>
   {GROUPS.map(g=><section key={g.id} className={styles.group} aria-labelledby={"setup-"+g.id}><h2 id={"setup-"+g.id}>{say(g.title)}</h2>
    <ul className={styles.rows}>{ITEMS.filter(i=>i.group===g.id).map(item=>{
     const {read:s,refused}=states.get(item.id)!;
     return <li key={item.id} className={styles.row}>
      <div className={styles.rowHead}><h4>{say(item.title)}</h4>
       {!s?<Badge tone="info" icon={TriangleAlert}>{refused?t.unread:t.failed}</Badge>:<>{settled(item,s)&&<Badge tone="good" icon={CheckCheck}>{t.inForce}</Badge>}{s.waiting.length>0&&<Badge tone="warning" icon={Clock}>{fill(t.waiting,{who:say(item.approver)})}</Badge>}{s.state==="missing"&&!item.comesWith&&<Badge tone="urgent" icon={TriangleAlert}>{t.missing}</Badge>}</>}</div>
      {s&&!s.inForce&&item.comesWith&&<p className={styles.note}>{say(item.comesWith)}</p>}
      <dl className={styles.values}>{!s?.inForce&&!item.comesWith&&<div><dt>{t.stops}</dt><dd>{say(item.stops)}</dd></div>}<div><dt>{t.proposes}</dt><dd>{say(item.proposer)}</dd></div><div><dt>{t.approves}</dt><dd>{say(item.approver)}</dd></div></dl>
      {s&&<div className={styles.rowActions}>
       {s.state==="missing"&&!item.comesWith&&may(item,"propose")&&<button type="button" className="button" onClick={()=>start(item)}><Send aria-hidden="true"/>{t.propose}</button>}
       {s.waiting.map(v=><button key={v.id} type="button" className={may(item,"approve")&&!v.mine?"button":"button-secondary"} disabled={v.content===null} onClick={()=>start(item,v)}><Eye aria-hidden="true"/>{may(item,"approve")&&!v.mine?t.review:t.view}</button>)}
       {s.inForce?.content!=null&&<button type="button" className="button-secondary" onClick={()=>start(item,s.inForce!)}><Eye aria-hidden="true"/>{t.view}</button>}
      </div>}
     </li>;})}</ul>
    {g.id==="prescribing"&&<div className={styles.row}><div className={styles.rowHead}><h4>{t.rules}</h4><Badge tone={!published?"info":ctx.rulesKey&&ctx.units&&ctx.routes?"good":"warning"}>{!published?t.unread:ctx.rulesKey&&ctx.units&&ctx.routes?t.rulesReady:t.missing}</Badge></div><p className={styles.note}>{t.rulesText} {t.rulesWho[rule.who]}</p>{rule.reach&&<div className={styles.rowActions}><Link className="button-secondary" href={screenPath("M30-S03")}><ArrowRight aria-hidden="true"/>{t.openRules}</Link><Link className="button-secondary" href={screenPath("M30-S04")}><ArrowRight aria-hidden="true"/>{t.openApproval}</Link></div>}</div>}
    {g.id==="pharmacy"&&<Medicines lang={lang} proposes={pharmacyProposes} reviews={pharmacyReviews} rulesKey={ctx.rulesKey} turn={turn} onReview={start}/>}
    {g.id==="laboratory"&&<div className={styles.row}><p className={styles.note}>{t.tests}</p>{/* Whoever may not open the laboratory reads who enters it; a link would only send them back. */}{access?.M11!=="role"&&access?.M11!=="off"&&<div className={styles.rowActions}><Link className="button-secondary" href="/workforce/laboratory/laboratory-orders?view=settings"><ArrowRight aria-hidden="true"/>{t.openLab}</Link></div>}</div>}
   </section>)}
   <section className={styles.group} aria-labelledby="setup-others"><h2 id="setup-others">{t.others}</h2>
    <ul className={styles.rows}>{LINKS.map(l=>{
     // The state of the kitchen codes is in the same answer as the safety rules above; the other two are read on their own pages.
     const a=l.kind?answers[listPath(ITEMS[0])]:null,v=a?.ok?versionsOf({...ITEMS[0],kind:l.kind!},a.data):null,s=v?stateOf(v):null;
     return <li key={l.id} className={styles.row}><div className={styles.rowHead}><h4>{say(l.title)}</h4>
       {s&&<Badge tone={s.inForce?"good":s.waiting.length?"warning":"urgent"} icon={s.inForce?CheckCheck:s.waiting.length?Clock:TriangleAlert}>{s.inForce?t.inForce:s.waiting.length?fill(t.waiting,{who:say(l.approver)}):t.missing}</Badge>}</div>
      <p className={styles.note}>{say(l.text)}</p>
      <dl className={styles.values}><div><dt>{t.proposes}</dt><dd>{say(l.proposer)}</dd></div><div><dt>{t.approves}</dt><dd>{say(l.approver)}</dd></div></dl>
      {access?.[l.module]==="available"&&<div className={styles.rowActions}><Link className="button-secondary" href={l.href}><ArrowRight aria-hidden="true"/>{t.openPage}</Link></div>}</li>;})}</ul></section>
   {/* The triage priority list: a pharmacist proposes and the head pharmacist approves, and neither opens the triage pages. Hidden from a job that may not read it. */}
   <AcuityPolicyGovernance lang={lang}/>
  </>}
  <InFrontDialog open={!!open} onClose={()=>setOpen(null)} title={open?say(open.item.title):""} lang={lang} busy={busy}
   footer={open&&<>{!open.version&&!plan?.waitsFor&&<button type="button" className="button" disabled={busy} onClick={propose}><Send aria-hidden="true"/>{t.send}</button>}
    {deciding&&<><button type="button" className="button" disabled={busy} onClick={()=>decide(true)}><Check aria-hidden="true"/>{t.approve}</button>{canRefuse(open.item)&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>decide(false)}><X aria-hidden="true"/>{t.refuse}</button>}</>}
    <button type="button" className="button-secondary" disabled={busy} onClick={()=>setOpen(null)}>{t.cancel}</button></>}>
   {open&&<div className={styles.section}>
    {error&&<p role="alert" className={styles.status}>{error}</p>}
    {!open.version&&<><p className={styles.note}>{plan?.waitsFor?t.waits:t.read}</p>
     {!plan?.waitsFor&&open.item.fields?.map(f=><Field key={f.name} label={say(f.label)} hint={say(f.hint)} lang={lang} required><input inputMode={f.code?"text":"numeric"} autoComplete="off" value={form[f.name]??""} onChange={e=>setForm(x=>({...x,[f.name]:f.code?e.target.value.toUpperCase():e.target.value}))}/></Field>)}
     {plan?.content!==undefined&&<Content value={plan.content} lang={lang}/>}{plan?.missing&&<p className={styles.note}>{t.fill}</p>}</>}
    {open.version&&<><p className={styles.note}>{fill(t.by,{who:staffName(staff,open.version.by,lang)})}</p>
     {open.version.state==="waiting"&&<p className={styles.note}>{open.version.mine?t.own:deciding?t.decide:fill(t.waiting,{who:say(open.item.approver)})}</p>}
     {open.item.narrows&&<p className={styles.note}><strong>{say(open.item.narrows)}</strong></p>}
     <Content value={open.version.content} lang={lang}/>
     {deciding&&(canRefuse(open.item)?<Field label={t.reason} lang={lang}><input value={note} maxLength={300} onChange={e=>setNote(e.target.value)}/></Field>:<p className={styles.note}>{t.noRefuse}</p>)}</>}
   </div>}
  </InFrontDialog>
 </div>;
}
const BATCH=25;
type Control={configId:string;configKey:string;status:string;body:unknown;proposedBy:string};
/** The medicines loaded from the price list: what is still needed before each can be dispensed. Nothing is invented; the hospital classifies each one. */
function Medicines({lang,proposes,reviews,rulesKey,turn,onReview}:{lang:Lang;proposes:boolean;reviews:boolean;rulesKey:string|null;turn:number;onReview:(item:SetupItem,version:SetupVersion)=>void}){
 const t=TEXT[lang];
 const [entries,setEntries]=useState<FormularyEntry[]|null>(null),[controls,setControls]=useState<Control[]>([]),[bad,setBad]=useState(false),[again,setAgain]=useState(0);
 const [chosen,setChosen]=useState<Record<string,boolean>>({}),[controlled,setControlled]=useState<Record<string,boolean>>({}),[qty,setQty]=useState(""),[notice,setNotice]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;void (async()=>{
  const all:FormularyEntry[]=[];let ok=true;
  for(const status of ["DRAFT","SUBMITTED","APPROVED"])for(let page=0;ok;page++){
   const r=await read(`/api/content/proxy/formulary?status=${status}&size=100&page=${page}`),d=r.data as {items?:FormularyEntry[];total?:number}|null;
   if(!r.ok||!Array.isArray(d?.items)){ok=false;break;}
   all.push(...d.items);if(d.items.length<100||(page+1)*100>=(d.total??0))break;
  }
  const c=await read("/api/pharmacy/proxy/config/PRODUCT_CONTROL");if(!live)return;
  setBad(!ok||!c.ok||!Array.isArray(c.data));setEntries(all);setControls(c.ok&&Array.isArray(c.data)?c.data as Control[]:[]);
 })();return()=>{live=false;};},[turn,again]);
 // The routes a doctor can choose come from the rule package in force. A job that may not read it gets no line: no count is guessed.
 const [rules,setRules]=useState<unknown>(null);
 useEffect(()=>{let live=true;void (async()=>{
  const active=rulesKey?await read("/api/content/proxy/activations/active"):null,found=active?.ok?packageInForce((active.data as {items?:unknown})?.items,rulesKey):null;
  const pack=found&&found!=="choose"?await read("/api/content/proxy/packages/"+found.subjectId):null;
  if(live)setRules(pack?.ok?(pack.data as {definition?:unknown}).definition??null:null);
 })();return()=>{live=false;};},[rulesKey,turn]);
 if(!entries)return <StateMessage kind="loading" message={t.loading} lang={lang}/>;
 if(bad)return <div className={styles.row}><h4>{t.meds}</h4><p className={styles.note}>{t.failed}</p></div>;
 const drafts=entries.filter(e=>e.status==="DRAFT"),submitted=entries.filter(e=>e.status==="SUBMITTED"),open=withoutControl(entries,controls),shown=open.slice(0,BATCH),waiting=controls.filter(c=>c.status==="PROPOSED");
 const noRoute=rules?entries.filter(e=>e.status==="APPROVED"&&!routesFor(rules,e.route).length).length:0;
 const name=(e:FormularyEntry)=>(lang==="fr"&&e.productDisplayFr)||e.productDisplayEn||e.productCode;
 // One after the other, so the service is never flooded and each answer is known; a failed one stays in the list.
 const each=async(calls:SetupCall[])=>{if(busy||!calls.length)return;setBusy(true);setNotice("");setError("");let n=0,why="";for(const c of calls){const r=await send(c);if(r.ok)n++;else why=r.code;}
  setBusy(false);setNotice(fill(t.sentCount,{n,f:calls.length-n}));if(why)setError(serverMessage(why,lang));setChosen({});setAgain(x=>x+1);};
 /** Proposes a dispensing rule for each ticked medicine. Nothing is sent when one of them is incomplete. */
 const sendRules=()=>{const picked=shown.filter(e=>chosen[e.id]),calls=picked.map(e=>controlProposal(e,{controlled:controlled[e.id]===true,maxQty:qty}));
  if(!picked.length||calls.some(c=>!c)){setError(t.fill);return;}void each(calls as SetupCall[]);};
 const control:SetupItem={id:"medicine",group:"pharmacy",service:"pharmacy",kind:"PRODUCT_CONTROL",title:{en:"Dispensing rule",fr:"Règle de délivrance"},stops:{en:"",fr:""},proposer:{en:"Pharmacist",fr:"Pharmacien"},approver:{en:"Another pharmacist",fr:"Un autre pharmacien"},propose:"",approve:""};
 const nameOf=(key:string)=>{const e=entries.find(x=>x.id.toUpperCase()===key.toUpperCase()||x.productCode.toUpperCase()===key.toUpperCase());return e?name(e):key;};
 return <div className={styles.row}><h4>{t.meds}</h4><p className={styles.note}>{t.medsLead}</p>
  <p role="status" className={styles.status}>{notice}</p>{error&&<p role="alert" className={styles.status}>{error}</p>}
  <ul className={styles.plain}>{noRoute>0&&<li><strong>{fill(t.noRoute,{n:noRoute})}</strong></li>}<li>{fill(t.drafts,{n:drafts.length})}</li><li>{fill(t.submitted,{n:submitted.length})}</li><li>{fill(t.noRule,{n:open.length})}</li><li>{fill(t.ruleWait,{n:waiting.length})}</li></ul>
  <div className={styles.rowActions}>{proposes&&drafts.length>0&&<button type="button" className="button" disabled={busy} onClick={()=>void each(drafts.slice(0,BATCH).map(e=>({path:`/api/content/proxy/formulary/${e.id}/submit`,body:{expectedVersion:e.version},command:false})))}><Send aria-hidden="true"/>{t.sendDrafts}</button>}
   <Link className="button-secondary" href={screenPath("M30-S02")}><ArrowRight aria-hidden="true"/>{t.openList}</Link></div>
  {proposes&&shown.length>0&&<><p className={styles.note}>{t.controlledHint}</p>
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.include}</th><th scope="col">{t.medicine}</th><th scope="col">{t.form}</th><th scope="col">{t.controlled}</th></tr></thead>
    <tbody>{shown.map(e=><tr key={e.id}><td data-label={t.include}><input type="checkbox" aria-label={t.include+": "+name(e)} checked={chosen[e.id]===true} onChange={x=>setChosen(c=>({...c,[e.id]:x.target.checked}))}/></td><td data-label={t.medicine}>{name(e)}</td><td data-label={t.form}>{e.formulation} · {e.route}</td>
     <td data-label={t.controlled}><input type="checkbox" aria-label={t.controlled+": "+name(e)} checked={controlled[e.id]===true||isControlledName(e.productDisplayEn,e.productDisplayFr)} disabled={isControlledName(e.productDisplayEn,e.productDisplayFr)} onChange={x=>setControlled(c=>({...c,[e.id]:x.target.checked}))}/></td></tr>)}</tbody></table></div>
   <Field label={t.qty} hint={t.qtyHint} lang={lang} required><input inputMode="decimal" autoComplete="off" value={qty} onChange={e=>setQty(e.target.value)}/></Field>
   <div className={styles.rowActions}><button type="button" className="button" disabled={busy} onClick={sendRules}><Send aria-hidden="true"/>{t.sendRules}</button></div></>}
  {reviews&&waiting.length>0&&<ul className={styles.list}>{waiting.slice(0,BATCH).map(c=><li key={c.configId} className={styles.rowActions}><span>{nameOf(c.configKey)}</span><button type="button" className="button-secondary" onClick={()=>{const title={en:nameOf(c.configKey),fr:nameOf(c.configKey)};const v=versionsOf({...control,key:c.configKey},[c])?.[0];if(v)onReview({...control,title},v);}}><Eye aria-hidden="true"/>{t.review}</button></li>)}</ul>}
 </div>;
}
