/**
 * The drawn forms of the director's workspace, and the commands they send.
 * Each opened form has one command id (cmdRef): sending the same form again after a lost reply is the same command, never a second one.
 * A form acts on the record that was clicked; the service checks the right and the version again.
 */
import {LOST_CODE} from "../../../lib/answer-lost";
import {answerLostText} from "../../../lib/clinical/server-message";
import type {ReactNode} from "react";
import {DocTable,type FormSpec,type Field} from "../../dashboards/dw/dw";
import {INCIDENT_DESCRIPTION_MAX,INCIDENT_CATEGORIES,INCIDENT_SEVERITIES,incidentBody,incidentRefusal,incidentsCall} from "../../../lib/nursing/incidents";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {departmentName} from "../../../lib/service-names";
import {errorKey,safetyLabel,translate} from "../../../lib/hr/i18n";
import {facilityClock,facilityInstant,showTime} from "../../../lib/facility-profile";
import {type View,type GovRow,type DRow,dmy,sameRecord,govPost,toMinor,fromMinor,noteParts,proxyPost,chosenFile,BILLING_APPROVALS,
 type DirectorRegister} from "./shared";
import {decideItem} from "./decisions";
import type {DirectorData} from "./data";
import type {DirectorPieces} from "./pieces";

/** Every form of the workspace. `form_("name")` gives the click handler that opens one; the others open a form for the record that was clicked. */
export function directorForms(w:DirectorData&DirectorPieces){
 const {allowedModule,setForm,cmdRef,people,tr,L,key,outReports,reread,inbox,view,cur,heads,openDep,depStaff,today,entry,apTitle,one,personName,actions,kindOf,amt,
  entries,doc,setDlg}=w;
 /* The module screen where an inbox item is decided; nothing when that module's screen is not open to this facility. */
 const OWNER:Record<string,string>={REQUISITION:"M21-S03",STOCK_REQUEST:"M22-S03",DISCOUNT:"M19-S03",DEPOSIT_REFUND:"M19-S06",LEAVE:"M24-S04",PAYROLL_RUN:"M24-S06",
  PAYROLL_HELD_PAY:"M24-S06",PAY_CHANGE:"M24-S06",PAY_ADVANCE:"M24-S06",FINAL_SETTLEMENT:"M24-S06",PAY_GRADE:"M24-S06",GRADE_ASSIGNMENT:"M24-S06",
  BANK_LAYOUT:"M24-S06",ALLOWANCE_TYPE:"M24-S06",OVERTIME_RATE:"M24-S06"};
 const ownerScreen=(x:DRow)=>{
  if(x.source==="M24"&&x.record)return allowedModule("M24")?"/workforce/hr/list/"+String(x.record)+"/"+String(x.id):null;
  if(x.source==="M19"&&!OWNER[String(x.kind)])return allowedModule("M19")?BILLING_APPROVALS:null;
  const sc=OWNER[String(x.kind??"")];return sc&&allowedModule(sc.slice(0,3))?screenPath(sc):null;};
 const openForm=(spec:FormSpec)=>setForm(spec);
 /** Sends one command to the governance service with the command id of the opened form, so that a retry of the same form is the same command. */
 const gov=(path:string,body:Record<string,unknown>)=>govPost(path,body,cmdRef.current||crypto.randomUUID());
 const F=(k:string,label:string,type:Field["type"]="text",req=false,options?:[string,string][]):Field=>({k,label,type,req,options});
 /** The staff who can sign in, to choose from: two people of one name are two lines, and nobody has to be spelled. */
 const staffChoice:[string,string][]=people instanceof Map?[...people].map(([id,n])=>[id,n] as [string,string]):[];
 /** Why the list of people is empty, said on the form itself: a required choice without a choice would stop the person without a reason. */
 const whoHint=people===null?tr("The staff list is still being read. Close this form and open it again in a moment.","La liste du personnel est en cours de lecture. Fermez ce formulaire et rouvrez-le dans un instant.")
  :!(people instanceof Map)?tr("The staff list could not be read, so nobody can be chosen. Reload the page.","La liste du personnel n’a pas pu être lue : personne ne peut être choisi. Rechargez la page.")
  :people.size===0?tr("Nobody has a sign-in linked to a staff file yet. Human Resources and the administrator add them.","Aucun compte n’est encore lié à un dossier du personnel. Les Ressources humaines et l’administrateur les ajoutent."):undefined;
 const noStaff=tr("No active staff in this department: HR places them first.","Aucun agent actif dans ce service : les RH doivent d’abord l’y placer.");
 /** The refusals of the services in words, by code. */
 const REFUSED:Record<string,[string,string]>={
  audience_has_nobody:["Nobody in this group can receive it.","Personne dans ce groupe ne peut le recevoir."],
  due_in_past:["The date has already passed. Choose today or later.","La date est déjà passée. Choisissez aujourd’hui ou plus tard."],
  date_in_future:["The date has not come yet. Choose today or earlier.","La date n’est pas encore arrivée. Choisissez aujourd’hui ou avant."],
  answer_required:["Write the answer.","Écrivez la réponse."],
  delegation_overlaps:["Somebody is already named for one of these days.","Quelqu’un est déjà désigné pour l’un de ces jours."],
  period_in_past:["This period has already passed.","Cette période est déjà passée."],
  second_person_required:["A second, different person must do this.","Une seconde personne, différente, doit le faire."],
  change_waiting_confirmation:["A change already waits for a second person.","Un changement attend déjà une seconde personne."],
  facility_profile_unchanged:["Nothing was changed.","Rien n’a été modifié."],
  decision_already_made:["This was already decided.","Ceci a déjà été décidé."],
  already_signed:["This was already signed.","Ceci a déjà été signé."],
  already_retired:["This was already decided.","Ceci a déjà été décidé."],
  reason_required:["Write the reason.","Écrivez le motif."],
  invalid_state:["Its state has changed. Open it again.","Son état a changé. Rouvrez-le."],
  no_discount_request:["No discount is waiting any more.","Aucune remise n’est plus en attente."],
  discount_exceeds_charge:["The discount is larger than the charge.","La remise dépasse le montant de l’acte."],
  self_request_refused:["Nobody decides their own request.","Personne ne décide sa propre demande."],
  self_approval_denied:["Nobody decides their own request.","Personne ne décide sa propre demande."],
  maker_checker_denied:["Nobody decides their own request.","Personne ne décide sa propre demande."],
  // Who must decide instead: these three fell to "Not saved. Check what you wrote", which sent the person to look for a mistake that is not there.
  maker_checker_required:["Not saved: you asked for this, or it concerns you. Another person who holds this approval must decide it.",
   "Non enregistré : vous l’avez demandé, ou cela vous concerne. Une autre personne qui détient cette approbation doit décider."],
  decider_must_be_independent:["Not saved: you asked for this, or took the step before. Another person who holds this approval must decide it; the administrator can say who does.",
   "Non enregistré : vous l’avez demandé, ou vous avez fait l’étape précédente. Une autre personne qui détient cette approbation doit décider ; l’administrateur peut dire qui."],
  supplier_payment_same_person:["Not saved: you recorded this invoice, asked for the goods or received them. Another person must approve or record the payment.",
   "Non enregistré : vous avez saisi cette facture, demandé les articles ou les avez reçus. Une autre personne doit approuver ou enregistrer le paiement."],
  conflict_of_interest_declared:["You declared a conflict of interest here: another person decides.",
   "Vous avez déclaré un conflit d’intérêts ici : une autre personne décide."],
  second_signature_not_needed:["One approval is enough here. Open it again and approve.","Une seule approbation suffit ici. Rouvrez et approuvez."],
  second_signature_only:["The director signs first.","Le directeur signe d’abord."],
  invalid_title:["Write a shorter title.","Écrivez un titre plus court."],
  invalid_body:["The message is empty or too long.","Le message est vide ou trop long."],
  invalid_detail:["The detail is empty or too long.","Le détail est vide ou trop long."],
  invalid_note:["The text is too short or too long: between 3 and 500 characters.","Le texte est trop court ou trop long : entre 3 et 500 caractères."],
  invalid_decision_note:["The note is too long: at most 500 characters.","La note est trop longue : 500 caractères au plus."],
  complaint_not_answered:["Record the answer before closing the complaint.","Notez la réponse avant de clore la réclamation."],
  idempotency_collision:["This form was already sent with other words. Close it and open it again.",
   "Ce formulaire a déjà été envoyé avec d’autres mots. Fermez-le et rouvrez-le."],
  charge_code_not_active:["The item itself is not approved yet. It is approved in the Price list first.","L’article lui-même n’est pas encore approuvé. Il l’est d’abord dans la liste des prix."],
  not_found:["It is no longer there. Look at the list again.","Il n’existe plus. Revoyez la liste."],
  own_pay_open:["Tick the box, or leave this payroll to another approver.","Cochez la case, ou laissez cette paie à un autre approbateur."],
  unavailable:["The service did not answer. Try again.","Le service n’a pas répondu. Réessayez."]};
 const refusal=(code:string)=>LOST_CODE.test(code)?answerLostText(L==="fr"?"fr":"en"):code==="self_delegation_refused"?tr("Nobody names themselves acting director.","Personne ne se désigne soi-même intérimaire.")
  :code==="self_approval_refused"?tr("A second, different person confirms.","Une seconde personne, différente, confirme.")
  :code==="invalid_audience"?tr("This audience is not in the hospital’s list.","Ce destinataire n’est pas dans la liste de l’hôpital.")
  :code==="already_corrected"?tr("This entry was already corrected.","Cette écriture a déjà été corrigée.")
  :code==="same_person_cannot_sign_twice"?tr("The second signature is given by another person.","La seconde signature est donnée par une autre personne.")
  :code==="second_signature_required"?tr("The director signs first.","Le directeur signe d’abord.")
  :code==="maker_checker_violation"||code==="self_decision_refused"?tr("Nobody decides their own request.","Personne ne décide sa propre demande.")
  :code==="not_decidable_here"?tr("This request is decided on its own screen.","Cette demande se décide sur son propre écran.")
  :code==="approver_must_be_independent"||code==="self_close_refused"
  ?tr("Nobody decides or closes their own matter: another person does it.","Personne ne décide ni ne clôt sa propre affaire : une autre personne le fait.")
  :code==="version_conflict"||code==="stale_version"?tr("Someone changed this meanwhile. Open it again.","Quelqu’un l’a modifié entre-temps. Rouvrez-le.")
  :code==="own_pay_unknown"
  ?tr("Your sign-in is not linked to a staff file. Open the payroll page and confirm there that none of its lines is your own pay.",
   "Votre connexion n’est pas liée à un dossier du personnel. Ouvrez la page de la paie et confirmez-y qu’aucune ligne n’est votre propre paie.")
  :code==="already_decided"?tr("This incident is already closed.","Cet incident est déjà clos.")
  :code==="duplicate_record"?tr("A change already waits for a second person.","Un changement attend déjà une seconde personne.")
  :/^(?:HEAD|RECRUITMENT)_[A-Z_]+$/.test(code)?safetyLabel(L==="fr"?"fr":"en",code)
  // The billing service adds the missing account to the code (posting_account_not_configured:SUPPLIER_PAYABLE).
  :code.startsWith("posting_account_not_configured")
  ?code.endsWith(":SUPPLIER_PAYABLE")
   ?tr("Not approved: the account for money owed to suppliers is not chosen yet. The finance manager sets it in Billing setup, under System accounts.",
    "Non approuvé : le compte des sommes dues aux fournisseurs n’est pas encore choisi. Le responsable financier le définit dans les paramètres de facturation, sous Comptes système.")
   :tr("Not saved: a posting account is not chosen yet. The finance manager sets it in Billing setup, under System accounts.",
    "Non enregistré : un compte d’imputation n’est pas encore choisi. Le responsable financier le définit dans les paramètres de facturation, sous Comptes système.")
  :REFUSED[code]?tr(REFUSED[code][0],REFUSED[code][1])
  :code==="permission_denied"||code==="capability_denied"||code==="403"?tr("Your job cannot save this.","Votre poste ne permet pas d’enregistrer ceci.")
  :errorKey(code)!=="err.generic"?translate(L==="fr"?"fr":"en",errorKey(code))
  :tr("Not saved. Check what you wrote and try again.","Non enregistré. Vérifiez votre saisie et réessayez.");
 const REG:Partial<Record<View,DirectorRegister>>={approvals:"director-approvals",supplies:"director-supplies",quality:"director-incidents",reports:"director-reports",
  account:"director-account"};
 const rpOne=()=>key&&Array.isArray(outReports)?outReports.find(x=>x.reportId===key)??null:null;
 /** Approves or refuses the open governance report. The version read is sent; a refused step shows the service's words and the list is read again only
  * after a success. */
 const rpStep=async(step:"approve"|"refuse",note:string,id:string):Promise<string|void>=>{const o=rpOne();
  if(!o)return tr("This report is not in the list read.","Ce rapport n’est pas dans la liste lue.");
  const e=await govPost("reports/"+String(o.reportId)+"/"+step,{expectedVersion:o.version,...(note?{note}:{})},id);
  if(e)return refusal(e);reread();};
 /** The inbox item behind the open approval or supply page (matched by its id, or source+id). */
 const deciding=()=>key&&inbox&&typeof inbox==="object"?inbox.items.find(x=>String(x.id)===key||String(x.source??"")+String(x.id??"")===key)??null:null;
 /** Who is asked and about which item: the inbox item (approvals, supplies) or the outgoing report (reports). */
 const askTarget=()=>{const x=deciding();if(x&&x.requestedBy)return {requesterId:String(x.requestedBy),
  subjectRef:String(x.source)+":"+String(x.kind)+":"+String(x.id),subjectTitle:apTitle(x).slice(0,200)};
  const o=view==="reports"?rpOne():null;return o?{requesterId:String(o.createdBy),subjectRef:"GOV:REPORT:"+String(o.reportId),
   subjectTitle:String(o.title??"").slice(0,200)||undefined}:null;};
 const notWaiting=tr("This request is not waiting for your decision.","Cette demande n’attend pas votre décision.");
 /** Sends the decision on the open request to the service that owns it. The request is looked up again, so one that no longer waits is not decided. */
 const decideOpen=async(approve:boolean,note:string,notMyPay:boolean,id:string):Promise<string|void>=>{const x=deciding();
  if(!x)return notWaiting;
  // A sign-in without a staff file: HR cannot tell whether a line of the payroll is this person's own pay, so the person says it.
  if(approve&&x.ownPayUnknown===true&&!notMyPay)return refusal("own_pay_open");
  const e=await decideItem(x,approve,note,id,approve&&notMyPay);
  if(e)return refusal(e);reread();};
 /**
  * Records an entry in the director's account, or corrects one: the correction opens with the present values, replaces the entry and is never an edit.
  * The proof and the reason of a correction are kept in the one note, behind their labels, so that they can be shown apart.
  */
 const accountForm=(old?:DRow):FormSpec=>{
  const c=String(old?.currency??cur),was=noteParts(old?.note),keep=(k:string,value:string)=>old?{[k]:value}:{};
  const now:Record<string,string>={...keep("date",String(old?.entryOn??"").slice(0,10)),...keep("kind",String(old?.kind??"")),...keep("amount",fromMinor(old?.amountMinor,c)),
   ...keep("purpose",was.purpose),...keep("proof",was.proof)};
  return {title:old?tr("Correct details","Corriger"):tr("Record an entry","Saisir une écriture"),submit:tr("Save","Enregistrer"),
   run:v=>{const m=toMinor(v.amount,c);if(m===null)return tr("Enter an amount above zero.","Saisissez un montant supérieur à zéro.");
    if(v.date>today)return refusal("date_in_future");
    if(old&&m===Number(old.amountMinor)&&["date","kind","purpose","proof"].every(k=>(v[k]??"").trim()===now[k]))return refusal("facility_profile_unchanged");
    const note=[v.purpose.trim(),v.proof?.trim()?tr("Proof: ","Justificatif : ")+v.proof.trim():"",
     v.why?.trim()?tr("Correction: ","Rectification : ")+v.why.trim():""].filter(Boolean).join(" · ");
    if(note.length<3||note.length>500)return refusal("invalid_note");
    return gov("account-entries",{entryOn:v.date,kind:v.kind,amountMinor:m,currency:c,...(old?{correctsEntryId:old.entryId}:{}),note}).then(e=>e?refusal(e):reread());},
   fields:[F("date",tr("Date","Date"),"date",true),
    F("kind",tr("Kind","Type"),"select",true,["ADVANCE","REPAYMENT","EXPENSE","REIMBURSEMENT"].map(k=>[k,kindOf(k)] as [string,string])),
    F("amount",tr("Amount","Montant")+(c?" ("+c+")":""),"number",true),F("purpose",tr("Purpose","Objet"),"textarea",true),F("proof",tr("Proof","Justificatif")),
    ...(old?[F("why",tr("Reason for the correction","Motif"),"textarea",true)]:[])].map(f=>({...f,value:now[f.k]}))};};
 const SPEC:Record<string,()=>FormSpec>={
  ask:()=>({title:tr("Ask for more information","Demander un complément"),submit:tr("Save","Enregistrer"),
   run:v=>{const t=askTarget();
    return t?gov("info-requests",{...t,question:v.q}).then(e=>e?refusal(e):reread()):notWaiting;},
   ...((x=>{const h=x?ownerScreen(x):null;return h?{link:{href:h,label:tr("Open the request’s screen","Ouvrir l’écran de la demande")}}:{};})(deciding())),
   fields:[F("q",tr("What you need","Ce qu’il faut"),"textarea",true)]}),
  action:()=>({title:tr("New action","Nouvelle action"),intro:whoHint,submit:tr("Save","Enregistrer"),
   run:v=>v.due<today?refusal("due_in_past"):gov("actions",{title:v.text,ownerId:v.owner,dueOn:v.due}).then(e=>e?refusal(e):reread()),
   fields:[F("text",tr("What to do","Quoi faire"),"text",true),F("owner",tr("Who","Qui"),"select",true,staffChoice),F("due",tr("By when","Échéance"),"date",true)]}),
  /* A report goes to the hospital's incident service, as from the wards. The command id of the opened form makes a second send the same report. */
  incident:()=>({title:tr("Report an incident","Signaler un incident"),submit:tr("Save","Enregistrer"),run:async v=>{
   const at=facilityInstant(v.on??"",v.time||"00:00");
   if(!at)return tr("The hospital’s time zone could not be read. Reload the page.","Le fuseau horaire de l’hôpital n’a pas pu être lu. Rechargez la page.");
   if(Date.parse(at)>Date.now())return tr("The time is still to come. Give the day and time when it happened.","Cette heure est à venir. Indiquez le jour et l’heure des faits.");
   const built=incidentBody({occurredAt:at,category:v.category??"",severity:v.level??"",place:v.other||v.place,description:v.notes??"",immediateAction:v.did,hideReporter:v.hide==="1"},
    cmdRef.current);
   if(!built.ok)
    return built.field==="description"?tr("Write what happened, in at least 10 characters.","Écrivez les faits, en au moins 10 caractères.")
     :tr("Choose the kind and the level.","Choisissez le type et la gravité.");
   const r=await incidentsCall("POST","reports",built.body);if(!r.ok)return incidentRefusal(r.error,L)??refusal(r.error);reread();},
   fields:[F("category",tr("What kind","Type"),"select",true,INCIDENT_CATEGORIES.map(c=>[c.code,c[L]] as [string,string])),
    F("level",tr("Level","Gravité"),"select",true,INCIDENT_SEVERITIES.map(c=>[c.code,c[L]] as [string,string])),
    // Now, until the person says otherwise: most reports are written at once.
    {...F("on",tr("Day it happened","Jour des faits"),"date",true),value:today,max:today},{...F("time",tr("Time","Heure"),"time",true),value:facilityClock(Date.now())},
    // A department chosen from the list is found again on its own page; a word typed by hand may not be.
    ...(heads&&typeof heads==="object"&&heads.items.length
     ?[F("place",tr("Department","Service"),"select",false,heads.items.map(d=>[String(d.name??d.code),departmentName(String(d.name??d.code),L)??""] as [string,string])),
      {...F("other",tr("Or another place","Ou un autre lieu")),len:120}]:[{...F("place",tr("Department or place","Service ou lieu")),len:120}]),
    {...F("notes",tr("What happened","Faits"),"textarea",true),len:INCIDENT_DESCRIPTION_MAX},{...F("did",tr("Done at once","Fait aussitôt"),"textarea"),len:1000},
    F("hide",tr("Hide my name from the report","Masquer mon nom dans la déclaration"),"checkbox")]}),
  entry:()=>accountForm(),
  /* HR names only an active member of the department, so nobody else is offered, and the department is the one that is open. */
  head:()=>({title:openDep?.headName?tr("Change head of department","Changer de responsable"):tr("Name a head","Nommer un responsable"),submit:tr("Save","Enregistrer"),
   intro:Array.isArray(depStaff)&&depStaff.length===0?noStaff:[departmentName(String(openDep?.name??""),L)??"",
    openDep?.headName?tr("This replaces: ","Ceci remplace : ")+String(openDep.headName):"",
    heads&&typeof heads==="object"&&heads.twoPerson
     ?tr("A second person confirms the change before it takes effect.","Une seconde personne confirme le changement avant son effet."):""].filter(Boolean).join(". "),
   ...(openDep&&Array.isArray(depStaff)
    ?{
     run:(v:Record<string,string>)=>proxyPost("/api/hr/proxy/departments/"+encodeURIComponent(String(openDep.id))+"/head",
      {headStaffId:v.head,...(v.why?{reason:v.why}:{})},cmdRef.current||crypto.randomUUID()).then(e=>e?refusal(e):reread())}
    :{off:tr("The staff of this department could not be read from HR.","Le personnel de ce service n’a pas pu être lu aux RH.")}),
   fields:[F("head",tr("New head","Nouveau responsable"),"select",true,Array.isArray(depStaff)?depStaff:[]),
    F("why",tr("Reason (optional)","Motif (facultatif)"),"textarea")]} as FormSpec),
  assistant:()=>({title:tr("Name an assistant head","Nommer un adjoint"),submit:tr("Save","Enregistrer"),
   intro:(openDep?.assistantName?tr("This replaces: ","Ceci remplace : ")+String(openDep.assistantName)+". ":"")
    +(heads&&typeof heads==="object"&&heads.twoPerson
     ?tr("A second person confirms the change before it takes effect.","Une seconde personne confirme le changement avant son effet.")
     :tr("It takes effect at once, in this department only.","Effet immédiat, dans ce service seulement.")),
   ...(openDep&&Array.isArray(depStaff)
    ?{
     run:(v:Record<string,string>)=>proxyPost("/api/hr/proxy/departments/"+encodeURIComponent(String(openDep.id))
      +"/assistant",{assistantStaffId:v.who,...(v.why?{reason:v.why}:{})},cmdRef.current||crypto.randomUUID()).then(e=>e
       ?refusal(e):reread())}
    :{off:tr("The staff of this department could not be read from HR.","Le personnel de ce service n’a pas pu être lu aux RH.")}),
   fields:[F("who",tr("Assistant head","Adjoint"),"select",true,Array.isArray(depStaff)?depStaff:[]),
    F("why",tr("Reason (optional)","Motif (facultatif)"),"textarea")]} as FormSpec),
  assign:()=>({title:tr("Assign","Confier"),intro:whoHint,submit:tr("Save","Enregistrer"),
   run:v=>{const o=one;if(!o||o.version==null)return tr("This incident is not in the list read.","Cet incident n’est pas dans la liste lue.");
    if(!v.owner)return tr("Choose who follows it up.","Choisissez qui assure le suivi.");
    return proxyPost("/api/incidents/proxy/"+o.incidentId+"/assign",{commandId:cmdRef.current||crypto.randomUUID(),expectedVersion:o.version,assigneeId:v.owner,
     ...(v.note?{note:v.note}:{})},cmdRef.current||crypto.randomUUID()).then(e=>e
      ?refusal(e):reread());},
   fields:[F("owner",tr("Who follows it up","Qui suit"),"select",true,people instanceof Map?[...people].map(([id,n])=>[id,n] as [string,string]):[]),
    F("note",tr("Note (optional)","Note"),"textarea")]}),
  closeInc:()=>({title:tr("Close incident","Clore"),submit:tr("Close","Clore"),
   run:v=>{const o=one;if(!o||o.version==null)return tr("This incident is not in the list read.","Cet incident n’est pas dans la liste lue.");
    return proxyPost("/api/incidents/proxy/"+o.incidentId+"/close",{commandId:cmdRef.current||crypto.randomUUID(),expectedVersion:o.version,
     note:v.note},cmdRef.current||crypto.randomUUID()).then(e=>e
      ?refusal(e):reread());},
   fields:[F("note",tr("What was found and done","Constat et mesures"),"textarea",true)]}),
  correct:()=>entry?accountForm(entry):{title:tr("Correct details","Corriger"),submit:tr("Save","Enregistrer"),fields:[],
   off:tr("Open the entry to correct first.","Ouvrez d’abord l’écriture à corriger.")},
  attach:()=>({title:tr("Attach a file","Joindre un fichier"),submit:tr("Attach","Joindre"),
   run:async()=>{const reg=REG[view];if(!reg||!key)return tr("Open the record first.","Ouvrez d’abord le dossier.");const f=await chosenFile("f-file");
    if(!f)return tr("Choose a file.","Choisissez un fichier.");
    return gov("records/"+reg+"/"+encodeURIComponent(key)+"/attachments",f).then(e=>e==="attachment_too_large"
     ?tr("The file is larger than the hospital allows.","Le fichier dépasse la taille admise par l’hôpital."):e?refusal(e):reread());},
   fields:[F("file",tr("File","Fichier"),"file",true)]}),
 };
 /** Opens a form for the one record that was clicked. */
 const openFor=(spec:FormSpec)=>{cmdRef.current=crypto.randomUUID();openForm(spec);};
 const gone=tr("It changed meanwhile. Close this and look at the list again.","Changé entre-temps. Fermez et revoyez la liste.");
 /** Closes an open action with a note of what was done. The action is looked up again at sending, so one that is no longer open is not closed twice. */
 const markDone=(a:DRow)=>openFor({title:tr("Mark done","Marquer fait"),intro:String(a.title??"")+" · "+personName(a.ownerId),submit:tr("Save","Enregistrer"),
  run:v=>{const x=sameRecord<DRow>(actions,"actionId",a.actionId,"OPEN");
   return x?gov("actions/"+String(x.actionId)+"/done",{expectedVersion:x.version,note:v.note}).then(e=>e?refusal(e):reread()):gone;},
  fields:[F("note",tr("What was done","Ce qui a été fait"),"textarea",true)]});
 /** Confirms an account entry that waits for a second person. The box must be ticked, and the entry must still be waiting; the service decides who may
  * confirm. */
 const confirmEntry=(e:DRow)=>openFor({title:tr("Confirm","Confirmer"),
  intro:[dmy(e.entryOn),kindOf(e.kind),amt(e.amountMinor,e.currency),String(e.note??"")].filter(Boolean).join(" · "),submit:tr("Confirm","Confirmer"),
  run:v=>{if(v.ok!=="1")return tr("Tick the box once you have checked.","Cochez la case après vérification.");
   const x=sameRecord<DRow>(entries,"entryId",e.entryId,"WAITING");return x?gov("account-entries/"+String(x.entryId)+"/confirm",{}).then(r=>r?refusal(r):reread()):gone;},
  fields:[F("ok",tr("I have checked this","J’ai vérifié"),"checkbox")]});
 /** The other answer to an entry that waits (V1397): it stays in the list as written, with who refused it and why. */
 const refuseEntry=(e:DRow)=>openFor({title:tr("Refuse","Refuser"),
  intro:[dmy(e.entryOn),kindOf(e.kind),amt(e.amountMinor,e.currency),String(e.note??"")].filter(Boolean).join(" · "),submit:tr("Refuse","Refuser"),
  run:v=>{const x=sameRecord<DRow>(entries,"entryId",e.entryId,"WAITING");
   return x?gov("account-entries/"+String(x.entryId)+"/refuse",{reason:v.why}).then(r=>r?refusal(r):reread()):gone;},
  fields:[F("why",tr("Reason","Motif"),"textarea",true)]});
 /** "New action" already filled in: for an item the stores are short of, or for the head of a department (owner: the person's sign-in). */
 const giveAction=(text:string,owner="",intro="")=>{const spec=SPEC.action();
  openFor({...spec,intro:[whoHint,intro].filter(Boolean).join(" "),fields:spec.fields.map(f=>f.k==="text"?{...f,value:text}:f.k==="owner"?{...f,value:owner}:f)});};
 /** Names the person who answers a complaint. The governance service checks the right and the version. */
 const assignComplaint=(c:GovRow)=>openFor({title:tr("Assign","Confier"),intro:[whoHint,String(c.subject??"")].filter(Boolean).join(" "),submit:tr("Save","Enregistrer"),
  run:v=>gov("complaints/"+String(c.complaintId)+"/assign",{expectedVersion:c.version,assignedTo:v.owner}).then(e=>e?refusal(e):reread()),
  fields:[F("owner",tr("Who answers it","Qui répond"),"select",true,people instanceof Map?[...people].map(([id,n])=>[id,n] as [string,string]):[])]});
 /** Drawn printout "Complaint and answer" (RÉCLAMATION ET RÉPONSE) from the complaint as the service sent it. */
 const complaintSheet=(c:GovRow)=>doc(tr("Complaint and answer","Réclamation et réponse"),
  <DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]}
   rows={[[tr("Complaint","Réclamation"),String(c.code??"")+" · "+String(c.subject??"")],[tr("Detail","Détail"),String(c.detail??"")],
    [tr("Received","Reçue"),showTime(String(c.createdAt??""))],[tr("Answer","Réponse"),String(c.response??"")],
    [tr("Answered","Répondue"),c.answeredAt?showTime(String(c.answeredAt)):"—"]]}/>);
 /* One command id per opened form: a retry after a lost reply replays on the server, never duplicates. */
 const form_=(id:keyof typeof SPEC)=>()=>{cmdRef.current=crypto.randomUUID();openForm(SPEC[id]());};
 const dialog=(title:string,body:ReactNode)=>setDlg({title,body});
 return {whoHint,openFor,gov,F,refusal,rpOne,rpStep,deciding,decideOpen,markDone,confirmEntry,refuseEntry,giveAction,assignComplaint,complaintSheet,form_,dialog};
}
export type DirectorForms=ReturnType<typeof directorForms>;
