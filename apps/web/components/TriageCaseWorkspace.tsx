'use client';
import {stateLabel} from "../lib/clinical/server-message";
import {screenPath} from "../lib/app-shell/workforce-routes.mjs";
import {useEffect,useMemo,useRef,useState} from 'react';
import {showTime,useFacilityProfile} from '../lib/facility-profile';
import {TriageCaseSession,TriageAuditPager,triageAction,type CaseSessionView,type TriageAuditRecord} from '@medicuria/ux-core';
import styles from './triage-case.module.css';

/** M03-S03 staff case workspace. Parent must supply an already-verified volatile session and scoped patient/case IDs.
 * No session source is invented here; the app's unverified shell remains locked. The server remains the authority
 * for every rule; this screen only hides actions that the session or case stage cannot use.
 */
type Locale='en'|'fr';
type Action='QUEUE_CALL'|'QUEUE_RECALL'|'QUEUE_PAUSE'|'QUEUE_RESUME'|'REASSESSMENT_REQUESTED'|'ASSESSMENT_ATTEST'|'HANDOVER_REQUEST';
type L={en:string;fr:string};
const labels:{[K in Action]:L}={
 QUEUE_CALL:{en:'Call patient',fr:'Appeler le patient'},QUEUE_RECALL:{en:'Recall',fr:'Rappeler'},
 QUEUE_PAUSE:{en:'Pause queue',fr:'Suspendre la file'},QUEUE_RESUME:{en:'Resume queue',fr:'Reprendre la file'},
 REASSESSMENT_REQUESTED:{en:'Request reassessment',fr:'Demander une réévaluation'},
 ASSESSMENT_ATTEST:{en:'Sign assessment',fr:'Signer l’évaluation'},
 HANDOVER_REQUEST:{en:'Request handover',fr:'Demander un transfert de responsabilité'}
};
/** Case stages as defined by the server (TriageCase.Stage). Unknown values fall back to stateLabel. */
const stages:Record<string,L>={
 ARRIVED:{en:'Arrived',fr:'Arrivé'},WAITING:{en:'Waiting',fr:'En attente'},CALLED:{en:'Called',fr:'Appelé'},
 ASSESSING:{en:'Assessment in progress',fr:'Évaluation en cours'},ASSESSED:{en:'Assessment signed',fr:'Évaluation signée'},
 PRIORITIZED:{en:'Priority set',fr:'Priorité définie'},ASSIGNED:{en:'Clinician assigned',fr:'Clinicien attribué'},
 HANDED_OVER:{en:'Handed over',fr:'Transféré'},CLOSED:{en:'Closed',fr:'Clôturé'}
};
/** Audit operation names from the server action catalogue. */
const operations:Record<string,L>={
 ARRIVAL_REASON:{en:'Arrival reason recorded',fr:'Motif d’arrivée enregistré'},QUEUE_ENQUEUE:{en:'Added to queue',fr:'Ajouté à la file'},
 QUEUE_MOVE_STATION:{en:'Moved to another station',fr:'Déplacé vers un autre poste'},QUEUE_CALL:{en:'Patient called',fr:'Patient appelé'},
 QUEUE_RECALL:{en:'Patient recalled',fr:'Patient rappelé'},QUEUE_RETURN:{en:'Returned to queue',fr:'Remis dans la file'},
 QUEUE_PAUSE:{en:'Queue paused',fr:'File suspendue'},QUEUE_RESUME:{en:'Queue resumed',fr:'File reprise'},
 QUEUE_PATIENT_UNAVAILABLE:{en:'Patient not available',fr:'Patient non disponible'},SAFETY_HOLD:{en:'Safety hold placed',fr:'Blocage de sécurité posé'},
 SAFETY_HOLD_RELEASE:{en:'Safety hold released',fr:'Blocage de sécurité levé'},FIRST_LOOK:{en:'First look recorded',fr:'Premier regard enregistré'},
 ASSESSMENT_BEGIN:{en:'Assessment started',fr:'Évaluation commencée'},OBSERVATION_RECORD:{en:'Observation recorded',fr:'Observation enregistrée'},
 OBSERVATION_CORRECTION:{en:'Observation corrected',fr:'Observation corrigée'},ASSESSMENT_NARRATIVE:{en:'Assessment note recorded',fr:'Note d’évaluation enregistrée'},
 ASSESSMENT_ATTEST:{en:'Assessment signed',fr:'Évaluation signée'},ASSESSMENT_ADDENDUM:{en:'Addendum added',fr:'Addendum ajouté'},
 CLINICIAN_PRIORITY_SET:{en:'Clinician priority set',fr:'Priorité clinique définie'},CLINICIAN_PRIORITY_REVISED:{en:'Clinician priority revised',fr:'Priorité clinique révisée'},
 REASSESSMENT_REQUESTED:{en:'Reassessment requested',fr:'Réévaluation demandée'},REASSESSMENT_STARTED:{en:'Reassessment started',fr:'Réévaluation commencée'},
 REASSESSMENT_COMPLETED:{en:'Reassessment completed',fr:'Réévaluation terminée'},ESCALATION_RAISED:{en:'Escalation raised',fr:'Escalade déclenchée'},
 ESCALATION_ACKNOWLEDGED:{en:'Escalation acknowledged',fr:'Escalade prise en compte'},ESCALATION_RESOLVED:{en:'Escalation resolved',fr:'Escalade résolue'},
 CLINICIAN_ASSIGNMENT:{en:'Clinician assigned',fr:'Clinicien attribué'},CLINICIAN_REASSIGNMENT:{en:'Clinician reassigned',fr:'Clinicien réattribué'},
 HANDOVER_REQUEST:{en:'Handover requested',fr:'Transfert demandé'},HANDOVER_NOTE:{en:'Handover note added',fr:'Note de transfert ajoutée'},
 HANDOVER_ACCEPT:{en:'Handover accepted',fr:'Transfert accepté'},HANDOVER_REJECT:{en:'Handover declined',fr:'Transfert refusé'},
 RECEIVER_ACKNOWLEDGEMENT:{en:'Receiver acknowledged',fr:'Réception confirmée'},HANDOVER_FINALIZED:{en:'Handover completed',fr:'Transfert finalisé'},
 TRIAGE_CLOSED:{en:'Triage closed',fr:'Triage clôturé'}
};
const copy={en:{title:'Triage assessment',status:'Case status',arrived:'Arrival',revision:'Revision',station:'Station',assigned:'Assigned clinician',
 stationRef:'Station',staffRef:'Staff member',ref:'ref.',
 required:'Verified clinical session required',loading:'Loading authorized case',refresh:'Refresh from server',history:'Audit history',loadHistory:'Load audit history',
 noHistory:'No audit events loaded',actionError:'Operation not completed. Review access and refresh before retrying.',unavailable:'Case unavailable or not disclosed',
 context:'Current patient context',none:'Not assigned',priority:'Acuity comes only from the facility’s approved triage policy. If no policy is active, the clinical priority is entered by an authorized clinician.',
 queue:'Queue',noActions:'No action in this step is granted in the current clinical session',more:'Load more history',done:'Done',pending:'Not yet',
 s1:'First look',s1h:'The first look is recorded at the queue when the patient is called.',
 s2:'Vital signs',s2h:'Record observations with units and time on the vital signs screen.',s2link:'Open vital signs',
 s3:'Assessment',s3h:'Assessment notes and observations are recorded by the assessing clinician.',
 s4:'Sign',s4h:'Signing is available while the assessment is in progress and the case has no safety hold.',
 s5:'Handover',s5h:'Request a handover once the priority is set.',hold:'Safety hold active',paused:'Queue paused',done2:'Action completed'},
 fr:{title:'Évaluation de triage',status:'État du dossier',arrived:'Arrivée',revision:'Révision',station:'Poste',assigned:'Clinicien responsable',
 stationRef:'Poste',staffRef:'Membre du personnel',ref:'réf.',
 required:'Session clinique vérifiée obligatoire',loading:'Chargement du dossier autorisé',refresh:'Actualiser depuis le serveur',history:'Historique d’audit',loadHistory:'Charger l’historique',
 noHistory:'Aucun événement d’audit chargé',actionError:'Opération non exécutée. Vérifier l’accès et actualiser avant de réessayer.',unavailable:'Dossier indisponible ou non divulgué',
 context:'Contexte patient actif',none:'Non attribué',priority:'L’acuité provient uniquement de la politique de triage approuvée de l’établissement. Sans politique active, la priorité clinique est saisie par un clinicien autorisé.',
 queue:'File d’attente',noActions:'Aucune action de cette étape n’est accordée dans la session clinique courante',more:'Charger la suite',done:'Terminé',pending:'Pas encore',
 s1:'Premier regard',s1h:'Le premier regard est enregistré dans la file lors de l’appel du patient.',
 s2:'Signes vitaux',s2h:'Saisir les observations avec unités et heure dans l’écran des signes vitaux.',s2link:'Ouvrir les signes vitaux',
 s3:'Évaluation',s3h:'Les notes et observations sont saisies par le clinicien évaluateur.',
 s4:'Signature',s4h:'La signature est possible pendant l’évaluation et en l’absence de blocage de sécurité.',
 s5:'Transfert',s5h:'Demander un transfert une fois la priorité définie.',hold:'Blocage de sécurité actif',paused:'File suspendue',done2:'Action effectuée'}
} as const;
const order=['ARRIVED','WAITING','CALLED','ASSESSING','ASSESSED','PRIORITIZED','ASSIGNED','HANDED_OVER','CLOSED'];
const reached=(stage:string,target:string)=>order.indexOf(stage)>=order.indexOf(target);
/** Never show a full identifier: a plain word plus the last 6 characters as a reference. */
const shortRef=(id:string)=>id.replace(/-/g,'').slice(-6).toUpperCase();
const word=(table:Record<string,L>,code:string,locale:Locale)=>table[code]?.[locale]??stateLabel(code,locale);

export function TriageCaseWorkspace({session,patientId,caseId,locale='en',grantedActions=[]}:{
 session:TriageCaseSession;patientId:string;caseId:string;locale?:Locale;grantedActions:readonly string[];
}){
 const t=copy[locale];
 useFacilityProfile();
 const [state,setState]=useState<CaseSessionView>(()=>session.snapshot());
 const [busy,setBusy]=useState(false);const [error,setError]=useState(false);const [done,setDone]=useState(false);
 const [events,setEvents]=useState<readonly TriageAuditRecord[]>([]);
 const [hasMore,setHasMore]=useState(true);
 const alertRef=useRef<HTMLParagraphElement>(null);const statusRef=useRef<HTMLSpanElement>(null);
 const pager=useMemo(()=>new TriageAuditPager(session),[session]);
 useEffect(()=>{
  let mounted=true;const unsub=session.subscribe(s=>{if(mounted)setState(s);});
  setEvents([]);setHasMore(true);setError(false);setDone(false);
  void session.open(patientId,caseId).catch(()=>{if(mounted)setError(true);});
  return ()=>{mounted=false;unsub();pager.dispose();session.close();};
 },[session,patientId,caseId,pager]);
 useEffect(()=>{if(error)alertRef.current?.focus();},[error]);
 const current=state.case;
 const stage=current?.stage??'';
 const granted=(a:Action)=>grantedActions.includes(a);
 // Sign only when the session holds triage:sign for ASSESSMENT_ATTEST and the server stage allows it (ASSESSING, no hold).
 const canSign=granted('ASSESSMENT_ATTEST')&&triageAction('ASSESSMENT_ATTEST').capability==='triage:sign'&&stage==='ASSESSING'&&!current?.safetyHold;
 async function command(action:Action){
  if(busy||state.status!=='ready')return;
  setBusy(true);setError(false);setDone(false);
  try{
   const commandId=crypto.randomUUID();
   await session.command(commandId,action);
   await session.refresh();
   pager.clear();setEvents([]);setHasMore(true);setDone(true);
   statusRef.current?.focus();
  }catch{setError(true);}finally{setBusy(false);}
 }
 async function loadHistory(){
  if(busy||state.status!=='ready'||!hasMore)return;
  setBusy(true);setError(false);
  try{setEvents(await pager.loadNext());setHasMore(pager.snapshot().nextAfterRevision!==null);}
  catch{setError(true);}finally{setBusy(false);}
 }
 const disabled=busy||state.status!=='ready';
 /** One navy primary per group: the first granted action of the group. */
 const group=(list:readonly Action[])=>{
  const shown=list.filter(granted);
  if(shown.length===0)return <p className={styles.stepState}>{t.noActions}</p>;
  return <div className={styles.actions}>{shown.map((a,i)=><button type="button" key={a} className={i===0?styles.primary:styles.button}
   disabled={disabled} onClick={()=>void command(a)}>{labels[a][locale]}</button>)}</div>;
 };
 const stepState=(ok:boolean)=><p className={styles.stepState}>{ok?t.done:t.pending}</p>;
 return <section className={styles.root} aria-labelledby="triage-case-title" lang={locale}>
  <header className={styles.header}><div><p className={styles.eyebrow}>{t.context}</p><h2 id="triage-case-title">{t.title}</h2></div>
   <p className={styles.status} aria-live="polite"><span ref={statusRef} tabIndex={-1}>{t.status}: {current?word(stages,current.stage,locale):stateLabel(state.status,locale)}</span></p></header>
  {error&&<p role="alert" tabIndex={-1} ref={alertRef} className={styles.notice}>{t.actionError}</p>}
  {done&&!error&&<p role="status" className={styles.info}>{t.done2}</p>}
  {!current?<div className={styles.info} role="status">
   <p>{state.status==='loading'?t.loading:state.status==='refresh-required'?t.refresh:state.status==='closed'?t.required:t.unavailable}</p>
   {state.status==='refresh-required'&&<button type="button" className={styles.primary} onClick={()=>{setError(false);void session.refresh().catch(()=>setError(true));}}>{t.refresh}</button>}
  </div>:<>
   {current.safetyHold&&<p className={styles.notice}>{t.hold}</p>}
   {current.paused&&<p className={styles.info}>{t.paused}</p>}
   <dl className={styles.details}>
    <div><dt>{t.status}</dt><dd>{word(stages,current.stage,locale)}</dd></div>
    <div><dt>{t.arrived}</dt><dd><time dateTime={current.arrivedAt}>{showTime(current.arrivedAt)}</time></dd></div>
    <div><dt>{t.station}</dt><dd>{current.station?<>{t.stationRef} <span className={styles.ref}>{t.ref} {shortRef(current.station)}</span></>:t.none}</dd></div>
    <div><dt>{t.assigned}</dt><dd>{current.assignee?<>{t.staffRef} <span className={styles.ref}>{t.ref} {shortRef(current.assignee)}</span></>:t.none}</dd></div>
    <div><dt>{t.revision}</dt><dd>{current.revision}</dd></div>
   </dl>
   <section aria-labelledby="triage-queue-actions" className={styles.step}>
    <h3 id="triage-queue-actions">{t.queue}</h3>
    {group(['QUEUE_CALL','QUEUE_RECALL','QUEUE_PAUSE','QUEUE_RESUME'])}
   </section>
   <ol className={styles.steps}>
    <li className={styles.step} data-done={reached(stage,'CALLED')}><h3>1. {t.s1}</h3><p>{t.s1h}</p>{stepState(reached(stage,'CALLED'))}</li>
    <li className={styles.step}><h3>2. {t.s2}</h3><p>{t.s2h}</p>
     <div className={styles.actions}><a className={styles.link} href={screenPath("M06-S01")}>{t.s2link}</a></div></li>
    <li className={styles.step} data-done={reached(stage,'ASSESSED')}><h3>3. {t.s3}</h3><p>{t.s3h}</p><p className={styles.stepState}>{t.priority}</p>
     {stepState(reached(stage,'ASSESSED'))}{group(['REASSESSMENT_REQUESTED'])}</li>
    <li className={styles.step} data-done={reached(stage,'ASSESSED')}><h3>4. {t.s4}</h3><p>{t.s4h}</p>{stepState(reached(stage,'ASSESSED'))}
     {canSign?<div className={styles.actions}><button type="button" className={styles.primary} disabled={disabled}
      onClick={()=>void command('ASSESSMENT_ATTEST')}>{labels.ASSESSMENT_ATTEST[locale]}</button></div>:!granted('ASSESSMENT_ATTEST')&&<p className={styles.stepState}>{t.noActions}</p>}</li>
    <li className={styles.step} data-done={reached(stage,'HANDED_OVER')}><h3>5. {t.s5}</h3><p>{t.s5h}</p>{stepState(reached(stage,'HANDED_OVER'))}{group(['HANDOVER_REQUEST'])}</li>
   </ol>
   <section aria-labelledby="triage-audit-heading" className={styles.step}>
    <h3 id="triage-audit-heading">{t.history}</h3>
    {events.length===0?<p>{t.noHistory}</p>:<ol className={styles.history}>{events.map(record=><li key={record.revision}>
      <span>{word(operations,record.operation,locale)}</span><time dateTime={record.occurredAt}>{showTime(record.occurredAt,{seconds:true})}</time><span className={styles.ref}>#{record.revision}</span>
    </li>)}</ol>}
    <div className={styles.actions}><button type="button" className={styles.button} disabled={busy||!hasMore} onClick={()=>void loadHistory()}>{events.length?t.more:t.loadHistory}</button></div>
   </section>
  </>}
 </section>;
}
