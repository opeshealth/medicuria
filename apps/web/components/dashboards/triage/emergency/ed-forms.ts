/** The forms of the emergency workspace (10-emergency.html) as data: title, fields and choices in English and French. Sending is done by the page that
 * opens a form. Priority levels come from the hospital's own list. */
import type {Field,FormSpec} from "../../dw/dw";

type Tr=(en:string,fr:string)=>string;
export type FormId="prealert"|"identity"|"more"|"link"|"attach"|"handoverWrite"|"reassess"|"second"|"escalate"|"stockNew"|"resusStart"|"bedChange"|"backToTreatment"|"stockCancel"|"emergencyAccess"|"careNote"|"timedEntry"|"resusEnd"|"doseGiven"|"obsReview"|"declareAlert"|"declareMass"|"outcomeDecide"|"outcomeConfirm"|"newOrder"|"handoverSend"|"handoverAccept"|"signDeath"|"mortuarySend"|"policeCase"|"leftUnseen";
export type FormCtx={
 /** Priority levels of the hospital's own policy: code and name. Empty when no policy is active. */
 levels:[string,string][];
 /** Why `levels` is empty: still being read, not read or not allowed, or no policy set up. */
 levelsState?:"reading"|"unread"|"none";
 reassessHref?:string;
 /** E24: the registry's identity reconciliation screen (M01-S05), where a provisional emergency record is linked to the existing one. */
 linkHref?:string;
 stockNewHref?:string;
 stockOpenHref?:string;
 /** Connected commands (M29). */
 run?:Partial<Record<FormId,FormSpec["run"]>>;
 doctors?:[string,string][];
 kinds?:[string,string][];
 /** Observation beds of the hospital's emergency settings (V711): code and label. */
 beds?:[string,string][];
 /** Why `beds` is empty: still being read, not read, or none set up. */
 bedsState?:"reading"|"unread"|"read";
 /** Minutes until the next observation review proposed by the hospital's setting (emergency.observation_review_minutes, default 60). */
 reviewMinutes?:number;
 /** V1169 handover: true for an admission (the ward is chosen), and the wards that could be read; null while they are being read. */
 toWard?:boolean;wards?:[string,string][]|null;
};

/** The 21 drawn forms of 10-emergency.html (and the few its screens open besides), with the drawing's words. A form no service can save is read only with the reason. */
export function edForm(id:FormId,tr:Tr,c:FormCtx):FormSpec{
 const R={
  record:tr("No service stores the emergency file yet (identity details, orders, care notes, outcome). Only the triage queue is connected, so this cannot be saved here.","Aucun service ne conserve encore le dossier d’urgence (identité, prescriptions, notes, issue). Seule la file de triage est reliée : cela ne peut pas être enregistré ici."),
  alerts:tr("No service records ambulance pre-alerts yet, so nothing can be saved or shown here.","Aucun service n’enregistre encore les pré-alertes d’ambulance : rien ne peut être enregistré ni affiché ici."),
  handover:tr("The shift handover service could not be reached, or you do not hold the right to write one.","Le service des relèves est injoignable, ou vous n’avez pas le droit d’en rédiger une."),
  resus:tr("No service records resuscitation events yet.","Aucun service n’enregistre encore les événements de réanimation."),
  obs:tr("The observation service could not be reached, or your job may not record this.","Le service d’observation est injoignable, ou votre poste ne permet pas de l’enregistrer."),
  access:tr("Emergency access to an earlier restricted record is not connected from this screen yet.","L’accès d’urgence à un dossier antérieur restreint n’est pas encore relié depuis cet écran."),
  second:tr("No service records a second opinion on a priority yet.","Aucun service n’enregistre encore un second avis sur une priorité."),
  escalate:tr("No service records an escalation to the doctor or charge nurse yet.","Aucun service n’enregistre encore un signalement au médecin ou à l’infirmière-cheffe."),
  reassess:tr("The reassessment is saved on the triage reassessment screen, which keeps the readings and the priority decision.","La réévaluation s’enregistre sur l’écran de réévaluation du triage, qui conserve les mesures et la décision de priorité."),
  stock:tr("Stock requests are made on the shared stock-request page, where the stock office's own catalogue is read.","Les demandes de stock se font sur la page commune des demandes de stock, où le catalogue du magasin est lu."),
  order:tr("No service records emergency orders and their results yet.","Aucun service n’enregistre encore les prescriptions d’urgence et leurs résultats."),
 };
 const F=(k:string,label:string,type:Field["type"]="text",req=false,extra:Partial<Field>={}):Field=>({k,label,type,req,...extra});
 const lv=c.levels.map(([a,b])=>[a,a+" · "+b] as [string,string]);
 const sexOpts:[string,string][]=[["MALE",tr("Male","Masculin")],["FEMALE",tr("Female","Féminin")]];
 const vitals=[["systolic",tr("Systolic pressure (mmHg)","Tension systolique (mmHg)")],["diastolic",tr("Diastolic pressure (mmHg)","Tension diastolique (mmHg)")],["heartRate",tr("Heart rate (/min)","Fréquence cardiaque (/min)")],["respRate",tr("Breathing rate (/min)","Fréquence respiratoire (/min)")],["temperature",tr("Temperature (°C)","Température (°C)")],["spo2",tr("Oxygen saturation (%)","Saturation en oxygène (%)")],["pain",tr("Pain (0 to 10)","Douleur (0 à 10)")],["glucose",tr("Blood glucose (mmol/L)","Glycémie (mmol/L)")],["weight",tr("Weight (kg)","Poids (kg)")]];
 const declare=(who:"declareAlert"|"declareMass"):FormSpec=>({title:who==="declareAlert"?tr("Declare incident alert","Déclarer une alerte"):tr("Declare mass casualty","Déclarer un afflux massif"),submit:tr("Declare","Déclarer"),
  fields:[F("kind",tr("Kind of incident","Type d’incident"),"select",true,{options:c.kinds??[]}),F("incident",tr("What happened","Ce qui s’est passé"),"text",true),F("location",tr("Where","Lieu"),"text",true),F("expected",tr("Casualties expected","Victimes attendues"),"number",false,{min:0}),
   F("reason",tr("Reason (kept in the history)","Motif (conservé dans l’historique)"),"textarea",true)],run:c.run?.[who],
  off:c.run?.[who]?undefined:tr("The emergency status service could not be reached, or you do not hold the right to declare.","Le service du statut d’urgence est injoignable, ou vous n’avez pas le droit de déclarer.")});
 switch(id){
  case "prealert":return {title:tr("Ambulance pre-alert","Pré-alerte ambulance"),submit:tr("Save","Enregistrer"),off:c.run?.prealert?undefined:R.alerts,run:c.run?.prealert,fields:[F("what",tr("What is coming","Ce qui arrive"),"textarea",true),F("from",tr("From","De"),"text",true),F("eta",tr("Minutes to arrival","Arrivée dans (min)"),"number",true,{min:0,max:1440})]};
  case "identity":return {title:tr("Identity","Identité"),submit:tr("Save","Enregistrer"),off:c.run?.identity?undefined:R.record,run:c.run?.identity,fields:[F("name",tr("Name","Nom")),F("sex",tr("Sex","Sexe"),"select",false,{options:sexOpts}),F("age",tr("Age","Âge"),"number",false,{min:0,max:130})]};
  case "more":return {title:tr("More details","Autres renseignements"),submit:tr("Save","Enregistrer"),off:c.run?.more?undefined:R.record,run:c.run?.more,fields:[F("born",tr("Date of birth","Date de naissance"),"date"),F("language",tr("Language","Langue"),"select",false,{options:[["Français","Français"],["English","English"],["Other",tr("Other","Autre")]]})]};
  // E24: the link itself is made on the registry's identity reconciliation screen, which keeps the provisional record and its history.
  case "link":return {title:tr("Link to an existing record","Rattacher à un dossier"),submit:tr("Link","Rattacher"),off:tr("Records are linked on the identity reconciliation screen, which keeps the provisional record and checks the match.","Les dossiers se rattachent sur l’écran de rapprochement des identités, qui conserve le dossier provisoire et vérifie la correspondance."),
   link:c.linkHref?{href:c.linkHref,label:tr("Open identity reconciliation","Ouvrir le rapprochement des identités")}:undefined,fields:[F("rec",tr("Existing record found by search","Dossier existant"),"select",true,{options:[]}),F("how",tr("How identity was checked","Comment l’identité a été vérifiée"),"textarea",true)]};
  // E25: files are attached in the "Attached files" card itself (document store on the hospital backup server or drive, operations V1140),
  // so this drawer only points there instead of keeping a second, unconnected upload.
  case "attach":return {title:tr("Attach file","Joindre un fichier"),submit:tr("Attach","Joindre"),off:tr("Use the Attach file control in the Attached files card: the file is kept in the hospital document store and listed there.","Utilisez « Joindre un fichier » dans la carte Pièces jointes : le fichier est conservé dans le stockage de documents de l’hôpital et listé à cet endroit."),fields:[F("file",tr("File","Fichier"),"file",true)]};
  case "handoverWrite":return {title:tr("Write handover","Rédiger la relève"),submit:tr("Save","Enregistrer"),off:c.run?.handoverWrite?undefined:R.handover,run:c.run?.handoverWrite,intro:c.run?.handoverWrite?tr("The patients now in the department are listed with it. Somebody else accepts it.","Les patients présents aux urgences y sont listés. Une autre personne l’accepte."):undefined,fields:[F("text",tr("Message for the next shift","Message à la relève"),"textarea",true)]};
  case "reassess":return {title:tr("Reassessment","Réévaluation"),submit:tr("Save assessment","Enregistrer"),off:R.reassess,link:c.reassessHref?{href:c.reassessHref,label:tr("Open the reassessment screen","Ouvrir l’écran de réévaluation")}:undefined,
   intro:tr("The system records your decision. It does not choose the priority.","Le système enregistre votre décision. Il ne choisit pas la priorité."),
   fields:[F("complaint",tr("Complaint","Plainte"),"textarea",true),F("flags",tr("Danger signs seen","Signes de danger"),"textarea"),F("avpu",tr("Responsiveness","Conscience"),"select",true,{options:[["A",tr("Alert","Éveillé")],["V",tr("Responds to voice","Réagit à la voix")],["P",tr("Responds to pain","Réagit à la douleur")],["U",tr("Unresponsive","Ne réagit pas")]]}),
    ...vitals.map(([k,l])=>F(k,l,"number",false,{min:0,max:999})),F("priority",tr("Priority (decided by you)","Priorité (votre décision)"),"select",true,{options:lv}),F("reason",tr("Why the priority changed","Motif du changement"),"textarea")]};
  case "second":return {title:tr("Second opinion on priority","Second avis sur la priorité"),submit:tr("Save","Enregistrer"),off:c.run?.second?undefined:R.second,run:c.run?.second,fields:[F("priority",tr("Your priority","Votre priorité"),"select",true,{options:lv}),F("why",tr("Reason","Motif"),"textarea",true,{keep:2000})],
   // Without levels nothing can be chosen: the form says why, and who sets them.
   note:lv.length?undefined:c.levelsState==="reading"?tr("The priority levels are being read.","Les niveaux de priorité sont en cours de lecture."):c.levelsState==="unread"?tr("The priority levels could not be read. Close this form and open it again.","Les niveaux de priorité n’ont pas pu être lus. Fermez ce formulaire et ouvrez-le de nouveau.")
    :tr("The hospital has not set its priority levels yet. The hospital director or the administrator sets them in the hospital settings. Tell the doctor directly meanwhile.","L’hôpital n’a pas encore défini ses niveaux de priorité. La direction ou l’administrateur les définit dans les paramètres de l’hôpital. En attendant, prévenez directement le médecin.")};
  case "escalate":return {title:tr("Escalate","Signaler"),submit:tr("Send","Envoyer"),off:c.run?.escalate?undefined:R.escalate,run:c.run?.escalate,fields:[F("to",tr("To","À"),"select",true,{options:[["doctor",tr("Emergency doctor","Médecin urgentiste")],["charge",tr("Charge nurse","Infirmière-cheffe")]]}),F("why",tr("What worries you","Ce qui vous inquiète"),"textarea",true,{keep:1800})]};
  case "stockNew":return {title:tr("New stock request","Nouvelle demande"),submit:tr("Send","Envoyer"),off:R.stock,link:c.stockNewHref?{href:c.stockNewHref,label:tr("Open the new request page","Ouvrir la page de nouvelle demande")}:undefined,
   fields:[F("priority",tr("Priority","Priorité"),"select",true,{options:[["ROUTINE",tr("Routine","Routine")],["URGENT","Urgent"],["EMERGENCY",tr("Emergency","Urgence")]]}),F("reason",tr("Reason","Motif"),"textarea",true)],
   note:undefined};
  case "resusStart":return {title:tr("Start resuscitation","Commencer la réanimation"),submit:tr("Start","Commencer"),off:c.run?.resusStart?undefined:R.resus,run:c.run?.resusStart,fields:[F("leader",tr("Team leader","Chef d’équipe"),"select",true,{options:c.doctors??(c.run?.resusStart?[["self",tr("Me (signed in)","Moi (connecté)")]]:[])})]};
  // Drawn "Observe": the bed, the minutes until the next review (default 60) and the plan.
  case "bedChange":return {title:tr("Observation bed","Lit d’observation"),submit:tr("Save","Enregistrer"),off:c.run?.bedChange?undefined:R.obs,run:c.run?.bedChange,fields:[F("bed",tr("Bed","Lit"),"select",true,{options:c.beds??[]}),
   F("mins",tr("Next review in (minutes)","Prochaine revue (minutes)"),"number",true,{min:1,max:1440,value:String(c.reviewMinutes??60)}),F("plan",tr("Plan","Plan"),"textarea",false,{keep:2000})],
   note:c.beds?.length?undefined:c.bedsState==="reading"?tr("The list of beds is being read.","La liste des lits est en cours de lecture."):c.bedsState==="unread"?tr("The list of beds could not be read. Close this form and open it again.","La liste des lits n’a pas pu être lue. Fermez ce formulaire et ouvrez-le de nouveau."):tr("No observation bed is set up yet. An administrator adds the beds in the emergency settings.","Aucun lit d’observation n’est encore défini. Un administrateur ajoute les lits dans les réglages des urgences.")};
  case "handoverSend":return {title:tr("Send handover","Transmettre"),submit:tr("Send handover","Transmettre"),off:c.run?.handoverSend?undefined:R.record,run:c.run?.handoverSend,
   intro:c.toWard?tr("The admissions desk receives the bed request with this note.","Le bureau des admissions reçoit la demande de lit avec cette note."):undefined,
   note:c.toWard&&c.wards===null?tr("The list of wards is being read.","La liste des services est en cours de lecture."):undefined,
   // While the wards are read the list is empty; the ward is typed only when they could not be read.
   fields:[c.toWard&&(c.wards===null||c.wards?.length)?F("ward",tr("To","À"),"select",true,{options:c.wards??[]}):F("to",tr("To","À"),"text",true,{keep:160}),F("note",tr("Note","Note"),"textarea",true,{keep:2000})]};
  case "handoverAccept":return {title:tr("Record acceptance","Enregistrer l’acceptation"),submit:tr("Save","Enregistrer"),off:c.run?.handoverAccept?undefined:R.record,run:c.run?.handoverAccept,
   fields:[F("name",tr("Name of the receiving person","Nom de la personne qui reçoit"),"text",true,{keep:160})]};
  case "signDeath":return {title:tr("Sign death confirmation","Signer le constat de décès"),submit:tr("Sign","Signer"),off:c.run?.signDeath?undefined:R.record,run:c.run?.signDeath,
   intro:tr("The mortuary sees the body in its list once this is signed.","La morgue voit le corps dans sa liste après la signature."),
   fields:[F("identity",tr("Identity checked against the wristband or identity card","Identité vérifiée avec le bracelet ou la carte d’identité"),"checkbox"),F("examined",tr("I examined the body myself","J’ai examiné moi-même le corps"),"checkbox"),F("life",tr("No signs of life","Aucun signe de vie"),"checkbox"),
    F("cause",tr("Direct cause","Cause directe"),"text",true),F("due",tr("Due to","Due à")),
    F("manner",tr("Manner of death","Circonstances du décès"),"select",true,{options:[["NATURAL",tr("Natural","Naturelle")],["ACCIDENT",tr("Accident","Accident")],["VIOLENCE",tr("Violence","Violence")],["UNKNOWN",tr("Unknown","Inconnue")]]}),
    F("witness",tr("Witness name","Nom du témoin"),"text",true),F("family",tr("Family told","Famille prévenue"),"checkbox"),F("belongings",tr("Belongings listed","Effets personnels listés"),"checkbox")]};
  // V1310: the mark of a police case, with the reference of the request when the police gave one.
  case "policeCase":return {title:tr("Police case","Cas de police"),submit:tr("Save","Enregistrer"),off:c.run?.policeCase?undefined:R.record,run:c.run?.policeCase,
   intro:tr("Attach the police request or the certificate under Attached files.","Joignez la réquisition ou le certificat dans les pièces jointes."),
   fields:[F("what",tr("What is recorded","Ce qui est enregistré"),"select",true,{options:[[tr("Police request received","Réquisition de police reçue"),tr("Police request received","Réquisition de police reçue")],[tr("Injury certificate given","Certificat de coups et blessures remis"),tr("Injury certificate given","Certificat de coups et blessures remis")],[tr("Police case, no paper yet","Cas de police, sans document"),tr("Police case, no paper yet","Cas de police, sans document")]]}),
    F("ref",tr("Reference of the request (letters, digits, . / -)","Référence de la réquisition (lettres, chiffres, . / -)")),F("note",tr("Who brought the patient and what happened","Qui a amené le patient et ce qui s’est passé"),"textarea",true,{keep:1900})]};
  // Drawn "Left without being seen": one line on where the patient was looked for. It is the outcome "Left before being seen".
  case "leftUnseen":return {title:tr("Left without being seen","Parti sans être vu"),submit:tr("Record the departure","Enregistrer le départ"),off:c.run?.leftUnseen?undefined:R.record,run:c.run?.leftUnseen,
   fields:[F("how",tr("Where you looked and who you told","Où vous avez cherché et qui est prévenu"),"textarea",true,{keep:2000})]};
  case "mortuarySend":return {title:tr("Send to mortuary","Envoyer à la morgue"),submit:tr("Send to mortuary","Envoyer à la morgue"),off:c.run?.mortuarySend?undefined:R.record,run:c.run?.mortuarySend,
   fields:[F("seal",tr("Seal number","Numéro de scellé"),"text",true,{keep:60}),F("belongings",tr("Belongings","Effets"),"textarea",true,{keep:2000}),F("receiver",tr("Received by","Reçu par"),"text",true,{keep:160})]};
  case "backToTreatment":return {title:tr("Back to treatment","Retour en soins"),submit:tr("Save","Enregistrer"),off:c.run?.backToTreatment?undefined:R.obs,run:c.run?.backToTreatment,fields:[F("why",tr("Why","Motif"),"textarea",true)]};
  case "stockCancel":return {title:tr("Cancel request","Annuler"),submit:tr("Save","Enregistrer"),off:R.stock,link:c.stockOpenHref?{href:c.stockOpenHref,label:tr("Open the request","Ouvrir la demande")}:undefined,fields:[F("why",tr("Reason","Motif"),"textarea",true)]};
  case "emergencyAccess":return {title:tr("Emergency access","Accès d’urgence"),submit:tr("Open record","Ouvrir"),off:R.access,fields:[F("why",tr("Why you need the earlier record now","Pourquoi ce dossier est nécessaire maintenant"),"textarea",true)]};
  case "careNote":return {title:tr("Care note","Note de soins"),submit:tr("Save","Enregistrer"),off:c.run?.careNote?undefined:R.record,run:c.run?.careNote,fields:[F("note",tr("Note","Note"),"textarea",true,{keep:2000})]};
  case "timedEntry":return {title:tr("Timed entry","Entrée horodatée"),submit:tr("Save","Enregistrer"),off:c.run?.timedEntry?undefined:R.resus,run:c.run?.timedEntry,fields:[F("kind",tr("Kind","Type"),"select",true,{options:[["airway",tr("Airway","Voies aériennes")],["breathing",tr("Breathing","Respiration")],["circulation",tr("Circulation","Circulation")],["medicine",tr("Medicine given","Médicament donné")],["reading",tr("Reading","Mesure")],["other",tr("Other","Autre")]]}),F("note",tr("What was done","Ce qui a été fait"),"textarea",true)]};
  case "resusEnd":return {title:tr("End resuscitation","Terminer la réanimation"),submit:tr("End","Terminer"),off:c.run?.resusEnd?undefined:R.resus,run:c.run?.resusEnd,fields:[F("end",tr("Result","Résultat"),"select",true,{options:[["stabilised",tr("Stabilised","Stabilisé")],["transferred",tr("Transferred to theatre or intensive care","Transféré au bloc ou en réanimation")],["died",tr("Died","Décédé")]]})]};
  case "doseGiven":return {title:tr("Record dose given","Enregistrer l’administration"),submit:tr("Save","Enregistrer"),off:R.order,fields:[F("result",tr("Dose, route and reaction","Dose, voie et réaction"),"textarea",true)]};
  case "obsReview":return {title:tr("Observation review","Revue d’observation"),submit:tr("Save","Enregistrer"),off:c.run?.obsReview?undefined:R.obs,run:c.run?.obsReview,fields:[F("note",tr("Findings","Constat"),"textarea",true,{keep:2000}),F("mins",tr("Next review in (minutes)","Prochaine revue (minutes)"),"number",true,{min:1,max:1440,value:String(c.reviewMinutes??60)})]};
  case "declareAlert":return declare("declareAlert");
  case "declareMass":return declare("declareMass");
  case "outcomeDecide":return {title:tr("Decide outcome","Décider l’issue"),submit:tr("Save decision","Enregistrer"),off:c.run?.outcomeDecide?undefined:R.record,run:c.run?.outcomeDecide,fields:[F("kind",tr("Outcome","Issue"),"select",true,{options:[["DISCHARGED",tr("Discharge home","Retour à domicile")],["ADMITTED",tr("Admit to a ward","Admission dans un service")],["TRANSFERRED",tr("Refer or transfer out","Transfert externe")],["DECEASED",tr("Death","Décès")],["DEAD_ON_ARRIVAL",tr("Brought in dead","Arrivé décédé")],["LEFT_AGAINST_ADVICE",tr("Left against advice","Sortie contre avis médical")],["LEFT_UNSEEN",tr("Left before being seen","Parti avant d’être vu")],["ABSCONDED",tr("Left without notice","Parti sans prévenir")]]}),F("destination",tr("Destination (when the patient goes somewhere)","Destination (si le patient est orienté)"),"text",false,{keep:200}),F("summary",tr("Summary and advice","Résumé et conseils"),"textarea",true,{keep:1790})]};
  case "outcomeConfirm":return {title:tr("Confirm outcome","Confirmer l’issue"),submit:tr("Confirm","Confirmer"),off:c.run?.outcomeConfirm?undefined:tr("There is no outcome to confirm, or the service could not be reached.","Aucune issue à confirmer, ou le service est injoignable."),run:c.run?.outcomeConfirm,fields:[F("ok",tr("I have checked this","J’ai vérifié"),"checkbox")]};
  case "newOrder":return {title:tr("New order","Nouvelle prescription"),submit:tr("Send order","Prescrire"),off:R.order,fields:[F("type",tr("Kind","Type"),"select",true,{options:[["LAB",tr("Laboratory","Laboratoire")],["IMAGING",tr("Imaging","Imagerie")],["MEDICINE",tr("Medicine","Médicament")],["PROCEDURE",tr("Procedure","Acte")]]}),F("text",tr("Order","Prescription"),"textarea",true)]};
 }
}
