"use client";

/**
 * Staff screen for people who act for a patient in the portal (drawing 20). Access is given only after the evidence was checked, and it can be
 * revoked at any time.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import "../drawn/Dw20";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useCallback,useEffect,useRef,useState} from "react";
import {Ban,Eye,FilePlus,LogIn,Play,RefreshCw,ShieldCheck,UserPlus} from "lucide-react";
import {call,code,uuid,type GrantRow} from "../../lib/patient-portal/client";
import {isPortalRight,rightWord,toCode} from "../../lib/patient-portal/words";
import styles from "./portal-support-desk.module.css";
import {Badge,Button,CheckField,ConfirmDialog,InFrontDialog,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,Panel,RequiredNote,StateMessage,TabList,TabPanel,WorklistTable,facilityInputToIso,type Column,type Tone} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {PortalStaffDesk,useIntentKey,usePortalRules,type DeskSection} from "./PortalStaffDesk";
import {Steps} from "../ui/Steps";
import {useLooksOnly} from "../../lib/app-shell/viewer-access";
import {DetailPanel} from "../ui/DetailPanel";
import {Dw20} from "../drawn/Dw20";
import {Head} from "./portal-kit";
import {ProxyRequestsPanel} from "./ProxyRequestsPanel";
import {ProfileRequestsPanel} from "./ProfileRequestsPanel";
import {InstallerScreen,PortalInvitationsScreen,PortalSettingsScreen,installerWords,invitationsWords,portalSettingsWords} from "./PortalAdminDrawn";

type Locale="en"|"fr";
type Phase="loading"|"ready"|"error"|"signin"|"forbidden";
type Tab="TODO"|"ACTIVE"|"ENDED"|"ALL";
/** Care-team sections of the portal on this page; ACCESS is the family and carer access below. */
type Section="ACCESS"|"INSTALLER"|"PORTAL"|"INVITES"|DeskSection;
const READABLE:readonly Section[]=["ACCOUNTS","ACCESS","BOOKINGS","RELEASES","CORRECTIONS"];
const dict={
 en:{
  intro:"Let one person see and manage the portal record of another, for example a parent for a child.",
  warning:"Access for another person needs proof of the relationship, one member of staff to check it and a different one to approve it. It ends on its end date or when it is withdrawn.",warningOne:"Access for another person needs proof of the relationship. One person may prepare, check and approve it, but never an access for themselves. It ends on its end date or when it is withdrawn.",notOwn:"I am not this patient, and I am not the person who receives this access.",
  refresh:"Refresh",loading:"Loading access records",empty:"No one has been given access to another person’s record yet.",noMatch:"No access record matches this search or tab.",
  signIn:"Sign in with your hospital account to see this page.",signInAction:"Sign in",forbidden:"Your role does not allow you to see or change access for another person.",
  unavailable:"The access records could not be loaded. Nothing was changed.",offline:"You are offline. Changes cannot be saved until the connection is back.",
  list:"Access records",search:"Search by patient name",filter:"Access records by state",todo:"To check or approve",active:"Active",ended:"Ended",all:"All",
  newGrant:"Add a proxy",subject:"Patient whose record is opened",proxy:"Portal account of the person who will act for the patient",
  relationship:"Relationship to the patient",scopes:"What this person may do",choose:"Select",noName:"Name not available",
  noConfig:"No relationship type or permission has been set up yet. A portal administrator must add them first.",
  accountsFail:"The portal accounts could not be loaded, so access cannot be recorded now.",configFail:"The portal settings could not be loaded, so access cannot be recorded now.",noAccounts:"No open portal account exists yet.",
  evidence:"Reference of the proof of relationship",from:"Starts on",until:"Ends on",submit:"Save as draft",
  verifyRef:"Reference of the independent check",verify:"Confirm the check",activate:"Approve after checking",checkTitle:"Check and approve",
  revoke:"Remove access",revokeReason:"Reason for withdrawing access",revokeHint:"A few words, for example: request of the patient.",confirmRevoke:"This person will lose access to the patient’s record straight away.",
  select:"Open",person:"Person",patient:"Patient",status:"State",expires:"Until",open:"Action",selected:"Selected access record",none:"Open an access record from the list first.",
  invalid:"Check the patient, the account, the relationship, the references and the dates.",needRef:"Enter a reference of at least 3 characters.",needReason:"Give the reason in a few plain words.",
  failure:"The request was refused: ",ok:"Saved. The access record is now: ",
  language:"Language",busy:"Saving",
  sections:"Portal work",accounts:"Portal accounts",settings:"Portal settings",access:"Family access",messages:"Patient messages",bookings:"Booking requests",releases:"Result releases",corrections:"Correction requests"
 },
 fr:{
  intro:"Permettre à une personne de consulter et de gérer le dossier du portail d’une autre, par exemple un parent pour son enfant.",
  warning:"L’accès au dossier d’une autre personne exige une preuve du lien, un membre du personnel pour la vérifier et un autre pour l’approuver. Il prend fin à sa date de fin ou lorsqu’il est retiré.",warningOne:"L’accès au dossier d’une autre personne exige une preuve du lien. Une seule personne peut le préparer, le vérifier et l’approuver, mais jamais un accès pour elle-même. Il prend fin à sa date de fin ou lorsqu’il est retiré.",notOwn:"Je ne suis pas ce patient, ni la personne qui reçoit cet accès.",
  refresh:"Actualiser",loading:"Chargement des accès",empty:"Personne n’a encore reçu l’accès au dossier d’une autre personne.",noMatch:"Aucun accès ne correspond à cette recherche ou à cet onglet.",
  signIn:"Connectez-vous avec votre compte hospitalier pour voir cette page.",signInAction:"Se connecter",forbidden:"Votre rôle ne vous permet pas de consulter ni de modifier l’accès pour une autre personne.",
  unavailable:"Les accès n’ont pas pu être chargés. Rien n’a été modifié.",offline:"Vous êtes hors connexion. Les modifications ne peuvent pas être enregistrées avant le retour de la connexion.",
  list:"Accès enregistrés",search:"Rechercher par nom de patient",filter:"Accès par état",todo:"À vérifier ou approuver",active:"Actifs",ended:"Terminés",all:"Tous",
  newGrant:"Ajouter un proche",subject:"Patient dont le dossier est ouvert",proxy:"Compte portail de la personne qui agira pour le patient",
  relationship:"Lien avec le patient",scopes:"Ce que cette personne peut faire",choose:"Choisir",noName:"Nom non disponible",
  noConfig:"Aucun type de lien ni aucune permission n’a encore été configuré. Un administrateur du portail doit d’abord les ajouter.",
  accountsFail:"Les comptes du portail n’ont pas pu être chargés : l’accès ne peut pas être enregistré pour le moment.",configFail:"Les paramètres du portail n’ont pas pu être chargés : l’accès ne peut pas être enregistré pour le moment.",noAccounts:"Aucun compte portail ouvert pour le moment.",
  evidence:"Référence de la preuve du lien",from:"Début",until:"Fin",submit:"Enregistrer comme brouillon",
  verifyRef:"Référence de la vérification indépendante",verify:"Confirmer la vérification",activate:"Approuver",checkTitle:"Vérifier et approuver",
  revoke:"Retirer",revokeReason:"Motif du retrait de l’accès",revokeHint:"Quelques mots, par exemple : demande du patient.",confirmRevoke:"Cette personne perdra immédiatement l’accès au dossier du patient.",
  select:"Ouvrir",person:"Proche",patient:"Patient",status:"État",expires:"Fin",open:"Action",selected:"Accès sélectionné",none:"Ouvrez d’abord un accès dans la liste.",
  invalid:"Vérifiez le patient, le compte, le lien, les références et les dates.",needRef:"Saisissez une référence d’au moins 3 caractères.",needReason:"Indiquez le motif en quelques mots simples.",
  failure:"Demande refusée : ",ok:"Enregistré. L’accès est maintenant : ",
  language:"Langue",busy:"Enregistrement",
  sections:"Travail du portail",accounts:"Comptes du portail",settings:"Paramètres du portail",access:"Accès des proches",messages:"Messages des patients",bookings:"Demandes de rendez-vous",releases:"Communication des résultats",corrections:"Demandes de correction"
 }
} as const;
const blank={subject:"",proxy:"",relationship:"",scopes:[] as string[],evidence:"",from:"",until:"",verifyRef:"",reason:""};
type Form=typeof blank;
type Account={id:string;subject_ref:string;status:string};
type Config={kind:string;code:string;active:boolean};
const TODO=["DRAFT","VERIFIED"];
const tabOf=(status:string):Exclude<Tab,"ALL">=>TODO.includes(status)?"TODO":status==="ACTIVE"?"ACTIVE":"ENDED";
const toneOf=(status:string):Tone|undefined=>status==="ACTIVE"?"good":status==="VERIFIED"?"good":undefined;
/** People who act for a patient in the portal: grant, check the evidence, activate, revoke. The portal service decides every step. */
export function ProxyAccessWorkbench(){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();
 const t=dict[lang];
 const [form,setForm]=useState<Form>(blank);
 const oneDecides=usePortalRules().onePersonDecidesAccess===true;const [notOwn,setNotOwn]=useState(false);
 const [rows,setRows]=useState<GrantRow[]>([]);
 const [selected,setSelected]=useState<GrantRow|null>(null);
 const [phase,setPhase]=useState<Phase>("loading");
 const [message,setMessage]=useState<{text:string;good:boolean}|null>(null);
 const [busy,setBusy]=useState(false);
 const [confirmRevokeOpen,setConfirmRevokeOpen]=useState(false);
 /** The place in the page head where this page and its desks put their own action; `adding`: the "Add a proxy" form open in front of the list. */
 const [headSlot,setHeadSlot]=useState<HTMLElement|null>(null);const [adding,setAdding]=useState(false);
 const [tab,setTab]=useState<Tab>("TODO");const [query,setQuery]=useState("");
 const [offline,setOffline]=useState(false);
 /** A person with the reading right only (the hospital director) is offered the lists that right opens; messages, invitations and the settings need more. */
 const looks=useLooksOnly("M18");
 const [section,setSection]=useState<Section>("ACCESS");
 // The drawn menu items open this screen on their own section: "Portal invitations" with ?section=invitations,
 // "Installer" with ?section=installer and "Settings" with ?section=portal; the work that waits for staff can be linked to as well.
 // Any other value keeps Family access.
 useEffect(()=>{const s=new URLSearchParams(window.location.search).get("section");
  if(s==="invitations")setSection("INVITES");else if(s==="installer")setSection("INSTALLER");else if(s==="portal")setSection("PORTAL");
  else if(s==="messages"||s==="bookings"||s==="corrections"||s==="accounts")setSection(s.toUpperCase() as Section);},[]);
 const shown=useRef(false);
 const set=(k:Exclude<keyof Form,"scopes">)=>(v:string)=>setForm(f=>({...f,[k]:v}));
 // undefined: still reading; null: the read failed. A failed read is never shown as an empty list.
 const [accounts,setAccounts]=useState<Account[]|null|undefined>(undefined);
 const [config,setConfig]=useState<Config[]|null|undefined>(undefined);
 /** quiet: the timed refresh. It keeps the list and the selection on screen and ignores a passing failure. */
 const refresh=useCallback(async(quiet=false)=>{
  const [r,a,c]=await Promise.all([call<GrantRow[]>("GET","proxy-grants",{query:{limit:50}}),
   call<Account[]>("GET","accounts",{query:{limit:100}}),call<Config[]>("GET","config",{query:{limit:100}})]);
  if(quiet&&shown.current&&!r.ok&&r.status!==401&&r.status!==403)return;
  if(!r.ok&&r.status===401&&shown.current){stayOpen("ready","signin");return;}
  setAccounts(a.ok?a.data:null);setConfig(c.ok?c.data:null);
  if(r.ok){shown.current=true;setRows(r.data);setSelected(p=>r.data.find(x=>x.id===p?.id)||null);setPhase("ready");}
  else{shown.current=false;setRows([]);setSelected(null);
   setPhase(r.status===401?"signin":r.status===403?"forbidden":"error");}
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 useAutoRefresh(()=>refresh(true),!busy);
 useEffect(()=>{
  const sync=()=>setOffline(navigator.onLine===false);
  sync();window.addEventListener("online",sync);window.addEventListener("offline",sync);
  return()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};
 },[]);
 const fail=(text:string)=>setMessage({text,good:false});
 // One Idempotency-Key per intent (audit SY-12): a retry of the same route and body reuses it; success or a change starts a new one.
 const intent=useIntentKey();
 const run=async(route:string,body:object)=>{
  if(busy)return;
  setBusy(true);setMessage(null);
  try{
   const r=await call<{status:string}>("POST",route,{body,key:intent.key(route+"|"+JSON.stringify(body))});
   if(!r.ok){fail(serverMessage(r.code,lang));return;}
   intent.done();setNotOwn(false);
   if(route==="proxy-grants"){setForm(blank);setAdding(false);}await refresh(true);setMessage({text:t.ok+stateLabel(r.data.status,lang).toLowerCase()+".",good:true});
  }finally{setBusy(false);}
 };
 const create=()=>{
  const scopes=form.scopes;
  const fromIso=facilityInputToIso(form.from),untilIso=facilityInputToIso(form.until);
  const a=fromIso?Date.parse(fromIso):NaN,b=untilIso?Date.parse(untilIso):NaN;
  if(!uuid.test(form.subject.trim())||!uuid.test(form.proxy.trim())||!code.test(form.relationship)||
   !scopes.length||!scopes.every(s=>code.test(s))||form.evidence.trim().length<3||
   !fromIso||!untilIso||!Number.isFinite(a)||!Number.isFinite(b)||b<=a){fail(t.invalid);return;}
  void run("proxy-grants",{subjectRef:form.subject.trim(),proxyAccountId:form.proxy.trim(),
   relationshipCode:form.relationship,scopes,evidenceRef:form.evidence.trim(),
   effectiveAt:fromIso,expiresAt:untilIso});
 };
 const act=(action:"verify"|"activate"|"revoke")=>{
  if(!selected){fail(t.none);return;}
  const path="proxy-grants/"+selected.id+"/"+action;
  if(action==="verify"){
   if(form.verifyRef.trim().length<3){fail(t.needRef);return;}
   void run(path,{expectedVersion:selected.version,evidenceRef:form.verifyRef.trim(),...(notOwn?{notOwnAccess:true}:{})});
  }else if(action==="revoke"){
   if(!code.test(toCode(form.reason))){fail(t.needReason);return;}
   setConfirmRevokeOpen(true);
  }else void run(path,{expectedVersion:selected.version,...(notOwn?{notOwnAccess:true}:{})});
 };
 const executeRevoke=()=>{
  setConfirmRevokeOpen(false);
  if(!selected)return;
  void run("proxy-grants/"+selected.id+"/revoke",{expectedVersion:selected.version,reason:toCode(form.reason)});
 };
 const ids=[...rows.map(r=>r.subject_ref),...(accounts??[]).map(a=>a.subject_ref),selected?.subject_ref??""].filter(Boolean);
 const who=usePatientIdentities(ids);
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):t.noName;
 const relationships=(config??[]).filter(c=>c.active&&c.kind==="RELATIONSHIP"),scopeCodes=(config??[]).filter(c=>c.active&&c.kind==="SCOPE"&&isPortalRight(c.code));
 const openAccounts=(accounts??[]).filter(a=>a.status!=="CLOSED"&&a.subject_ref!==form.subject);
 const toggle=(scope:string,on:boolean)=>setForm(f=>({...f,scopes:on?[...f.scopes,scope]:f.scopes.filter(s=>s!==scope)}));
 const q=query.trim().toLowerCase();
 // Records waiting for a check or an approval come first, then the ones that end soonest.
 const visible=rows.filter(r=>(tab==="ALL"||tabOf(r.status)===tab)&&(!q||name(r.subject_ref).toLowerCase().includes(q)))
  .sort((a,b)=>Number(TODO.includes(b.status))-Number(TODO.includes(a.status))||String(a.expires_at).localeCompare(String(b.expires_at)));
 const count=(k:Tab)=>rows.filter(r=>k==="ALL"||tabOf(r.status)===k).length;
 const tabs=[{key:"TODO" as const,label:t.todo,count:count("TODO")},{key:"ACTIVE" as const,label:t.active,count:count("ACTIVE")},{key:"ENDED" as const,label:t.ended,count:count("ENDED")},{key:"ALL" as const,label:t.all,count:count("ALL")}];
 const columns:Column<GrantRow>[]=[
  // Drawn first column "Person": the one who acts for the patient, named from their portal account.
  {key:"person",label:t.person,render:r=>{const a=(accounts??[]).find(x=>x.id===r.proxy_account_id);return a?name(a.subject_ref):t.noName;}},
  {key:"patient",label:t.patient,render:r=><strong>{name(r.subject_ref)}</strong>},
  {key:"status",label:t.status,render:r=><Badge tone={toneOf(r.status)}>{stateLabel(r.status,lang)}</Badge>},
  {key:"relationship",label:t.relationship,render:r=>stateLabel(r.relationship_code,lang)},
  {key:"scopes",label:t.scopes,render:r=>r.scopes.map(x=>rightWord(x,lang)).join(", ")||"—"},
  {key:"expires",label:t.expires,render:r=>showTime(r.expires_at)},
  {key:"open",label:t.open,render:r=><button type="button" className="button-open" aria-haspopup="dialog" aria-label={t.select+": "+name(r.subject_ref)} onClick={()=>{setSelected(r);setNotOwn(false);setForm(f=>({...f,verifyRef:"",reason:""}));}}><Eye aria-hidden="true"/>{t.select}</button>},
 ];
 return <div className={styles.workbench} lang={lang} data-screen-id="M18-S07">
  <Dw20>
   {/* Page actions stand here, right of the title: the main one filled. A desk below sends its own action to the same place. */}
   <Head icon="users" title={screenLabel("M18-S07",lang)} sub={t.intro} actions={<><span ref={setHeadSlot} data-head-actions="" style={{display:"contents"}}/>
    {section==="ACCESS"&&phase==="ready"&&!looks&&<button type="button" className="button-primary b" aria-haspopup="dialog" onClick={()=>{setMessage(null);setAdding(true);}}><UserPlus aria-hidden="true"/><span>{t.newGrant}</span></button>}</>}/>
   <div className="cx-chips bare" role="group" aria-label={t.sections}>{[{key:"INVITES" as const,label:invitationsWords(lang).name},{key:"ACCOUNTS" as const,label:t.accounts},{key:"ACCESS" as const,label:t.access},{key:"MESSAGES" as const,label:t.messages},{key:"BOOKINGS" as const,label:t.bookings},{key:"RELEASES" as const,label:t.releases},{key:"CORRECTIONS" as const,label:t.corrections},{key:"INSTALLER" as const,label:installerWords(lang).name},{key:"SETTINGS" as const,label:t.settings},{key:"PORTAL" as const,label:portalSettingsWords(lang).name}].filter(x=>!looks||READABLE.includes(x.key)).map(tab=>
    <button key={tab.key} id={"m18-section-tab-"+tab.key} type="button" aria-pressed={section===tab.key} onClick={()=>{setSection(tab.key);setMessage(null);}}>{tab.label}</button>)}</div>
  </Dw20>
  <div className={styles.head}>
   <OutsideShell><Field label={t.language} lang={lang}><select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></Field></OutsideShell>
   {section==="ACCESS"&&<Button icon={RefreshCw} onClick={()=>void refresh()} disabled={busy}>{t.refresh}</Button>}
  </div>
  {section==="INSTALLER"&&<InstallerScreen lang={lang}/>}
  {section==="INVITES"&&<PortalInvitationsScreen lang={lang} onWorkflow={()=>{setSection("ACCOUNTS");setMessage(null);}}/>}
  {section==="PORTAL"&&<PortalSettingsScreen lang={lang}/>}
  {section!=="ACCESS"&&section!=="INSTALLER"&&section!=="PORTAL"&&section!=="INVITES"&&<TabPanel idPrefix="m18-section" tabKey={section} active>
   {offline&&<p role="alert" className={styles.banner} data-tone="danger">{t.offline}</p>}
   {message&&<p role={message.good?"status":"alert"} aria-live="polite" className={styles.banner} data-tone={message.good?"good":"danger"}>{message.text}</p>}
   <div className={styles.workbench}><PortalStaffDesk section={section} lang={lang} offline={offline} busy={busy} setBusy={setBusy} say={(text,good)=>setMessage({text,good})} notice={message} headSlot={headSlot}/></div>
  </TabPanel>}
  {section==="ACCESS"&&<TabPanel idPrefix="m18-section" tabKey="ACCESS" active>
  <div className={styles.workbench}>
  <p className={styles.note} role="note">{oneDecides?t.warningOne:t.warning}</p>
  {offline&&<p role="alert" className={styles.banner} data-tone="danger">{t.offline}</p>}
  {message&&<p role={message.good?"status":"alert"} aria-live="polite" className={styles.banner} data-tone={message.good?"good":"danger"}>{message.text}</p>}
  {phase==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {phase==="signin"&&<StateMessage kind="login" lang={lang} message={t.signIn} action={<Button href="/login" icon={LogIn}>{t.signInAction}</Button>}/>}
  {phase==="forbidden"&&<StateMessage kind="denied" lang={lang} message={t.forbidden}/>}
  {phase==="error"&&<StateMessage kind="unavailable" lang={lang} message={t.unavailable} onRetry={()=>void refresh()}/>}
  {phase==="ready"&&<>
   <Panel title={t.list}>
    {rows.length===0?<StateMessage kind="empty" message={t.empty}/>:<div className={styles.tools}>
     <Field label={t.search} lang={lang}><input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></Field>
     <TabList tabs={tabs} active={tab} onChange={setTab} label={t.filter} idPrefix="m18-proxy"/>
     <TabPanel idPrefix="m18-proxy" tabKey={tab} active>
      <WorklistTable caption={t.list} columns={columns} rows={visible} rowKey={r=>r.id} state={visible.length?undefined:{kind:"empty",message:t.noMatch}}/>
     </TabPanel>
    </div>}
   </Panel>
   {/* The chosen access record opens in front of the list, not below it. */}
   <DetailPanel open={selected!==null} onClose={()=>setSelected(null)} title={t.selected+(selected?": "+name(selected.subject_ref):"")} closeLabel={lang==="fr"?"Fermer":"Close"}>
    {message&&<p role={message.good?"status":"alert"} className={styles.banner} data-tone={message.good?"good":"danger"}>{message.text}</p>}
    {selected&&<div className="form-stack">
     <Steps of="M18"><FormSection legend={t.checkTitle}>
      <Field label={t.verifyRef} lang={lang}><input value={form.verifyRef} onChange={e=>set("verifyRef")(e.target.value)} spellCheck={false} autoComplete="off"/></Field>
      {oneDecides&&(selected.status==="DRAFT"||selected.status==="VERIFIED")&&<CheckField label={t.notOwn} lang={lang} checked={notOwn} onChange={setNotOwn}/>}
      <div className="form-actions">
       <Button icon={ShieldCheck} disabled={busy||offline||selected.status!=="DRAFT"} onClick={()=>act("verify")}>{t.verify}</Button>
       <Button icon={Play} disabled={busy||offline||selected.status!=="VERIFIED"} onClick={()=>act("activate")}>{t.activate}</Button>
      </div>
     </FormSection>
     <FormSection legend={t.revoke}>
      <Field label={t.revokeReason} lang={lang} hint={t.revokeHint}><input value={form.reason} maxLength={64} onChange={e=>set("reason")(e.target.value)} autoComplete="off"/></Field>
      <div className="form-actions"><Button variant="danger" icon={Ban} disabled={busy||offline||selected.status==="REVOKED"} onClick={()=>act("revoke")}>{t.revoke}</Button></div>
     </FormSection></Steps>
    </div>}
   </DetailPanel>
   <Steps of="M18"><InFrontDialog open={adding&&section==="ACCESS"} onClose={()=>setAdding(false)} title={t.newGrant} icon={UserPlus} size="wide" lang={lang} busy={busy}>
    {message&&!message.good&&<p role="alert" className={styles.banner} data-tone="danger">{message.text}</p>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();create();}}>
     <FormError message={accounts===null?t.accountsFail:config===null?t.configFail:null}/>
     {config&&(!relationships.length||!scopeCodes.length)&&<StateMessage kind="empty" message={t.noConfig}/>}
     {accounts&&!accounts.some(a=>a.status!=="CLOSED")&&<StateMessage kind="empty" message={t.noAccounts}/>}
     <RequiredNote lang={lang}/>
     <FormSection legend={t.newGrant} columns={2}>
      <div className="field-wide"><PatientPicker id="m18-subject" lang={lang} label={t.subject} value={form.subject} onChange={set("subject")}/></div>
      <Field label={t.proxy} lang={lang} required wide><select value={form.proxy} onChange={e=>set("proxy")(e.target.value)}><option value="">{t.choose}</option>
       {openAccounts.map(a=><option key={a.id} value={a.id}>{name(a.subject_ref)} · {stateLabel(a.status,lang)}</option>)}</select></Field>
      <Field label={t.relationship} lang={lang} required><select value={form.relationship} onChange={e=>set("relationship")(e.target.value)}><option value="">{t.choose}</option>
       {relationships.map(c=><option key={c.code} value={c.code}>{stateLabel(c.code,lang)}</option>)}</select></Field>
      <Field label={t.evidence} lang={lang} required><input value={form.evidence} onChange={e=>set("evidence")(e.target.value)} spellCheck={false} autoComplete="off"/></Field>
      <FacilityDateTimeInput label={t.from} lang={lang} required value={form.from} onChange={set("from")}/>
      <FacilityDateTimeInput label={t.until} lang={lang} required value={form.until} onChange={set("until")}/>
     </FormSection>
     <FormSection legend={t.scopes} columns={2}>
      {scopeCodes.map(c=><CheckField key={c.code} label={rightWord(c.code,lang)} lang={lang} checked={form.scopes.includes(c.code)} onChange={on=>toggle(c.code,on)}/>)}
     </FormSection>
     <FormActions primary={t.submit} icon={<FilePlus aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={offline||!accounts||!config}/>
    </form>
   </InFrontDialog></Steps>
  </>}
  <ProxyRequestsPanel lang={lang}/>
  <ProfileRequestsPanel lang={lang}/>
  </div>
  </TabPanel>}
  <ConfirmDialog
   open={confirmRevokeOpen&&Boolean(selected)}
   lang={lang}
   tone="danger"
   busy={busy}
   title={t.revoke}
   patientName={selected?name(selected.subject_ref):undefined}
   message={t.confirmRevoke}
   confirmLabel={t.revoke}
   onCancel={()=>setConfirmRevokeOpen(false)}
   onConfirm={executeRevoke}
  />
 </div>;
}
