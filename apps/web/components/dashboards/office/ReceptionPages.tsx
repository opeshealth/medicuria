"use client";
/** The drawn reception pages behind /workforce?desk=<page>, such as queue, identify, register, appointments, tasks and handover. Each page calls the
 * service that owns the data. No patient is created before the duplicate search has answered, except in an emergency (RegisterPage). */
import {LOST_CODE} from "../../../lib/answer-lost";
import {patientNumberSearch} from "../../../lib/registry/patient-number.mjs";
import {SavedNotice as NoticeBox,useSavedNotice,type Notice} from "../../ui/SavedNotice";
import {DateInput} from "../../ui/DateInput";
import {useCallback,useEffect,useId,useMemo,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {AlertOctagon,RotateCcw,ArrowLeft,ArrowRight,ArrowRightLeft,Bell,Calendar,ChartColumn,Check,CheckCheck,CircleCheck,CircleHelp,Clock,Download,Eraser,Eye,FileText,Folder,Folders,Hourglass,TicketCheck,IdCard,ListChecks,Lock,LockOpen,MailOpen,MessagesSquare,Pencil,Play,Plus,Printer,Search,Send,ShieldCheck,TriangleAlert,Tv,UserCheck,UserPlus,UserRoundSearch,UserX,Users,UsersRound,X} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {Baby,CornerDownRight,LoaderCircle,QrCode,RefreshCw,ShieldX,WifiOff} from "lucide-react";
import {bff,newIntentKey} from "../../../lib/clinical-bff";
import {markNoticesRead} from "../../../lib/app-shell/notice-read";
import {searchWords} from "../../../lib/app-shell/search-words";
import {uuidV4} from "../../../lib/uuid";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {facilityToday,facilityZone,showTime} from "../../../lib/facility-profile";
import {ReportActions,ReportTable} from "../../reports/ReportParts";
import {dayWord,totalRow,type ReportDoc} from "../../reports/report-model";
import {facilityDay} from "../../../lib/facility-format";
import {classifyQuery,recordNumber,sexShort} from "../../../lib/registry/patient-search";
import {activeCodes,attributeBody,EMPTY_FORM,type AttributeItem,type FamilyRecord,type GovernedCode} from "../../../lib/registry/attributes";
import {DOCUMENT_TEXT,NO_DOCUMENT,STANDARD_DOCUMENT_TYPES,documentBody,documentProblem,documentRefusal,isDocument,problemText} from "../../../lib/registry/identity-document";
import {identityCardPrintPath} from "../../../lib/print-bound/source-links";
import {api as scheduling,serviceName} from "../../../lib/scheduling/client";
import {byDueDay,readPages} from "../../../lib/scheduling/pages";
import {doctorRoomsFirst,roomLabel,roomWarning,usualRoom,withRoomStaff,type RoomStaff} from "../../../lib/consultation-rooms.mjs";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {noticeRef,noticeSender,ownWords} from "../../../lib/app-shell/notice-words";
import {readNamesTogether} from "../../../lib/registry/names-together";
import {deskReadPhase} from "../../../lib/dashboards/reception-read.mjs";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {RECEPTION_QUEUE_API,REMOVE_CODES,postDeskAction,type DeskAction,type DeskBody,type DeskEntry} from "../../../lib/consultation/reception-queue-client";
import {useHospitalWords} from "../../../lib/triage/use-hospital-words";
import {hospitalLabel,type HospitalWord} from "../../../lib/triage/hospital-words";
import {sendQueueCommand,type QueueCommand} from "../../../lib/consultation/queue-commands.mjs";
import {PatientPicker,WardPicker} from "../../shared-pickers/pickers";
import {readPlaces,usePointPlace} from "../../consultation/PointDoor";
import type {Point} from "../../../lib/consultation/admin";
import type {Loaded} from "../../../lib/dashboards/office.mjs";
import {dayWindow} from "../../../lib/dashboards/office.mjs";
import {markSaved,Card,Chart,Donut,Empty,Field,FormCard,HBars,Head,Kv,List,NoPointNote,Note,Pill,Problem,Row,Tabs,Who,WRONG_WORD,call,countBy,getJson,postJson,reason,useRead,useReceptionSettings,withFrenchWording,earlierDay,receptionStage,shownCount,ticketNo,useDisplayLocale,UnsavedScope,type ActivePoint,type Arrival,type Col,type DayState,type ReadState} from "./reception-kit";
import {sendVisit as sendVisitJob,type VisitJob} from "./visit-job";
import {payAwaited,phoneProblem,serviceSexMismatch} from "../../../lib/consultation/desk-checks.mjs";
import {PhoneInput} from "../../ui/PhoneInput";
import {call as privacyCall} from "../../../lib/privacy/client";
import {ageFrom,careConsentText,consentFailure,consentRequest,guardianProblem,type CareConsent} from "../../../lib/privacy/care-consent.mjs";
import {CareConsentNotice} from "../../privacy/CareConsentNotice";
import {RecordedCover} from "../../encounters/PatientDemographicsCard";
import {nursingCall} from "../../../lib/nursing/client";
import {facilityInputToIso} from "../kit";
import {INCIDENT_CATEGORIES,INCIDENT_DESCRIPTION_MAX,incidentBody,incidentNo,incidentsCall,listIncidents,type IncidentRow} from "../../../lib/nursing/incidents";
import {refusal as nursingRefusal} from "../../../lib/nursing/task-direction";
import {answerLostText,isKnownServerCode,serverMessage,stateLabel,refusedMessage,refusedWith} from "../../../lib/clinical/server-message";
import {nameWords,nearName} from "../../../lib/registry/near-name";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {RegisterComplaint} from "./RegisterComplaint";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {useDrawnReception} from "../../app-shell/ShellControls";
import {GateAttendance} from "../../hr/GateAttendance";
import {givePass,passSheet,type Pass,type Writing} from "../../gate/visitor-pass";
import {call as hrCall} from "../../../lib/hr/client";
import {useCapabilities} from "../../ui/ActionButton";
import {BookForm,CancelForm,ChangeHistory,CorrectForm,Duplicates,MoveForm,OfferForm,SlotForm,VerifyForm,WaitForm,useDetail,useResources,useSlotBlock,useToast,conflictText,historyReason,workflowText,type SRow as WRow} from "./ReceptionWorkflows";
import {historyLabel} from "../../scheduling/appointment-detail.mjs";
import {ticketSections} from "../../check-in/ticket-paper";
import {SheetButton,SheetDialog,downloadCsv,type Sheet} from "./ReceptionOutputs";
import {PrintRowsButton} from "../../drawn-support/PrintRowsButton";
import {StockPage} from "./ReceptionStock";
import {tooLong} from "../../../lib/clinical/kept-text.mjs";
import type {RECEPTION_PAGES} from "./reception-views";
import {departmentName,jobTitle} from "../../../lib/service-names";
import {typeDateInput} from "../../../lib/date-input";

/**
 * The reception drawing's own pages (4-reception.html, 13 December 2026), opened from the drawn menu as /workforce?desk=<page>.
 * Layout, sections, columns, buttons and words are the drawing's. Every row and figure comes from a real same-origin read (arrivals and the
 * consultation queue M03, appointments M02, registry M01, notifications M37, HR M24, analytics M28, stores M22) and every command is the
 * server's own; the server decides who may run it. Where the drawing shows something no service offers yet, the drawn element stays in its
 * place, switched off or empty, and says "Not available yet": nothing is invented.
 */
type Lang="en"|"fr";
export type ReceptionPageId=(typeof RECEPTION_PAGES)[number]|"arrivals";
type PointsState={kind:"loading"|"denied"|"failed"}|{kind:"ready";points:Point[];canManage?:boolean};
type Appt={id?:unknown;patientId?:unknown;startsAt?:unknown;status?:unknown;resourceCode?:unknown};
export type DeskCtx={lang:Lang;day:DayState;read:()=>Promise<void>;points:PointsState;loaded?:Loaded;why:string;dayLine:string;dayWords:string;now:Date;timeZone?:string|null;departmentName?:string|null;
 /** AGENTS §6: true when the viewer may use a module (shell status, server-built). A read the viewer may not make is never sent and its tile is hidden. */
 can?:(module:string)=>boolean;
 /** The print preview of a check-in point's wall poster or door card (drawn by the desk, which has the points' QR codes). */
 poster?:(point:Point,sheet:"poster"|"card",onClose:()=>void)=>ReactNode;
 href:(screen:string)=>string|undefined;appts:{phase:string;rows:Appt[];left:number|null};params:{get(k:string):string|null};go:(href:string)=>void;
 charts:{byHour:ReactNode;byHow:ReactNode;byPoint:ReactNode;byWeek:ReactNode}};

const P={
 en:{retry:"Retry",total:"total",nothing:"Nothing yet",notYet:"Not connected: no service for this yet",loading:"Loading…",denied:"Not available to your role",failed:"Could not be read",
  cancel:"Cancel",save:"Save",choose:"Choose",open:"Open",print:"Print",
  number:"Number",person:"Person",cameBy:"Came by",arrived:"Arrived",state:"State",action:"Action",service:"Service",payment:"Payment",patient:"Patient",born:"Born",phone:"Phone",
  SELF:"QR code",GATE:"Desk",TRIAGE:"Triage",APPOINTMENT:"Appointment",toConfirm:"To confirm",atCashier:"At cashier",waiting:"Waiting",called:"Called",seen:"Seen",removed:"Removed",
  arrivals:"Arrivals",arrivalsSub:"to handle · from QR codes, the desk and appointments",walkIn:"Add walk-in",printRegister:"Print arrivals register",confirm:"Confirm identity",
  cashierConfirmed:"Cashier confirmed",cashierPending:"Waiting for the cashier",payLaterNeed:"Pay later needs an emergency visit and a reason",choosePay:"Choose how this visit is paid",chooseService:"Choose the service",sentCashier:"Sent to cashier",joinedQueue:"{n} joined the triage queue",
  calling:"Calling {n}",callingTo:"Calling {n} to Door {d}",calledAgain:"{n} called again. Shown on the waiting room screen.",
  stRetry:"Retry",stLoading:"Fetching today's arrivals.",stUnread:"This page could not be read",stOffline:"No connection",stOfflineSub:"Nothing was saved. Use the paper queue list and enter it when the connection returns.",stReadFailed:"This page could not be read. Press Retry; if it stays, tell your head of department.",stOut:"You are signed out",stOutSub:"Sign in again with your staff ID and PIN.",stDenied:"Not allowed",stDeniedSub:"Your job does not include this screen. Ask your head of department.",stUnlinked:"Your account has no staff record yet",stUnlinkedSub:"The team list follows your staff record. Ask human resources to link your account to it.",consentRevoked:"Revoked",consentPending:"Not yet active",call:"Call",callAgain:"Call again",noAnswer:"No answer",goneIn:"Gone in",remove:"Remove",ticket:"Ticket",printTicket:"Print queue ticket",openRecord:"Open record",noArrivals:"Nobody has arrived yet today",
  record:"Record",notLinked:"Not linked yet",reason:"Reason",where:"Where",notChosen:"Not chosen",none:"None",
  walkTitle:"Walk-in",fullName:"Full name",phoneOpt:"Phone (optional)",visitReason:"Reason for visit",reasonAtTriage:"The triage nurse asks for the reason. To write it here, the hospital adds a written question to the consultation point.",add:"Add",walkNeed:"Enter the name, service and reason",walkNeedShort:"Enter the name and the service",
  removeTitle:"Remove {n} from the queue",reasons:["Patient left","Registered twice","Sent to emergency","Other"],movedPoint:"Sent to another check-in point",
  arriveAt:"Give a queue number",arrivePoint:"This service has no check-in point yet. Choose where the patient waits.",arriveNumber:"{p} marked as arrived. Number {n}",arriveKept:"The appointment is marked Arrived, but no queue number was given. Open it and press Give a queue number.",arriveNotToday:"Only an appointment of today that is marked Arrived gets a queue number.",chooseReason:"Choose a reason",
  noQueue:"The queue cannot be changed from your role.",holdExpired:"Request expired while waiting",sendAgain:"Send again",sentAgain:"{n} was sent to the queue again",hadTicket:"This person already has ticket {n}, still open. No new number was given.",queueNotFound:"This ticket is not in a queue you can change.",triageFirst:"The triage nurse sees this patient first. Then you can call.",
  stale:"Someone changed this ticket. The list has been read again.",already:"This patient already holds a ticket at this point today.",inactive:"This point is closed.",
  scope:"This patient is not available to you.",forbidden:"Your role cannot do this.",unknown:"Not recorded. Try again: nothing is recorded twice.",lost:answerLostText("en"),answerRequired:"This point asks a question that must be answered first.",
  identify:"Confirm identity",arrivedBy:"arrived",by:"by",back:"Arrivals",step1:"1. Is this person already registered?",
  askId:"Ask for name, date of birth and an identity document. Never pick a record on the name alone.",same:"Same person",linked:"Linked",changeLink:"Change",searchCut:"Only the first 20 records are shown. Add the date of birth to find the others.",
  noMatch:"No matching record",searching:"Looking for records with this name…",searchFailed:"The patient list could not be read.",searchLimited:"Too many patient searches in one minute. Nothing was saved; what you typed is still here. Wait a moment, then press Save patient again.",searchWaiting:"Many patient searches were made in this minute. Medicuria tries again by itself in a few seconds. Leave this page open; nothing you typed is lost.",changedWhileChecking:"The details changed during the check. Nothing was saved. Press Save patient again.",notChecked:" The check for an existing record could not be made. Look for a second record when there is time.",other:"Search by other details",
  newPatient:"Register as a new patient",step2:"2. Visit and payment",visitType:"Visit type",visitTypes:["New problem","Follow-up","Emergency"],seenBefore:"Already seen at this consultation on {d} ({p}). A return within {n} days is a follow-up.",useFollowUp:"Set visit type to Follow-up",payUnknown:"payment not recorded",
  payments:["Send to cashier","Insurance card checked","Emergency: pay later"],payLater:"Reason for payment later (emergency only)",
  patientLeft:"Patient left",sendQueue:"Send to triage queue",gone:"This ticket is not waiting for an identity check any more.",joined:"Joined the triage queue.",
  register:"Register patient",registerSub:"One record for one person. Fields marked * are needed.",who:"Who is the patient?",family:"Family name *",given:"Given names *",aka:"Also known as",
  dobIs:"Date of birth is *",known:"Known",ageOnly:"Age only",unknownB:"Unknown",dob:"Date of birth (day/month/year)",age:"Age in years, if the date is not known",sex:"Sex *",female:"Female",male:"Male",language:"Language *",consentShort:"Consent",languageShort:"Language",
  contact:"Contact and next of kin",town:"Town and quarter",kin:"Next of kin",kinPhone:"Next of kin phone",idAndConsent:"Identity document and consent",idDoc:"ID document",noneShown:"None shown",
  docNumber:"Document number",issuedBy:"Issued by",consent:"Consent to keep this record",consents:["Given","Given by a relative","Not possible now (emergency)","Refused"],ohnNote:"The Health ID comes from OHN. Medicuria links it later and never invents one.",
  clear:"Clear",savePatient:"Save patient",needSex:"Choose the sex",needLg:"Choose the language",needBk:"Say how the date of birth is known",english:"English",estAge:"{n} years (estimated)",cardTitle:"Patient identity card",notSame:"I have asked the patient: this is a different person",
  dupFound:"A record with this name or phone exists: {n}, {m}, born {d}. Check before saving.",needNames:"Enter at least one name",dupMany:"Records that look like this patient. Ask, then use the right record or confirm that this is a different person.",useRecord:"Use this record",relation:"Relationship to the patient",oldFile:"Old paper file number",unknownPatient:"Emergency or unknown patient",
  badDob:"Write the date of birth as day/month/year",badAge:"Enter an age from 0 to 130",saved:"Patient saved: {m}",partial:"Saved, but not all details were kept: ",
  refused:"Not saved: ",noContactType:"no contact type is approved for this",
  appointments:"Appointments",apptsSub:"Book, move, cancel, remind and check in",newAppt:"New appointment",addWait:"Add to waiting list",publishSlot:"Publish a slot",printApptList:"Print today's list",
  aloneN:(n:string)=>n==="1"?"1 booked appointment has no doctor any more. Move it or call the patient.":n+" booked appointments have no doctor any more. Move them or call the patients.",
  aloneShow:"Show only these",aloneAll:"Show all appointments",aloneFailed:"The appointments left without a doctor could not be read.",
  calendar:"Calendar",waitList:"Waiting list",slots:"Clinic slots",when:"When",today:"Today",requested:"Requested",confirmed:"Confirmed",arrivedS:"Arrived",completed:"Completed",cancelled:"Cancelled",missed:"Missed",
  apConfirm:"Confirm",reminderAsked:"Reminder requested",markDone:"Mark completed",move:"Move",cancelAppt:"Cancel appointment",noShow:"Did not come",remind:"Record a reminder",printSlip:"Print appointment slip",reminders:"Reminders",history:"History",
  reminderSaid:"Reminder recorded",apptList:"Appointment list of the day",
  apptsToday:"Appointments today",byState:"By state",bookings:"Bookings by service",allDates:"All dates",shownOnly:"Of the appointments shown",noAppts:"No appointment",
  priority:"Priority",wanted:"Wanted",offered:"Offered",booked:"Booked",expired:"Expired",offerTime:"Offer a time",accepts:"Patient accepts",offerExpired:"Offer expired",removeWait:"Remove from list",noWait:"Nobody is on the waiting list",
  date:"Date",time:"Time",doctor:"Doctor",noDoctor:"No doctor",openS:"Open",blocked:"Blocked",block:"Block",unblock:"Unblock",noSlots:"No clinic slot",answerBefore:"Answer before",
  queue:"Today's queue",queueSub:"Numbers in order. Calling shows the number and door on the waiting room screen.",screen:"Waiting room screen",printQueue:"Print queue list",
  byService:"Queue by service",byServiceSub:"Waiting or called now",byStateTitle:"Where today's arrivals are",byStateSub:"By step",empty:"Nobody in the queue",
  patients:"Patients",patientsSub:"Search by name, phone, date of birth or record number. Contact and identity details only.",searchFirst:"Search by name to see records.",followFailed:"The follow-ups asked by doctors could not be read.",followCut:"Not every follow-up asked by a doctor is shown.",slotsOff:"In this hospital, reception does not publish, block or reopen slots. Ask the appointment planner or the head of reception. An administrator can change this in the settings.",showMore:"Show more",
  phoneNotYet:"Search by phone or record number is not available yet.",phoneReady:"Search also works by phone number or record number.",notRecorded:"Not recorded",healthId:"Health ID",verified:"Verified",provisional:"Provisional",merged:"Merged",linkedOhn:"Linked",proposed:"Proposed",notLinkedOhn:"Not linked",noPatient:"No patient found",
  byRecordState:"Records by state",byRecordSex:"Records by sex",everyRecord:"Every record",town2:"Town",kinShort:"Next of kin",healthIdOhn:"Health ID (OHN)",idDocument:"ID document",
  checkIn:"Check in today",bookFor:"Book appointment",correct:"Correct details",verify:"Verify identity",printCard:"Print patient card",printReg:"Print registration form",
  dups:"Possible duplicates",changes:"Change history",onRecord:"Open the record to see them.",
  documents:"Patient documents",documentsSub:"Cards, slips and forms for one patient. Choose the patient, then preview.",card:"Patient card",regForm:"Registration form",slip:"Appointment slip",
  docsTitle:"Documents to preview and print",docsSub:"“To be built” means the platform does not print it yet.",code:"Code",document:"Document",paper:"Paper",platform:"Platform",inPlatform:"In platform",toBuild:"To be built",preview:"Preview",
  printedToday:"Documents printed today",fromDesk:"From this desk",
  messages:"Messages",unread:"unread",newMessage:"New message",from:"From",subject:"Subject",read:"Read",unreadOne:"Unread",sent:"Sent",done:"Done",noMessages:"No message",reply:"Reply",
  to:"To",message:"Message",send:"Send",sendReport:"Send report",msgSent:"Saved",msgHeld:"Waiting",
  heldAny:"A message you sent has not been delivered: nobody is named to receive it. It is kept and waits. Ask the administrator to name who receives these messages.",
  heldNoReceiver:"Not delivered yet: nobody is named to receive this message. It is kept and waits. Ask the administrator to name who receives it.",
  heldNobodyOnDuty:"Not delivered yet: nobody who receives this message is on shift. It is sent again automatically.",msgRefused:"Message not sent: ",fillIn:"Fill in: ",yesterday:"Yesterday",replyNoSender:"This is an automatic message. Nobody reads an answer to it.",noAccount:"This person has no account to receive a message.",staffFailed:"The staff list could not be read.",
  workday:"My workday",onDuty:"on duty",noShift:"no shift planned today",work:"Work",shift:"Planned shift",attendance:"Attendance",todo:"To do",markDay:"Mark done",dayProgress:"Day progress",stepsDone:"Steps done",nothingPlanned:"Nothing planned today",
  gateNote:"Arrival and departure are recorded at the gate: scan the gate QR code.",gateScan:"Scan the gate QR code",recordsOffice:"Records office",consentNeeded:"Record consent",
  tasks:"Tasks",tasksSub:"Your tasks for today",addTask:"Add task",addTaskTitle:"Add a task",task:"Task",due:"Due",doing:"Doing",start:"Start",reopen:"Reopen",reopenWhy:"Why reopen it? (at least 5 characters)",taskUpdated:"Task updated.",taskSaving:"Saving…",normal:"Normal",
  whatTodo:"What to do",department:"Department",dueTodayOpt:"Today",dueTomorrow:"Tomorrow",dueWeek:"This week",high:"High",taskAdded:"Saved",taskNoPolicy:"Tasks cannot be added yet: the hospital has no active task category. An administrator sets this up.",taskPolicyDown:"The task categories could not be read. Try again later.",taskKind:"Kind of task",deptTasks:"Department tasks",noDeptTasks:"No task for this department yet.",
  tConfirm:"Confirm the identity of people who scanned the QR code",tRequested:"Confirm requested appointments for today",tProvisional:"Resolve provisional identities",tConsents:"Consents to collect",consentLater:"Consent to collect later.",consentFollowPending:"Consent pending",consentFollowOverdue:"Consent overdue",consentFollowNotSaved:"The reminder to collect consent was not kept: ",consentsSub:"Patients registered without consent. Collect it, or close the reminder with a reason.",closeFollow:"Close",closeWhyFollow:"Reason for closing",closeReasons:{PATIENT_DECLINED:"Patient declined",PATIENT_DISCHARGED:"Patient discharged",DUPLICATE:"Duplicate record"},followClosed:"Reminder closed.",dueBy:"Due by",overdueN:"overdue",
  handover:"Handover",handoverSub:"Read what the last shift left, and write for the next one.",addNote:"Add note",addNoteTitle:"Note for the next shift",printHandover:"Print handover sheet",handoverNotYet:"Handover notes: not available yet.",
  noteWritten:"Saved",byCol:"By",handoverSheet:"Shift handover sheet",noteSheet:"Note",waitingDesk:"Waiting at the desk",inQueue:"In the queue",noHandover:"No handover note",svcNotYet:"This service is not available yet.",hoFailed:"Handover notes could not be read.",
  note:"Note",toRead:"To read",toHand:"To hand over",haveRead:"I have read it",
  incidents:"Incidents",incidentsSub:"Report anything that went wrong or nearly did.",report:"Report incident",reportTitle:"Report an incident",incidentsNotYet:"Front-desk incident reports are not available yet.",kind:"Kind",severity:"Severity",
  whatHappened:"What happened",incSentMsg:"Saved",reportedBy:"Reported by",reporterHidden:"Name hidden",kindSheet:"Kind",reporterSheet:"Reported by",incidentSheet:"Incident report",incFailed:"Incidents could not be read.",printReport:"Print report",incNone:"No incident reported from this desk yet.",
  kindWrongRecord:"Wrong record opened",kindFall:"Patient fell",kindAggression:"Aggression",kindEquipment:"Equipment fault",kindPrivacy:"Privacy breach",kindOther:"Other",sevLow:"Low",sevMedium:"Medium",sevHigh:"High",
  underReview:"Under review",closed:"Closed",byKind:"Incidents by kind",reportedHere:"Reported from this desk",itIncidents:"IT incidents",privacyIncidents:"Privacy incidents",
  team:"Team & roster",teamSub:"Who works with you today",name:"Name",place:"Place",hours:"Hours",offDuty:"Off duty",onDutyS:"On duty",vacant:"Vacant",you:"You",sendMessage:"Send message",noTeam:"Nobody is on the roster for this day",stClockedIn:"Clocked in",stDue:"Due now",stUpcoming:"Later",stFinished:"Finished",stOnLeave:"On leave",byJob:"By job",byDepartment:"By department",teamToday:"Team today",openRoster:"Open the roster",
  reports:"Reports",reportsSub:"Today at the front desk, ",printDaily:"Print daily report",export:"Export",kArrivals:"Arrivals",goneInS:"gone in",kMissed:"Missed appointments",of:"of",
  kVerify:"To verify",records:"records",tQueue:"Queue",tReg:"Registration",week:"Arrivals, last 7 days",linkOhn:"Health ID link",fromOhn:"From OHN",
  help:"Help",helpSub:"How to do the common tasks",steps:"Steps"},
 fr:{retry:"Réessayer",total:"total",nothing:"Rien pour l’instant",notYet:"Non relié : pas encore de service pour cela",loading:"Chargement…",denied:"Non accessible à votre rôle",failed:"Lecture impossible",
  cancel:"Annuler",save:"Enregistrer",choose:"Choisir",open:"Ouvrir",print:"Imprimer",
  number:"Numéro",person:"Personne",cameBy:"Venu par",arrived:"Arrivée",state:"État",action:"Action",service:"Service",payment:"Paiement",patient:"Patient",born:"Né(e) le",phone:"Téléphone",
  SELF:"QR code",GATE:"Guichet",TRIAGE:"Triage",APPOINTMENT:"Rendez-vous",toConfirm:"À confirmer",atCashier:"À la caisse",waiting:"En attente",called:"Appelé",seen:"Vu",removed:"Retiré",
  arrivals:"Arrivées",arrivalsSub:"à traiter · QR codes, guichet et rendez-vous",walkIn:"Ajouter sans rendez-vous",printRegister:"Imprimer le registre des arrivées",confirm:"Confirmer l’identité",
  cashierConfirmed:"Caissier : confirmé",cashierPending:"En attente de la caisse",payLaterNeed:"Le paiement différé exige une visite d’urgence et un motif",choosePay:"Choisissez comment cette visite est payée",chooseService:"Choisissez le service",sentCashier:"Envoyé à la caisse",joinedQueue:"{n} est dans la file du triage",
  calling:"Appel de {n}",callingTo:"Appel de {n} à la porte {d}",calledAgain:"Nouvel appel : {n}. Affiché sur l’écran de la salle d’attente.",
  stRetry:"Réessayer",stLoading:"Lecture des arrivées du jour.",stUnread:"Cette page n’a pas pu être lue",stOffline:"Pas de connexion",stOfflineSub:"Rien n’a été enregistré. Utilisez la liste d’attente papier et saisissez-la au retour de la connexion.",stReadFailed:"Cette page n’a pas pu être lue. Appuyez sur Réessayer ; si cela continue, prévenez votre chef de service.",stOut:"Vous êtes déconnecté(e)",stOutSub:"Reconnectez-vous avec votre identifiant et votre PIN.",stDenied:"Non autorisé",stDeniedSub:"Votre poste ne comprend pas cet écran. Adressez-vous à votre chef de service.",stUnlinked:"Votre compte n’a pas encore de dossier du personnel",stUnlinkedSub:"La liste de l’équipe suit votre dossier du personnel. Demandez aux ressources humaines d’y relier votre compte.",consentRevoked:"Révoqué",consentPending:"Pas encore actif",call:"Appeler",callAgain:"Rappeler",noAnswer:"Pas de réponse",goneIn:"Entré",remove:"Retirer",ticket:"Ticket",printTicket:"Imprimer le ticket",openRecord:"Ouvrir le dossier",noArrivals:"Personne n’est encore arrivé aujourd’hui",
  record:"Dossier",notLinked:"Pas encore lié",reason:"Motif",where:"Où",notChosen:"Non choisi",none:"Aucun",
  walkTitle:"Sans rendez-vous",fullName:"Nom complet",phoneOpt:"Téléphone (facultatif)",visitReason:"Motif de la visite",reasonAtTriage:"L’infirmier du triage demande le motif. Pour l’écrire ici, l’hôpital ajoute une question écrite au point de consultation.",add:"Ajouter",walkNeed:"Saisissez le nom, le service et le motif",walkNeedShort:"Saisissez le nom et le service",
  removeTitle:"Retirer {n} de la file",reasons:["Patient parti","Enregistré deux fois","Envoyé aux urgences","Autre"],movedPoint:"Envoyé à un autre point d’accueil",
  arriveAt:"Donner un numéro",arrivePoint:"Ce service n’a pas encore de point d’accueil. Choisissez où le patient attend.",arriveNumber:"{p} noté comme arrivé. Numéro {n}",arriveKept:"Le rendez-vous est noté Arrivé, mais aucun numéro n’a été donné. Ouvrez-le et appuyez sur Donner un numéro.",arriveNotToday:"Seul un rendez-vous du jour noté Arrivé reçoit un numéro.",chooseReason:"Choisissez un motif",
  noQueue:"Votre rôle ne permet pas de modifier la file.",holdExpired:"Demande expirée pendant l’attente",sendAgain:"Renvoyer",sentAgain:"{n} a été renvoyé dans la file",hadTicket:"Cette personne a déjà le ticket {n}, encore ouvert. Aucun nouveau numéro n’a été donné.",queueNotFound:"Ce ticket n’est pas dans une file que vous pouvez modifier.",triageFirst:"L’infirmier du triage voit d’abord ce patient. Vous pourrez ensuite l’appeler.",
  stale:"Quelqu’un a modifié ce ticket. La liste a été relue.",already:"Ce patient a déjà un ticket à ce point aujourd’hui.",inactive:"Ce point est fermé.",
  scope:"Ce patient ne vous est pas accessible.",forbidden:"Votre rôle ne permet pas cette action.",unknown:"Non enregistré. Réessayez : rien n’est enregistré deux fois.",lost:answerLostText("fr"),answerRequired:"Ce point pose une question à laquelle il faut d’abord répondre.",
  identify:"Confirmer l’identité",arrivedBy:"arrivé(e) à",by:"par",back:"Arrivées",step1:"1. Cette personne est-elle déjà enregistrée ?",
  askId:"Demandez le nom, la date de naissance et une pièce d’identité. Ne choisissez jamais un dossier sur le nom seul.",same:"Même personne",linked:"Lié",changeLink:"Changer",searchCut:"Seuls les 20 premiers dossiers sont affichés. Ajoutez la date de naissance pour trouver les autres.",
  noMatch:"Aucun dossier correspondant",searching:"Recherche des dossiers à ce nom…",searchFailed:"La liste des patients n’a pas pu être lue.",searchLimited:"Trop de recherches de patients en une minute. Rien n’a été enregistré ; votre saisie est toujours là. Patientez un instant, puis appuyez de nouveau sur Enregistrer le patient.",searchWaiting:"Beaucoup de recherches de patients ont été faites en une minute. Medicuria réessaie automatiquement dans quelques secondes. Laissez cette page ouverte ; votre saisie n’est pas perdue.",changedWhileChecking:"Les informations ont changé pendant la vérification. Rien n’a été enregistré. Appuyez de nouveau sur Enregistrer le patient.",notChecked:" La recherche d’un dossier existant n’a pas pu être faite. Cherchez un éventuel deuxième dossier dès que possible.",other:"Chercher par d’autres informations",
  newPatient:"Enregistrer comme nouveau patient",step2:"2. Visite et paiement",visitType:"Type de visite",visitTypes:["Nouveau problème","Suivi","Urgence"],seenBefore:"Déjà vu à cette consultation le {d} ({p}). Un retour dans les {n} jours est un suivi.",useFollowUp:"Choisir le type Suivi",payUnknown:"paiement non enregistré",
  payments:["Envoyer à la caisse","Carte d’assurance vérifiée","Urgence : payer plus tard"],payLater:"Motif du paiement différé (urgence seulement)",
  patientLeft:"Patient parti",sendQueue:"Envoyer dans la file du triage",gone:"Ce ticket n’attend plus de contrôle d’identité.",joined:"Dans la file du triage.",
  register:"Enregistrer un patient",registerSub:"Un dossier par personne. Les champs * sont requis.",who:"Qui est le patient ?",family:"Nom de famille *",given:"Prénoms *",aka:"Aussi connu sous",
  dobIs:"La date de naissance est *",known:"Connue",ageOnly:"Âge seul",unknownB:"Inconnue",dob:"Date de naissance (jour/mois/année)",age:"Âge en années, si la date est inconnue",sex:"Sexe *",female:"Féminin",male:"Masculin",language:"Langue *",consentShort:"Consentement",languageShort:"Langue",
  contact:"Contact et proche",town:"Ville et quartier",kin:"Proche à prévenir",kinPhone:"Téléphone du proche",idAndConsent:"Pièce d’identité et consentement",idDoc:"Pièce d’identité",noneShown:"Aucun affiché",
  docNumber:"Numéro du document",issuedBy:"Délivré par",consent:"Consentement à la tenue de ce dossier",consents:["Donné","Donné par un proche","Impossible maintenant (urgence)","Refusé"],ohnNote:"L’identifiant santé vient de l’OHN. Medicuria le lie et n’en invente jamais.",
  clear:"Effacer",savePatient:"Enregistrer le patient",needSex:"Choisissez le sexe",needLg:"Choisissez la langue",needBk:"Indiquez comment la date de naissance est connue",english:"Anglais",estAge:"{n} ans (estimé)",cardTitle:"Carte d’identité patient",notSame:"J’ai demandé au patient : c’est une autre personne",
  dupFound:"Un dossier avec ce nom ou ce téléphone existe : {n}, {m}, né(e) le {d}. Vérifiez avant d’enregistrer.",needNames:"Saisissez au moins un nom",dupMany:"Dossiers qui ressemblent à ce patient. Demandez, puis utilisez le bon dossier ou confirmez qu’il s’agit d’une autre personne.",useRecord:"Utiliser ce dossier",relation:"Lien avec le patient",oldFile:"Ancien numéro de dossier papier",unknownPatient:"Urgence ou patient inconnu",
  badDob:"Écrivez la date de naissance sous la forme jour/mois/année",badAge:"Saisissez un âge de 0 à 130",saved:"Patient enregistré : {m}",partial:"Enregistré, mais tous les détails n’ont pas été gardés : ",
  refused:"Non enregistré : ",noContactType:"aucun type de contact n’est approuvé pour cela",
  appointments:"Rendez-vous",apptsSub:"Réserver, déplacer, annuler, rappeler et enregistrer",newAppt:"Nouveau rendez-vous",addWait:"Ajouter à la liste d’attente",publishSlot:"Publier un créneau",printApptList:"Imprimer la liste du jour",
  aloneN:(n:string)=>n==="1"?"1 rendez-vous n’a plus de médecin. Déplacez-le ou appelez le patient.":n+" rendez-vous n’ont plus de médecin. Déplacez-les ou appelez les patients.",
  aloneShow:"Voir seulement ceux-ci",aloneAll:"Voir tous les rendez-vous",aloneFailed:"Les rendez-vous restés sans médecin n’ont pas pu être lus.",
  calendar:"Calendrier",waitList:"Liste d’attente",slots:"Créneaux de consultation",when:"Quand",today:"Aujourd’hui",requested:"Demandé",confirmed:"Confirmé",arrivedS:"Arrivé",completed:"Terminé",cancelled:"Annulé",missed:"Manqué",
  apConfirm:"Confirmer",reminderAsked:"Rappel demandé",markDone:"Marquer terminé",move:"Déplacer",cancelAppt:"Annuler le rendez-vous",noShow:"N’est pas venu",remind:"Noter un rappel",printSlip:"Imprimer la convocation",reminders:"Rappels",history:"Historique",
  reminderSaid:"Rappel noté",apptList:"Liste des rendez-vous du jour",
  apptsToday:"Rendez-vous du jour",byState:"Par état",bookings:"Réservations par service",allDates:"Toutes les dates",shownOnly:"Parmi les rendez-vous affichés",noAppts:"Aucun rendez-vous",
  priority:"Priorité",wanted:"Demandé",offered:"Proposé",booked:"Réservé",expired:"Périmé",offerTime:"Proposer un horaire",accepts:"Le patient accepte",offerExpired:"Offre expirée",removeWait:"Retirer de la liste",noWait:"Personne n’est sur la liste d’attente",
  date:"Date",time:"Heure",doctor:"Médecin",noDoctor:"Aucun médecin",openS:"Ouvert",blocked:"Bloqué",block:"Bloquer",unblock:"Débloquer",noSlots:"Aucun créneau",answerBefore:"Réponse avant",
  queue:"File du jour",queueSub:"Numéros dans l’ordre. L’appel affiche le numéro et la porte.",screen:"Écran de la salle d’attente",printQueue:"Imprimer la file",
  byService:"File par service",byServiceSub:"En attente ou appelé",byStateTitle:"Où en sont les arrivées du jour",byStateSub:"Par étape",empty:"Personne dans la file",
  patients:"Patients",patientsSub:"Chercher par nom, téléphone, naissance ou dossier. Identité et contact seulement.",searchFirst:"Recherchez par nom pour voir les dossiers.",followFailed:"Les suivis demandés par les médecins n’ont pas pu être lus.",followCut:"Tous les suivis demandés par les médecins ne sont pas affichés.",slotsOff:"Dans cet hôpital, l’accueil ne publie, ne bloque et ne rouvre pas de créneaux. Adressez-vous au planificateur des rendez-vous ou au responsable de l’accueil. Un administrateur peut changer ce choix dans les paramètres.",showMore:"Afficher plus",
  phoneNotYet:"La recherche par téléphone ou numéro de dossier n’est pas encore disponible.",phoneReady:"La recherche fonctionne aussi par téléphone ou numéro de dossier.",notRecorded:"Non renseigné",healthId:"Identifiant santé",verified:"Vérifié",provisional:"Provisoire",merged:"Fusionné",linkedOhn:"Lié",proposed:"Proposé",notLinkedOhn:"Non lié",noPatient:"Aucun patient trouvé",
  byRecordState:"Dossiers par état",byRecordSex:"Dossiers par sexe",everyRecord:"Tous les dossiers",town2:"Ville",kinShort:"Proche à prévenir",healthIdOhn:"Identifiant santé (OHN)",idDocument:"Pièce d’identité",
  checkIn:"Accueillir aujourd’hui",bookFor:"Prendre rendez-vous",correct:"Corriger les informations",verify:"Vérifier l’identité",printCard:"Imprimer la carte du patient",printReg:"Imprimer la fiche d’enregistrement",
  dups:"Doublons possibles",changes:"Historique des modifications",onRecord:"Ouvrez le dossier pour les voir.",
  documents:"Documents du patient",documentsSub:"Cartes, bons et formulaires d’un patient.",card:"Carte patient",regForm:"Fiche d’enregistrement",slip:"Bon de rendez-vous",
  docsTitle:"Documents à consulter et imprimer",docsSub:"« À construire » : la plateforme ne l’imprime pas encore.",code:"Code",document:"Document",paper:"Papier",platform:"Plateforme",inPlatform:"Dans la plateforme",toBuild:"À construire",preview:"Aperçu",
  printedToday:"Documents imprimés aujourd’hui",fromDesk:"Depuis ce guichet",
  messages:"Messages",unread:"non lus",newMessage:"Nouveau message",from:"De",subject:"Objet",read:"Lu",unreadOne:"Non lu",sent:"Envoyé",done:"Fait",noMessages:"Aucun message",reply:"Répondre",
  to:"À",message:"Message",send:"Envoyer",sendReport:"Envoyer le rapport",msgSent:"Enregistré",msgHeld:"En attente",
  heldAny:"Un message que vous avez envoyé n’est pas remis : personne n’est désigné pour le recevoir. Il est gardé et attend. Demandez à l’administrateur de désigner qui reçoit ces messages.",
  heldNoReceiver:"Pas encore remis : personne n’est désigné pour recevoir ce message. Il est gardé et attend. Demandez à l’administrateur de désigner qui le reçoit.",
  heldNobodyOnDuty:"Pas encore remis : aucune personne qui reçoit ce message n’est de service. Il sera renvoyé automatiquement.",msgRefused:"Message non envoyé : ",fillIn:"Renseignez : ",yesterday:"Hier",replyNoSender:"C’est un message automatique. Personne ne lit une réponse.",noAccount:"Cette personne n’a pas de compte pour recevoir un message.",staffFailed:"La liste du personnel n’a pas pu être lue.",
  workday:"Ma journée",onDuty:"de service",noShift:"aucun poste prévu aujourd’hui",work:"Travail",shift:"Poste prévu",attendance:"Présence",todo:"À faire",markDay:"Marquer comme fait",dayProgress:"Avancement du jour",stepsDone:"Étapes faites",nothingPlanned:"Rien de prévu aujourd’hui",
  gateNote:"L’arrivée et le départ se notent à l’entrée : scannez le QR code du poste de garde.",gateScan:"Scanner le QR code du poste de garde",recordsOffice:"Bureau des dossiers",consentNeeded:"Enregistrez le consentement",
  tasks:"Tâches",tasksSub:"Vos tâches du jour",addTask:"Ajouter une tâche",addTaskTitle:"Ajouter une tâche",task:"Tâche",due:"À faire",doing:"En cours",start:"Commencer",reopen:"Rouvrir",reopenWhy:"Pourquoi la rouvrir ? (au moins 5 caractères)",taskUpdated:"Tâche mise à jour.",taskSaving:"Enregistrement…",normal:"Normal",
  whatTodo:"Que faire",department:"Département",dueTodayOpt:"Aujourd’hui",dueTomorrow:"Demain",dueWeek:"Cette semaine",high:"Élevé",taskAdded:"Enregistré",taskNoPolicy:"Impossible d’ajouter une tâche : l’hôpital n’a pas de type de tâche actif. Un administrateur le configure.",taskPolicyDown:"Les types de tâche n’ont pas pu être lus. Réessayez plus tard.",taskKind:"Type de tâche",deptTasks:"Tâches du service",noDeptTasks:"Aucune tâche pour ce service pour l’instant.",
  tConfirm:"Confirmer l’identité des personnes qui ont scanné le QR code",tRequested:"Confirmer les rendez-vous demandés pour aujourd’hui",tProvisional:"Régulariser les identités provisoires",tConsents:"Consentements à recueillir",consentLater:"Consentement à recueillir plus tard.",consentFollowPending:"Consentement en attente",consentFollowOverdue:"Consentement en retard",consentFollowNotSaved:"Le rappel de recueil du consentement n’a pas été gardé : ",consentsSub:"Patients enregistrés sans consentement. Recueillez-le, ou clôturez le rappel avec un motif.",closeFollow:"Clôturer",closeWhyFollow:"Motif de clôture",closeReasons:{PATIENT_DECLINED:"Le patient a refusé",PATIENT_DISCHARGED:"Patient sorti",DUPLICATE:"Dossier en double"},followClosed:"Rappel clôturé.",dueBy:"À recueillir avant",overdueN:"en retard",
  handover:"Transmission",handoverSub:"Lisez ce que le dernier poste a laissé, écrivez pour le suivant.",addNote:"Ajouter une note",addNoteTitle:"Note pour l’équipe suivante",printHandover:"Imprimer la transmission",handoverNotYet:"Notes de relève : pas encore disponibles.",
  noteWritten:"Enregistré",byCol:"Par",handoverSheet:"Fiche de relève",noteSheet:"Consigne",waitingDesk:"En attente à l’accueil",inQueue:"En file",noHandover:"Aucune note de relève",svcNotYet:"Ce service n’est pas encore disponible.",hoFailed:"Les notes de relève n’ont pas pu être lues.",
  note:"Note",toRead:"À lire",toHand:"À remettre",haveRead:"Je l’ai lu",
  incidents:"Incidents",incidentsSub:"Signalez tout ce qui s’est mal passé ou a failli.",report:"Signaler un incident",reportTitle:"Signaler un incident",incidentsNotYet:"Les signalements d’incident de l’accueil ne sont pas encore disponibles.",kind:"Nature",severity:"Gravité",
  whatHappened:"Ce qui s’est passé",incSentMsg:"Enregistré",reportedBy:"Signalé par",reporterHidden:"Nom masqué",kindSheet:"Type",reporterSheet:"Déclarant",incidentSheet:"Déclaration d’incident",incFailed:"Les incidents n’ont pas pu être lus.",printReport:"Imprimer le rapport",incNone:"Aucun incident signalé depuis cet accueil pour l’instant.",
  kindWrongRecord:"Mauvais dossier ouvert",kindFall:"Chute du patient",kindAggression:"Agression",kindEquipment:"Panne d’équipement",kindPrivacy:"Atteinte à la confidentialité",kindOther:"Autre",sevLow:"Basse",sevMedium:"Moyenne",sevHigh:"Élevée",
  underReview:"En cours d’examen",closed:"Clôturé",byKind:"Incidents par nature",reportedHere:"Signalé depuis ce guichet",itIncidents:"Incidents informatiques",privacyIncidents:"Incidents de confidentialité",
  team:"Équipe et planning",teamSub:"Qui travaille avec vous aujourd’hui",name:"Nom",place:"Lieu",hours:"Heures",offDuty:"Repos",onDutyS:"En service",vacant:"Poste vacant",you:"Vous",sendMessage:"Envoyer le message",noTeam:"Personne n’est au planning ce jour",stClockedIn:"Pointé",stDue:"Attendu maintenant",stUpcoming:"Plus tard",stFinished:"Terminé",stOnLeave:"En congé",byJob:"Par métier",byDepartment:"Par département",teamToday:"Équipe aujourd’hui",openRoster:"Ouvrir le planning",
  reports:"Rapports",reportsSub:"Aujourd’hui à l’accueil, ",printDaily:"Imprimer le rapport du jour",export:"Exporter",kArrivals:"Arrivées",goneInS:"entrés",kMissed:"Rendez-vous manqués",of:"sur",
  kVerify:"À vérifier",records:"dossiers",tQueue:"File",tReg:"Enregistrement",week:"Arrivées, 7 derniers jours",linkOhn:"Lien d’identifiant de santé",fromOhn:"De l’OHN",
  help:"Aide",helpSub:"Comment faire les tâches courantes",steps:"Étapes"}
};
type T=(typeof P)["en"];

/* ---------------- shared bits ---------------- */
export const deskHref=(p:string,extra?:string)=>"/workforce?desk="+p+(extra?"&"+extra:"");
function Go({href,icon:I,children,primary,data}:{href?:string;icon:LucideIcon;children:ReactNode;primary?:boolean;data?:string}){
 if(!href)return null;
 return <Link href={href} className={primary?"button-primary":"button-secondary"} data-reception-go={data} onClick={e=>workspaceNavigationIntent(e,href)}><I aria-hidden="true"/><span>{children}</span></Link>;
}
/** A drawn action with no service behind it yet: kept in its drawn place, switched off, and it says so. */
export function NotYet({icon:I,label,t,primary}:{icon:LucideIcon;label:string;t:{notYet:string};primary?:boolean}){
 return <button type="button" className={primary?"button-primary":"button-secondary"} disabled title={t.notYet} data-not-available><I aria-hidden="true"/><span>{label}</span><span className="visually-hidden"> ({t.notYet})</span></button>;
}
const why=(t:T,phase:string)=>phase==="loading"?t.loading:phase==="denied"||phase==="off"?t.denied:phase==="unlinked"?t.stUnlinked:t.failed;
const grid=(...c:ReactNode[])=><div className="cx-grid2">{c}</div>;
const time=(v:unknown)=>typeof v==="string"&&v?showTime(v,{part:"time"}):"—";
const fill=(s:string,v:Record<string,string>)=>s.replace(/\{(\w)\}/g,(_,k:string)=>v[k]??"");
/** "Documents printed today, from this desk": the signed-in person's own prints today by document title (M31 print audit, counts only). */
type PrintSummary={mineByTitle:Record<string,number>;mineTotal:number};
const isPrintSummary=(v:unknown):v is PrintSummary=>!!v&&typeof v==="object"&&typeof (v as PrintSummary).mineByTitle==="object"&&(v as PrintSummary).mineByTitle!==null;
/** Prints by document name in the reader's language. A sheet is recorded under both names, "French / English"; an older record keeps the title it has. */
function printsByName(byTitle:Record<string,number>,lang:Lang):[string,number][]{
 const out=new Map<string,number>();
 for(const [title,n] of Object.entries(byTitle)){
  if(typeof n!=="number"||n<=0)continue;
  const two=title.split(" / "),name=two.length===2?two[lang==="fr"?0:1]:title;
  out.set(name,(out.get(name)??0)+n);
 }
 return [...out].sort((a,b)=>b[1]-a[1]);
}
function PrintedToday({t,lang,timeZone,on=true}:{t:T;lang:Lang;timeZone?:string|null;on?:boolean}){
 // on=false (viewer without the M31 documents module): no read is sent and the chart is not drawn.
 const [url]=useState(()=>{if(!on)return null;const w=dayWindow(new Date(),timeZone);/* facility day, not the browser day */return "/api/operations/proxy/M31/documents/prints/summary?from="+encodeURIComponent(w.from)+"&to="+encodeURIComponent(w.to);});
 const {state,read}=useRead<PrintSummary>(url,60000,isPrintSummary);
 if(!on)return null;
 return <Chart title={t.printedToday} sub={t.fromDesk}>{state.phase==="ready"?<HBars rows={printsByName(state.data.mineByTitle,lang)} t={t}/>
  :state.phase==="loading"?<p className="g" role="status">{t.loading}</p>:<Problem text={why(t,state.phase)} retry={state.phase==="failed"?()=>void read():undefined} t={t}/>}</Chart>;
}
/** Records by state (M01 counts) and Health ID link (programmes OHN link counts), Linked and Not linked as drawn: a proposed link is not linked yet. Counts only. */
type RecordCounts={total:number;byState:Record<string,number>};
const isRecordCounts=(v:unknown):v is RecordCounts=>!!v&&typeof v==="object"&&typeof (v as RecordCounts).total==="number"&&!!(v as RecordCounts).byState;
const isLinkCounts=(v:unknown):v is {linked:number;proposed:number}=>!!v&&typeof v==="object"&&typeof (v as {linked?:unknown}).linked==="number";
function RecordCharts({t,canRegistry,canOhn:ohnModule}:{t:T;canRegistry:boolean;canOhn:boolean}){
 // The link counts need the full right to read Health ID links. The desk's own narrow right reads one patient's Health ID and counts nothing, so the
 // chart is left out for it and the count is never asked (it would be refused).
 const mayCount=useMayRead("healthIdCounts"),canOhn=ohnModule&&mayCount;
 // Each read gets a null address (never sent) when the viewer lacks its module; the chart is then left out, not shown "denied".
 const rec=useRead<RecordCounts>(canRegistry?"/api/registry/proxy/counts":null,0,isRecordCounts),ohn=useRead<{linked:number;proposed:number}>(canRegistry&&canOhn?"/api/programmes/proxy/identity-links/counts":null,0,isLinkCounts);
 if(!canRegistry)return null;
 const r=rec.state,o=ohn.state;
 const states=r.phase==="ready"?Object.entries(r.data.byState).filter(([,n])=>typeof n==="number"&&n>0).map(([k,n])=>[STATUS_WORD(t,k),n] as [string,number]):[];
 const links:[string,number][]=r.phase==="ready"&&o.phase==="ready"?([[t.linkedOhn,o.data.linked],[t.notLinkedOhn,Math.max(0,r.data.total-o.data.linked)]] as [string,number][]).filter(x=>x[1]>0):[];
 return <>
  <Chart title={t.byRecordState} sub={t.everyRecord}>{r.phase==="ready"?<Donut rows={states} label={t.byRecordState} t={t}/>:<Problem text={why(t,r.phase)} retry={r.phase==="failed"?()=>void rec.read():undefined} t={t}/>}</Chart>
  {canOhn&&<Chart title={t.linkOhn} sub={t.fromOhn}>{r.phase==="ready"&&o.phase==="ready"?<Donut rows={links} label={t.linkOhn} t={t}/>:<Problem text={why(t,o.phase!=="ready"?o.phase:r.phase)} t={t}/>}</Chart>}
 </>;
}
function refusal(t:T,r:{status:number;error:string}){
 // A lost answer may well be saved: never "Not recorded".
 return LOST_CODE.test(r.error)?t.lost:r.error==="stale_revision"?t.stale:r.error==="already_arrived"?t.already:r.error==="point_inactive"?t.inactive:r.error==="answer_required"?t.answerRequired
  :r.error==="appointment_not_today"||r.error==="appointment_not_arrived"?t.arriveNotToday
  :r.status===404?t.scope:r.status===403?t.forbidden:isKnownServerCode(r.error)?serverMessage(r.error,t===P.fr?"fr":"en"):t.unknown;
}

/* Arrival steps, in the drawing's words. */
type Step="toConfirm"|"atCashier"|"waiting"|"called"|"seen"|"removed";
export function stepOf(a:Arrival):Step{
 const s=receptionStage(a);   // arrival paymentState first, then the queue entry (arrivalStage)
 return s==="IDENTITY"?"toConfirm":s==="AWAITING_PAYMENT"?"atCashier":s==="CALLED"?"called":s==="COMPLETED"||s==="IN_CONSULTATION"?"seen":s==="CANCELLED"||s==="REMOVED"?"removed":"waiting";
}
const STEPS:Step[]=["toConfirm","atCashier","waiting","called","seen","removed"];
/* The drawing's badge(): Called and Seen are green, Removed is red, every other step is amber. */
const toneOf=(s:Step):"ok"|"warn"|"urg"=>s==="seen"||s==="called"?"ok":s==="removed"?"urg":"warn";
const arrivalsOf=(day:DayState)=>day.kind==="ready"?day.day.arrivals:[];
/** The consultation that stands chosen: none while there is a choice. The first of the list (in alphabetical order: Antenatal care) used to stand ready, and a
 *  man was sent to antenatal care (launch test R1). A hospital with one consultation is still not asked which. */
const usualPoint=(points:(ActivePoint&RoomStaff)[])=>points.length===1?usualRoom(points):"";
/** The rooms to choose from, those with a doctor first; the staff of a room is known only where this job may read the consultation points. */
const pointsOf=(ctx:DeskCtx):(ActivePoint&RoomStaff)[]=>ctx.day.kind==="ready"?doctorRoomsFirst(withRoomStaff(ctx.day.day.points??[],ctx.points.kind==="ready"?ctx.points.points:null)):[];
/** Said where a consultation must be chosen and none is open. Only when the service named the points: an older one that does not is not "none". */
function NeedPoint({ctx}:{ctx:DeskCtx}){
 return ctx.day.kind==="ready"&&ctx.day.day.points?.length===0?<NoPointNote lang={ctx.lang} canManage={ctx.points.kind==="ready"&&ctx.points.canManage===true}/>:null;
}
/** Said under the list when no doctor will see the patient in the chosen room. */
const RoomNote=({rooms,chosen,lang}:{rooms:(ActivePoint&RoomStaff)[];chosen:string;lang:Lang})=>{const said=roomWarning(rooms,chosen,lang);return said?<p className="cx-note urg" role="status" data-room-without-doctor="">{said}</p>:null;};
/** "No connection" is said only when the computer has no network; a service that did not answer is a page that could not be read. */
const noNetwork=()=>typeof navigator!=="undefined"&&navigator.onLine===false;
function DayProblem({ctx,t}:{ctx:DeskCtx;t:T}){
 // The drawing's STATES card: icon, title, sentence, Retry. "signedout" (401) is told from "denied" (403) when the day state carries it.
 const kind:string=ctx.day.kind;
 const [I,title,sub]:[LucideIcon,string,string]=kind==="loading"?[LoaderCircle,t.loading,t.stLoading]:kind==="failed"?noNetwork()?[WifiOff,t.stOffline,t.stOfflineSub]:[RefreshCw,t.stUnread,t.stReadFailed]
  :kind==="signedout"?[Lock,t.stOut,t.stOutSub]:[ShieldX,t.stDenied,t.stDeniedSub];
 return <div className="cx-card cx-empty" role={kind==="loading"?"status":"alert"} data-reception-day-state={kind}><I aria-hidden="true"/><b>{title}</b><span>{sub}</span>
  <button type="button" className="button-primary" onClick={()=>void ctx.read()}><RefreshCw aria-hidden="true"/><span>{t.stRetry}</span></button></div>;
}
/** The arrivals of the hospital's present day. The list also carries earlier arrivals that still wait; they belong to their own day and are never counted as today's. */
const todaysArrivals=(day:DayState):Arrival[]=>day.kind==="ready"?day.day.arrivals.filter(a=>!day.day.serviceDay||!a.serviceDay||a.serviceDay===day.day.serviceDay):[];
/** Today's arrivals by step: the counts of the service, which cover the whole day; the list only where an older service sends none. */
const stateRows=(day:DayState,t:T):[string,number][]=>{
 const by=day.kind==="ready"?day.day.counts?.byStage:undefined;
 if(!by)return countBy(todaysArrivals(day),a=>t[stepOf(a)]);
 return (Object.entries(STAGE_KEY) as [keyof typeof STAGE_KEY,(typeof STAGE_KEY)[keyof typeof STAGE_KEY]][]).map(([k,key])=>[t[k],by[key]??0] as [string,number]).filter(x=>x[1]>0);
};
const STAGE_KEY={toConfirm:"TO_CONFIRM",atCashier:"AT_CASHIER",waiting:"WAITING",called:"CALLED",seen:"SEEN",removed:"REMOVED"} as const;
function StateChart({ctx,t}:{ctx:DeskCtx;t:T}){
 return <Chart title={t.byStateTitle} sub={t.byStateSub}>{ctx.day.kind==="ready"?<Donut rows={stateRows(ctx.day,t)} label={t.byStateTitle} t={t}/>:<Problem text={ctx.why} t={t}/>}</Chart>;
}
function PlaceText({pointId,points,lang}:{pointId:string;points:PointsState;lang:Lang}){
 const p=points.kind==="ready"?points.points.find(x=>x.pointId===pointId):undefined;
 const place=usePointPlace(pointId,p?.revision??0);
 const {floors}=useReceptionSettings();
 // The stored floor is a code: its words come from the hospital's list, in lower case after the block in French, as drawn.
 const named=place?.floor?floors.find(f=>f.code===place.floor)?.[lang]??place.floor:null;
 const floor=named&&lang==="fr"&&place?.block?named.charAt(0).toLowerCase()+named.slice(1):named;
 const words=[place?.block?(lang==="fr"?"Bloc ":"Block ")+place.block:null,floor,place?.door?(lang==="fr"?"Porte ":"Door ")+place.door:null].filter(Boolean).join(" · ");
 return <>{words||"—"}</>;
}

/* ---------------- the consultation queue behind the drawn Call, Call again and Remove (M03) ---------------- */
/* The desk reads and acts through the front-desk queue (consultation:arrival): number, state, call facts and payment state only, never triage data. */
type Entry=DeskEntry;
type DeskCommand={entryId:string;body:DeskBody};
const isQueue=(v:unknown):v is {entries:Entry[]}=>!!v&&Array.isArray((v as {entries?:unknown}).entries);
/** The queue ticket of one arrival: the desk queue names the arrival each ticket came through. */
const entryOf=(a:Arrival,entries:Entry[]|null)=>entries?entries.find(e=>e.arrivalId===a.arrivalId)??null:null;
/** The same press again (ticket, action, revision and reason): its command id is reused so a retry after a lost reply is replayed, not repeated. */
const samePress=(c:DeskCommand|null,e:Entry,action:DeskAction,code?:string)=>!!c&&c.entryId===e.entryId&&c.body.action===action&&c.body.expectedRevision===e.revision&&(c.body.reasonCode??"")===(code??"");
/** The drawing's toast words on the arrivals pages: setSaid for a success, failSaid for what must be corrected first (it stays until closed). */
function useSaid(){
 const said=useSavedNotice();
 return {said,setSaid:said.say,failSaid:said.fail};
}
function Said({text}:{text:Notice}){return <NoticeBox notice={text} className="toast" data={{"data-reception-said":""}}/>;}
/** Where Resume on My work (ReceptionDesk) finds the half-done page of this browser session; forgotten once that work is saved. */
const HALF_DONE="medicuria.reception.resume";
/** Forgets an identification that was left half way, once it is finished or the patient has gone. */
function forgetHalfDone(){try{sessionStorage.removeItem(HALF_DONE);}catch{/* storage refused */}}
/** Words Confirm identity leaves for the Arrivals page it returns to (kept in memory only: no name, nothing in the address). */
let saidNext="";
/** Queue actions of the reception desk, such as call and remove. The same press keeps its command id, a ticket changed by somebody else is read again,
 * and an unknown outcome is said as unknown. */
function useQueueDesk(ctx:DeskCtx,t:T){
 const {said,setSaid}=useSaid();
 const {state,read}=useRead<{entries:Entry[]}>(RECEPTION_QUEUE_API,15000,isQueue);
 const entries=state.phase==="ready"?state.data.entries:null;
 const [busy,setBusy]=useState(""),[error,setError]=useState("");
 const kept=useRef<DeskCommand|null>(null);
 const ownReasons=useHospitalWords("queueRemoveReasons");
 /** `why` is one of the drawn reasons (t.reasons) or one the hospital added; REMOVE sends its code. */
 async function act(a:Arrival,action:DeskAction,why?:string){
  const e=entryOf(a,entries);
  if(!e){setError(state.phase==="ready"?t.queueNotFound:t.noQueue);return false;}
  const at=t.reasons.indexOf(why??"");
  const code=action!=="REMOVE"?undefined:at>=0?REMOVE_CODES[at]:ownReasons.find(o=>o.en===why||o.fr===why)?.code??REMOVE_CODES[0];
  const command:DeskCommand=samePress(kept.current,e,action,code)&&kept.current?kept.current
   :{entryId:e.entryId,body:{commandId:newIntentKey().toLowerCase(),action,expectedRevision:e.revision,...(code?{reasonCode:code}:{})}};
  kept.current=command;setBusy(a.arrivalId+action);setError("");
  // The shared sender: one automatic retry of the identical request, receipts checked against the next revision.
  const out=await sendQueueCommand(command as unknown as QueueCommand,body=>postDeskAction(e.entryId,body as unknown as DeskBody));
  setBusy("");
  if(out.kind==="done"){
   kept.current=null;
   if(action==="CALL"||action==="CALL_AGAIN"){
    const n=ticketNo(a.queueNumber),d=(await readPlaces(false))?.get(a.pointId)?.door;   // no door set: only the number is said
    setSaid(action==="CALL_AGAIN"?fill(t.calledAgain,{n}):d?fill(t.callingTo,{n,d}):fill(t.calling,{n}));
   }
   await Promise.all([read(),ctx.read()]);return true;
  }
  if(out.kind==="stale"){kept.current=null;setError(t.stale);await Promise.all([read(),ctx.read()]);return false;}
  if(out.kind==="unreachable"){setError(t.lost);return false;}
  kept.current=null;setError(out.status===403||out.status===404?t.forbidden:t.unknown);return false;
 }
 /** "Refresh payment": the queue and the day are read again now, and the desk is told that it was done. Nothing is written. */
 async function refresh(a:Arrival){await Promise.all([read(),ctx.read()]);setSaid(fill(DESK_WORD[ctx.lang].payRead,{n:ticketNo(a.queueNumber)}));}
 return {entries,phase:state.phase,busy,error,act,refresh,setError,said,setSaid};
}
type QueueDesk=ReturnType<typeof useQueueDesk>;

/* ---------------- the drawn printed lists, from the rows read ---------------- */
const pointOf=(a:Arrival,l:Lang)=>(l==="fr"?a.pointNameFr:a.pointNameEn)||"—";
const slug=(s:string)=>s+"-"+facilityToday();
/** Printed sheets follow the same French wording setting as the screens (m01.reception.frenchWording). The page sets it on each render. */
let SHEET_WORDING:"CORRECTED"|"DRAWING"="CORRECTED";
const PL=(l:Lang)=>withFrenchWording(P[l] as T,l,SHEET_WORDING);
/** A sheet with the drawn parts below or instead of its table: a total line, signature lines, or a body of its own (the ticket). */
type DeskSheet=Sheet;
/** The drawn queue ticket: a very large number, the service in both languages, where to go, when the person arrived. Never the patient's name. */
function ticketSheet(a:Arrival,place:{block:string|null;floor:string|null;door:string|null}|undefined,floors:{code:string;en:string;fr:string}[]){
 return (l:Lang):DeskSheet=>{
  const fr=l==="fr",n=ticketNo(a.queueNumber),floor=place?.floor?floors.find(f=>f.code===place.floor)?.[l]??place.floor:"—";
  const service=[...new Set([a.pointNameEn,a.pointNameFr].filter(Boolean))].join(" · ")||"—";
  const facts:[string,string][]=[[fr?"Bloc":"Block",place?.block||"—"],[fr?"Étage":"Floor",floor],[fr?"Porte":"Door",place?.door||"—"],[fr?"Arrivée":"Arrived",time(a.recordedAt)]];
  const yours=fr?"Votre numéro":"Your number";
  return {title:fr?"Ticket de file d’attente":"Queue ticket",file:slug("ticket-"+n),number:n,head:[yours,n],rows:[["Service",service],...facts],
   sections:ticketSections(yours,n,service,facts,fr?"Gardez ce ticket. Vous serez appelé par ce numéro.":"Keep this ticket. You will be called by this number.")};};
}
/** The button that opens the ticket: the place is the one kept for the check-in point. */
function TicketButton({a,label,lang}:{a:Arrival;label:string;lang:Lang}){
 const place=usePointPlace(a.pointId,0),{floors}=useReceptionSettings();
 return <SheetButton doc="ticket" label={label} make={ticketSheet(a,place,floors)} lang={lang} paper="80mm"/>;
}
/** The drawn daily arrivals register. */
const registerSheet=(list:Arrival[],entries:DeskEntry[]|null,/** The day as read: when the service cut the list, the paper says how many arrivals there were. */day:DayState)=>(l:Lang):DeskSheet=>{const t=PL(l),fr=l==="fr";return {title:fr?"Registre des arrivées":"Daily arrivals register",file:slug("register"),period:dmy(facilityToday()),
 head:fr?["N°","Heure","Nom","Mode","Étape"]:["No.","Time","Name","Came by","Step"],
 rows:[...list].sort((a,b)=>a.queueNumber-b.queueNumber).map(a=>[ticketNo(a.queueNumber),time(a.recordedAt),a.declaredName||"—",t[a.channel]??a.channel,t[shownStep(a,entries)]]),
 total:"Total : "+list.length,...(day.kind==="ready"&&day.day.truncated?{note:(fr?"Registre incomplet : seules les arrivées lues sont imprimées. Arrivées du jour : ":"This register is not complete: only the arrivals that were read are printed. Arrivals of the day: ")+(day.day.counts?.total??(fr?"nombre non lu":"number not read"))}:{}),signs:["Réception · Reception"]};};
/** The drawn paper back-up of the queue: only the people still waiting or called, each with the door to go to. */
const queueSheet=(list:Arrival[],entries:DeskEntry[]|null,places:Map<string,{door:string|null}>|null)=>(l:Lang):DeskSheet=>{const t=PL(l),fr=l==="fr";return {title:fr?"Liste d’attente (secours)":"Queue list (paper back-up)",file:slug("queue"),period:dmy(facilityToday()),
 head:fr?["N°","Nom","Service","Porte","Étape"]:["No.","Name","Service","Door","Step"],
 rows:list.filter(a=>["waiting","called"].includes(shownStep(a,entries))).sort((a,b)=>a.queueNumber-b.queueNumber).map(a=>[ticketNo(a.queueNumber),a.declaredName||"—",pointOf(a,l),places?.get(a.pointId)?.door||"—",t[shownStep(a,entries)]]),
 signs:["Réception · Reception"]};};
/** Payment states the queue gate counts as cleared (the same words the triage reads use): paid, insured, approved credit or
 *  exemption, not required by the hospital's rule, or an emergency called without a payment check. */
export const CLEARED_PAY=new Set(["FEE_NOT_CONFIGURED","PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED","EMERGENCY_BYPASS","PAYMENT_NOT_REQUIRED"]);
/** The drawn step 2 codes (V521), in the drawn words' order (t.visitTypes / t.payments). */
const VISIT_CODES=["NEW_PROBLEM","FOLLOW_UP","EMERGENCY"],PAY_CODES=["SEND_TO_CASHIER","INSURANCE_CHECKED","EMERGENCY_PAY_LATER"];
/** Words of the desk the drawing did not carry, from the launch test of 28 December 2026 (RA7, RA9). */
const DESK_WORD:Record<Lang,{refreshPay:string;payRead:string;paidWarn:string;paidConfirm:string;paidNeed:string}>={
 en:{refreshPay:"Refresh payment",payRead:"Payment state of {n} read again",
  paidWarn:"This patient has already paid at the cashier. Removing the ticket sends a refund request to the cashier by itself; no money is given back here. Once it is approved, the cashier pays the patient. A payment that is not checked yet stays on the cashier’s list for a refund or a credit.",
  paidConfirm:"The patient is told that the cashier pays once the refund is approved",paidNeed:"Tick the box: the patient must know how the money comes back"},
 fr:{refreshPay:"Actualiser le paiement",payRead:"État du paiement de {n} relu",
  paidWarn:"Ce patient a déjà payé à la caisse. Retirer le ticket envoie une demande de remboursement à la caisse d’elle-même ; aucun argent n’est rendu ici. Une fois la demande approuvée, la caisse paie le patient. Un paiement pas encore vérifié reste sur la liste de la caisse pour un remboursement ou un avoir.",
  paidConfirm:"Le patient est informé que la caisse paie une fois le remboursement approuvé",paidNeed:"Cochez la case : le patient doit savoir comment l’argent lui revient"}};
/** Words of the second round of that launch test (R1 to R6, R28): the service and the sex, the payment still being read, phone numbers, the consent, what follows a saved record. */
const R_WORD:Record<Lang,{forWomen:string;forMen:string;payCheck:string;badPhone:string;badKinPhone:string;consentAsk:string;openVisit:string}>={
 en:{forWomen:"This service is for women, and the patient is recorded as male. Check the service, or the sex on the record, before sending.",
  forMen:"This service is for men, and the patient is recorded as female. Check the service, or the sex on the record, before sending.",
  payCheck:"Checking payment…",badPhone:"Write the phone number in digits only, 6 to 15 of them, with or without + in front. Put / between two numbers",
  badKinPhone:"Write the next of kin’s phone number in digits only, 6 to 15 of them, with or without + in front. Put / between two numbers",
  consentAsk:"Consent is not chosen. Ask the patient and choose an answer, or press Save again to save without it.",openVisit:"Open a visit today"},
 fr:{forWomen:"Ce service est réservé aux femmes et le patient est enregistré comme homme. Vérifiez le service, ou le sexe du dossier, avant d’envoyer.",
  forMen:"Ce service est réservé aux hommes et la patiente est enregistrée comme femme. Vérifiez le service, ou le sexe du dossier, avant d’envoyer.",
  payCheck:"Vérification du paiement…",badPhone:"Écrivez le numéro de téléphone en chiffres seulement, de 6 à 15, avec ou sans + devant. Mettez / entre deux numéros",
  badKinPhone:"Écrivez le téléphone du proche en chiffres seulement, de 6 à 15, avec ou sans + devant. Mettez / entre deux numéros",
  consentAsk:"Le consentement n’est pas choisi. Demandez au patient et choisissez une réponse, ou appuyez de nouveau sur Enregistrer pour enregistrer sans.",openVisit:"Ouvrir une visite aujourd’hui"}};
/** Money was taken for this ticket: the queue entry, or the arrival's own read (the entry's state once queued), says PAID. Insurance, credit and exemption took no money at the cashier. */
export const ticketPaid=(a:Arrival,e:DeskEntry|null)=>e?.paymentState==="PAID"||a.paymentState==="PAID";
/** An arrival linked to a patient record shows the record's name, not the words typed at the desk (RA10); the typed name stays while the registry gives none or may not be read. */
/** The name said at the gate, of an arrival now shown under the name of its record: the desk still finds the person by the name it typed. */
const saidNames=new WeakMap<Arrival,string>();
const saidName=(a:Arrival)=>saidNames.get(a)??"";
function useLinkedNames(list:Arrival[],ctx:DeskCtx):Arrival[]{
 const names=useNames(ctx.can?.("M01")===false?[]:list.filter(a=>a.patientId).map(a=>a.patientId!));
 return useMemo(()=>list.map(a=>{const n=a.patientId?names[a.patientId]?.trim():"";if(!n||n===a.declaredName)return a;const linked={...a,declaredName:n};if(a.declaredName)saidNames.set(linked,a.declaredName);return linked;}),[list,names]);
}
/** Arrival paymentState codes in plain words (arrivals read); an older or unknown code is shown as its own words. */
const PAY_WORDS:Record<string,{en:string;fr:string}>={FEE_NOT_CONFIGURED:{en:"No consultation fee set",fr:"Aucun tarif de consultation défini"},AWAITING_PAYMENT:{en:"At cashier",fr:"À la caisse"},PAID:{en:"Cashier confirmed",fr:"Caisse confirmée"},INSURED:{en:"Cashier confirmed",fr:"Caisse confirmée"},
 TO_BE_PAID:{en:"To be paid: the payment could not be checked",fr:"À payer : le paiement n’a pas pu être vérifié"},
 EMERGENCY_PAYMENT_DEFERRED:{en:"Pay later (emergency)",fr:"Payer plus tard (urgence)"},PAY_LATER:{en:"Pay later (emergency)",fr:"Payer plus tard (urgence)"},
 NOT_REQUIRED:{en:"No payment needed",fr:"Pas de paiement requis"},CREDIT:{en:"On credit",fr:"À crédit"},EXEMPT:{en:"Exempt from payment",fr:"Exonéré de paiement"},
 EMERGENCY_BYPASS:{en:"No payment needed",fr:"Pas de paiement requis"},PAYMENT_NOT_REQUIRED:{en:"No payment needed",fr:"Pas de paiement requis"}};
const DEFERRED_PAY=new Set(["EMERGENCY_PAYMENT_DEFERRED","PAY_LATER"]);
export const payWords=(s:string,lang:Lang="en")=>PAY_WORDS[s]?.[lang]??s.charAt(0)+s.slice(1).toLowerCase().replace(/_/g," ");
/**
 * The drawn "Cashier confirmed" (arrBtns, state pay), as a real read: the queue entry's paymentState is the billing answer the
 * gate holds for this ticket. Cleared shows the drawn confirmed state; anything else is said in plain words, with a button that
 * reads the payment again and is named for that (RA7: a switched-off main button "Cashier confirmed" looked like a way to pass
 * an unpaid patient). There is no reception confirm command to invent: the gate re-checks payment itself once billing clears.
 */
function CashierState({paymentState,deferred,t,lang,onRefresh}:{paymentState:string|null|undefined;deferred?:boolean;t:T;lang:Lang;onRefresh:()=>void}){
 if(paymentState&&CLEARED_PAY.has(paymentState))return <Pill tone="ok">{PAY_WORDS[paymentState]?.[lang]??t.cashierConfirmed}</Pill>;
 // Billing did not answer at the time: the patient went on and still owes the fee.
 if(paymentState==="TO_BE_PAID")return <Pill tone="warn">{payWords("TO_BE_PAID",lang)}</Pill>;
 // Emergency pay-later: the patient goes on and pays afterwards (arrival paymentDeferred, or a deferred code).
 if(deferred||(paymentState&&DEFERRED_PAY.has(paymentState)))return <Pill tone="warn">{payWords("PAY_LATER",lang)}</Pill>;
 const words=paymentState&&paymentState!=="AWAITING_PAYMENT"?payWords(paymentState,lang):t.cashierPending;
 return <><Pill tone="warn">{words}</Pill><button type="button" className="button-secondary" onClick={onRefresh} data-reception-cashier-state><RefreshCw aria-hidden="true"/><span>{DESK_WORD[lang].refreshPay}</span></button></>;
}
/** The panel's Payment line in the drawn words: Insurance, Paid, Later (emergency) or Not chosen. Any other state keeps its own words. */
const PANEL_PAY:Record<string,{en:string;fr:string}>={PAID:{en:"Paid",fr:"Payé"},INSURED:{en:"Insurance",fr:"Assurance"},LATER:{en:"Later (emergency)",fr:"Plus tard (urgence)"}};
function panelPay(a:Arrival,e:DeskEntry|null,t:T,lang:Lang):string{
 // RA10: the arrival carries the ticket's payment state too; it answers when the desk's queue read has no entry for this arrival.
 const s=e?.paymentState??a.paymentState;
 if(a.paymentDeferred===true||(s&&DEFERRED_PAY.has(s))||(a.paymentState&&DEFERRED_PAY.has(a.paymentState)))return PANEL_PAY.LATER[lang];
 if(s&&s!=="AWAITING_PAYMENT")return PANEL_PAY[s]?.[lang]??payWords(s,lang);
 if(a.paymentState==="FEE_NOT_CONFIGURED")return payWords(a.paymentState,lang);
 // Nothing answered yet: the choice made at Confirm identity. Sent to the cashier is still "Not chosen", as drawn.
 return a.paymentIntent==="INSURANCE_CHECKED"?PANEL_PAY.INSURED[lang]:a.paymentIntent==="EMERGENCY_PAY_LATER"?PANEL_PAY.LATER[lang]:t.notChosen;
}
/** The step as drawn: once Gone in is pressed (sentInAt) the person counts as Seen, even before the consultation starts. */
const shownStep=(a:Arrival,entries:DeskEntry[]|null):Step=>{const s=stepOf(a);return s==="called"&&entryOf(a,entries)?.sentInAt?"seen":s;};
/** The row buttons of one arrival, as drawn (arrBtns). */
function ArrivalActions({a,ctx,t,q,onRemove}:{a:Arrival;ctx:DeskCtx;t:T;q:QueueDesk;onRemove:(a:Arrival)=>void}){
 const {noAnswerButton}=useReceptionSettings();   // m01.reception.noAnswerButton: the drawing has only Call again and Gone in
 const [again,setAgain]=useState(""),whyId=useId();
 const s=shownStep(a,q.entries),canIdentify=ctx.day.kind==="ready"&&ctx.day.day.canIdentify,e=entryOf(a,q.entries);
 const off=!e?(q.phase!=="ready"?t.noQueue:/* sent, but triage has not put the person in the queue of a room yet */a.admission==="AWAITING_TRIAGE"?t.triageFirst:t.queueNotFound):undefined;
 const qb=(action:DeskAction,label:string,icon:LucideIcon,primary?:boolean)=>{const I=icon;
  return <button type="button" className={primary?"button-primary":"button-secondary"} disabled={!!off||q.busy!==""} title={off} aria-describedby={off?whyId:undefined} aria-busy={q.busy===a.arrivalId+action||undefined}
   onClick={()=>void q.act(a,action)} data-reception-queue={action}><I aria-hidden="true"/><span>{label}</span></button>;};
 // R3: the payment answer of a visit just sent is not read yet. Neither Call nor "At cashier" is shown before it is known; the button reads it again now.
 if(payUnknown(a))return <div className="rc-row-acts"><button type="button" className="button-secondary" onClick={()=>void q.refresh(a)} data-reception-cashier-state><RefreshCw aria-hidden="true"/><span>{DESK_WORD[ctx.lang].refreshPay}</span></button></div>;
 return <><div className="rc-row-acts">
  {/* Nothing to pay at the cashier: the hospital has set no consultation fee, and the patient goes on to triage. */}
  {s==="waiting"&&a.paymentState==="FEE_NOT_CONFIGURED"&&<span data-reception-no-fee=""><Pill tone="warn">{payWords(a.paymentState,ctx.lang)}</Pill></span>}
  {a.admission==="HOLD_EXPIRED"&&!a.queueState&&s==="waiting"?<><button type="button" className="button-primary" disabled={again==="busy"} onClick={()=>{setAgain("busy");
    void call("/"+a.arrivalId+"/send-again",{}).then(async r=>{if(r.ok)q.setSaid(fill(t.sentAgain,{n:ticketNo(a.queueNumber)}));setAgain(r.ok?"":refusal(t,r));await ctx.read();});}} data-reception-send-again><RotateCcw aria-hidden="true"/><span>{t.sendAgain}</span></button>
    <button type="button" className="button-secondary" onClick={()=>onRemove(a)}><X aria-hidden="true"/><span>{t.remove}</span></button>{again&&again!=="busy"&&<p className="cx-note urg" role="alert">{again}</p>}</>
   :s==="toConfirm"?(canIdentify?<Go href={deskHref("identify","arrival="+encodeURIComponent(a.arrivalId))} icon={IdCard} primary data="identify">{t.confirm}</Go>
    :<button type="button" className="button-primary" disabled title={t.denied}><IdCard aria-hidden="true"/><span>{t.confirm}</span></button>)
   :s==="atCashier"?<CashierState paymentState={a.paymentState??e?.paymentState} deferred={a.paymentDeferred===true} t={t} lang={ctx.lang} onRefresh={()=>void q.refresh(a)}/>
   :s==="waiting"?<>{qb("CALL",t.call,Bell,true)}<button type="button" className="button-secondary" onClick={()=>onRemove(a)} data-reception-remove><X aria-hidden="true"/><span>{t.remove}</span></button></>
   :s==="called"?<>{qb("CALL_AGAIN",t.callAgain,Bell)}{noAnswerButton&&qb("NO_ANSWER",t.noAnswer,UserX)}{qb("SENT_IN",t.goneIn,Check,true)}</>
   :<TicketButton a={a} label={t.ticket} lang={ctx.lang}/>}
 </div>
  {/* RA8: why Call, Call again or Gone in is switched off, in words under the buttons (it was only a hidden title). */}
  {off&&(s==="waiting"||s==="called")&&<small id={whyId} data-reception-off-why="">{off}</small>}</>;
}
/** Why a removed arrival left, in the viewer's language: the desk's reasons (by code, or as an older cancel stored them), else as it was written. */
function removalWords(a:Arrival,t:T,own:readonly HospitalWord[],fr:boolean):string{
 const code=a.removalReasonCode,at=code?(REMOVE_CODES as readonly string[]).indexOf(code):-1;
 if(at>=0)return t.reasons[at];
 if(code)return code==="MOVED"?t.movedPoint:hospitalLabel(own,code,fr)??"";
 const text=a.removalReason??"",known=Math.max(P.en.reasons.indexOf(text),P.fr.reasons.indexOf(text)),word=own.find(o=>o.en===text||o.fr===text);
 return known>=0?t.reasons[known]:text===P.en.patientLeft||text===P.fr.patientLeft?t.patientLeft:word?(fr?word.fr:word.en):text;
}
/** The chosen arrival's panel (arrPanel). */
function ArrivalPanel({a,ctx,t,q,onRemove}:{a:Arrival;ctx:DeskCtx;t:T;q:QueueDesk;onRemove:(a:Arrival)=>void}){
 const {panelVisitType}=useReceptionSettings();   // m01.reception.panelVisitType: the drawn panel has eight lines, without the visit type
 const lang=ctx.lang,s=shownStep(a,q.entries),e=entryOf(a,q.entries),left=removalWords(a,t,useHospitalWords("queueRemoveReasons"),lang==="fr");
 return <>
  <h2>{ticketNo(a.queueNumber)+" · "+(a.declaredName||"—")}</h2><Pill tone={toneOf(s)}>{t[s]}</Pill>
  <Kv rows={[[t.record,a.patientId?recordNumber(a.patientId):t.notLinked],[t.cameBy,t[a.channel]??a.channel],[t.arrived,time(a.recordedAt)],[t.reason,reason(a,lang)||"—"],
   [t.service,(lang==="fr"?a.pointNameFr:a.pointNameEn)||"—"],[t.where,<PlaceText key="w" pointId={a.pointId} points={ctx.points} lang={lang}/>],[t.payment,panelPay(a,e,t,lang)],
    ...(panelVisitType&&a.visitType?[[t.visitType,t.visitTypes[VISIT_CODES.indexOf(a.visitType)]??payWords(a.visitType)] as [string,string]]:[]),
   [t.phone,a.declaredPhone||t.none]]}/>
  {(a.payLaterReason||(s==="removed"&&left))&&<Note>{a.payLaterReason||left}</Note>}
  <ArrivalActions a={a} ctx={ctx} t={t} q={q} onRemove={onRemove}/>
  <Row><TicketButton a={a} label={t.printTicket} lang={lang}/>
   {a.patientId&&<Go href={deskHref("patients","patient="+encodeURIComponent(a.patientId))} icon={Folder}>{t.openRecord}</Go>}
   {(s==="toConfirm"||s==="atCashier")&&<button type="button" className="button-secondary" onClick={()=>onRemove(a)}><X aria-hidden="true"/><span>{t.remove}</span></button>}</Row>
 </>;
}
/** The drawn "Remove G-012 from the queue" card: a reason, then the queue's REMOVE (a ticket in the queue) or the arrival's cancel (before the queue). */
function RemoveForm({a,ctx,t,q,onDone}:{a:Arrival;ctx:DeskCtx;t:T;q:QueueDesk;onDone:()=>void}){
 const [why,setWhy]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const ownReasons=useHospitalWords("queueRemoveReasons");
 // RA9: a paid ticket can still leave the queue, but only after the desk confirms that the patient knows how the money comes back. The money itself is the cashier's work.
 const paid=ticketPaid(a,entryOf(a,q.entries)),[told,setTold]=useState(false),w=DESK_WORD[ctx.lang];
 async function run(){
  if(!why){setError(t.chooseReason);return;}
  if(paid&&!told){setError(w.paidNeed);return;}
  const s=stepOf(a);
  // A paid ticket ends the whole arrival, not only its place in the queue: the service then asks for the money back at the cashier, where it is decided
  // (no money moves by itself). A queue REMOVE alone left the arrival open and the cashier never heard of it (launch test RC-6).
  if(!paid&&(s==="waiting"||s==="called")&&entryOf(a,q.entries)){if(await q.act(a,"REMOVE",why)){markSaved();onDone();}return;}
  setBusy(true);setError("");
  const r=await call("/"+a.arrivalId+"/cancel",{expectedRevision:a.revision,reason:why});
  setBusy(false);
  if(r.ok){markSaved();await ctx.read();onDone();return;}
  setError(refusal(t,r));if(r.error==="stale_revision")await ctx.read();
 }
 return <Card data="remove"><FormCard title={fill(t.removeTitle,{n:ticketNo(a.queueNumber)})} data="remove"
  actions={<><button type="button" className="button-secondary" onClick={onDone}><X aria-hidden="true"/><span>{t.cancel}</span></button>
   <button type="button" className="button-primary" disabled={busy} onClick={()=>void run()}><X aria-hidden="true"/><span>{t.remove}</span></button></>}>
  <Field label={t.reason}><select className="in" value={why} onChange={e=>{setWhy(e.target.value);setError("");}}><option value="">{t.choose}</option>{t.reasons.map(r=><option key={r}>{r}</option>)}{ownReasons.map(o=><option key={o.code}>{ctx.lang==="fr"?o.fr:o.en}</option>)}</select></Field>
  {paid&&<><p className="cx-note urg w" role="alert" data-reception-remove-paid=""><TriangleAlert aria-hidden="true"/><span>{w.paidWarn}</span></p>
   <Field wide check label={w.paidConfirm}><input type="checkbox" checked={told} onChange={e=>{setTold(e.target.checked);setError("");}} data-reception-remove-paid-confirm=""/></Field></>}
  {(error||q.error)&&<p className="cx-note urg w" role="alert">{error||q.error}</p>}
 </FormCard></Card>;
}

/* ---------------- Arrivals ---------------- */
type Question={questionId:string;pointId:string|null;answerKind:string;active:boolean;position:number};
/** Gives a queue number to a person at the desk. A patient whose ticket at this point is still open keeps it instead of getting a second one. */
function WalkInForm({ctx,t,onDone}:{ctx:DeskCtx;t:T;onDone:(arrivalId:string|null,said?:string)=>void}){
 const lang=ctx.lang,points=pointsOf(ctx),patient=ctx.params.get("patient");
 const [name,setName]=useState(""),[phone,setPhone]=useState(""),[picked,setPoint]=useState<string|null>(null),point=picked??usualPoint(points),[why,setWhy]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 /** The empty fields the refusal is about (name, point, why): each says so under itself, and the refusal stands at the top of the form. */
 const [bad,setBad]=useState<string[]>([]),fill1=(k:string)=>bad.includes(k)?WRONG_WORD[lang].fill:undefined,mend=(k:string)=>setBad(b=>b.filter(x=>x!==k));
 const command=useRef<{key:string;id:string}|null>(null);
 // A registered patient comes by the record id alone: the name is read from the registry and never travels in the address.
 useEffect(()=>{if(!patient)return;let live=true;void readMatch(patient).then(m=>{if(live)setName(m.name??"");});return()=>{live=false;};},[patient]);
 // The reason is the answer to the point's first written question. Without such a question there is no place to keep it, so it is not asked for:
 // what a person types is never dropped in silence. While the questions could not be read it is asked, and nothing is sent until they are.
 const [questions,setQuestions]=useState<Question[]|null>(null);
 useEffect(()=>{let live=true;void call<{questions:Question[]}>("/questions").then(r=>{if(live&&r.ok)setQuestions(r.data.questions);});return()=>{live=false;};},[]);
 const written=(all:Question[])=>all.filter(x=>x.active&&x.answerKind==="TEXT"&&(!x.pointId||x.pointId===point)).sort((a,b)=>a.position-b.position)[0];
 const asks=questions===null||!!written(questions);
 /** Checks for an open ticket, then asks for the number. The same details keep their command id, so a lost answer never gives two numbers. */
 async function add(){
  if(!patient&&!name.trim()||!point||asks&&!why.trim()){setBad([!patient&&!name.trim()?"name":"",!point?"point":"",asks&&!why.trim()?"why":""].filter(Boolean));setError(asks?t.walkNeed:t.walkNeedShort);return;}
  if(phoneProblem(phone)){setError(R_WORD[lang].badPhone);return;}
  setBad([]);
  // Someone whose visit is still open keeps that ticket; one whose visit today has ended is given a new number.
  const open=patient?arrivalsOf(ctx.day).find(a=>a.patientId===patient&&a.pointId===point&&["atCashier","waiting","called"].includes(stepOf(a))):undefined;
  if(open){onDone(null,fill(t.hadTicket,{n:ticketNo(open.queueNumber)}));return;}
  setBusy(true);setError("");
  let all=questions;
  if(!all){const qs=await call<{questions:Question[]}>("/questions");if(!qs.ok){setBusy(false);setError(refusal(t,qs));return;}all=qs.data.questions;setQuestions(all);
   if(!written(all)){setBusy(false);setError(t.reasonAtTriage);return;}}
  const q=written(all);
  // A known patient goes on to Confirm identity with the record already chosen, so the visit type and the payment are asked for them too.
  const body={pointId:point,name:name.trim()||"—",...(phone.trim()?{phone:phone.trim()}:{}),language:lang,...(q?{answers:[{questionId:q.questionId,value:why.trim()}]}:{})};
  const key=JSON.stringify(body);if(command.current?.key!==key)command.current={key,id:uuidV4()};
  const r=await call<{arrivalId:string;queueNumber?:number;created?:boolean}>("",{commandId:command.current.id,...body});
  setBusy(false);
  if(!r.ok){setError(refusal(t,r));return;}
  command.current=null;markSaved();await ctx.read();
  onDone(r.data.created===false?null:r.data.arrivalId,r.data.created===false&&r.data.queueNumber?fill(t.hadTicket,{n:ticketNo(r.data.queueNumber)}):undefined);
 }
 return <Card data="walk-in"><FormCard title={t.walkTitle} data="walk-in" error={error&&<p className="cx-note urg" role="alert" data-reception-form-error="">{error}</p>} actions={<><button type="button" className="button-secondary" onClick={()=>onDone(null)}><X aria-hidden="true"/><span>{t.cancel}</span></button>
   <button type="button" className="button-primary" disabled={busy} onClick={()=>void add()}><Check aria-hidden="true"/><span>{t.add}</span></button></>}>
  <Field label={t.fullName} error={fill1("name")}><input className="in" value={name} onChange={e=>{setName(e.target.value);mend("name");}} autoComplete="off" readOnly={!!patient}/></Field>
  <Field label={t.phoneOpt} error={error===R_WORD[lang].badPhone?error:undefined}><PhoneInput className="in" lang={lang} value={phone} onValueChange={setPhone} data-reception-field="phone"/></Field>
  <Field label={t.service} error={fill1("point")}><select className="in" value={point} onChange={e=>{setPoint(e.target.value);mend("point");}}><option value="">{t.choose}</option>{points.map(p=><option key={p.pointId} value={p.pointId}>{roomLabel(p,lang)}</option>)}</select></Field>
  <NeedPoint ctx={ctx}/><RoomNote rooms={points} chosen={point} lang={lang}/>
  {asks?<Field label={t.visitReason} error={fill1("why")}><input className="in" value={why} onChange={e=>{setWhy(e.target.value);mend("why");}} autoComplete="off"/></Field>:<p className="cx-note">{t.reasonAtTriage}</p>}
 </FormCard></Card>;
}
/* ---------------- Visit today: service, reason, visit type and payment, and one press ---------------- */
const VISIT_WORD={
 en:{title:"Visit today",saveSend:"Save and send",saveOnly:"Save only",needWhy:"Write the reason for the visit",signs:"Write the reason without the signs < and >: they cannot be recorded.",finish:"Finish the rest",saveOnlySaid:" No visit was opened today.",
  cashier:"{p} was sent to the cashier. Queue number {n}.",triage:"{p} is in the triage queue. Queue number {n}.",left:"The record is kept. Still missing: {m}. Press Finish the rest: nothing is recorded twice.",visit:"today's visit ({w})",consent:"the consent ({w})",
  noAnswer:"no answer came",questions:"The questions of the consultation could not be read. Try again.",openRecord:"Open the record",next:"Next patient"},
 fr:{title:"Visite du jour",saveSend:"Enregistrer et envoyer",saveOnly:"Enregistrer seulement",needWhy:"Écrivez le motif de la visite",signs:"Écrivez le motif sans les signes < et > : ils ne peuvent pas être enregistrés.",finish:"Terminer le reste",saveOnlySaid:" Aucune visite n’a été ouverte aujourd’hui.",
  cashier:"{p} a été envoyé à la caisse. Numéro {n}.",triage:"{p} est dans la file du triage. Numéro {n}.",left:"Le dossier est gardé. Il manque : {m}. Appuyez sur Terminer le reste : rien n’est enregistré deux fois.",visit:"la visite du jour ({w})",consent:"le consentement ({w})",
  noAnswer:"aucune réponse reçue",questions:"Les questions de la consultation n’ont pas pu être lues. Réessayez.",openRecord:"Ouvrir le dossier",next:"Patient suivant"}} as const;
/** The phone as the arrival accepts it. The register also keeps two numbers or a word beside the number; the arrival refuses those, and there is no field to
 * correct them, so the visit then goes without a phone and the number stays in the record. */
const arrivalPhone=(raw:string)=>{const p=raw.replace(/[-./()]/g," ").replace(/ {2,}/g," ").trim();return /^\+?[0-9 ]{6,20}$/.test(p)?p:"";};
/** Whether this job may open an arrival and send it on, now that the day is read. */
const canSendVisit=(ctx:DeskCtx)=>ctx.day.kind==="ready"&&ctx.day.day.canRegister&&ctx.day.day.canIdentify;
/** An open ticket of this patient at this consultation: nobody gets a second number. */
const openTicket=(ctx:DeskCtx,patient:string,point?:string)=>arrivalsOf(ctx.day).find(a=>a.patientId===patient&&(!point||a.pointId===point)&&["atCashier","waiting","called"].includes(stepOf(a)));
/** The ways that lead from here, in one line: where the patient goes and the number. */
/** The service says where the person went; only when it did not say does the choice made at the desk stand. */
const toCashier=(pay:string,to?:"cashier"|"triage")=>to?to==="cashier":pay==="SEND_TO_CASHIER";
const sentLine=(lang:Lang,name:string,pay:string,n:number,to?:"cashier"|"triage")=>fill(toCashier(pay,to)?VISIT_WORD[lang].cashier:VISIT_WORD[lang].triage,{p:name||"—",n:ticketNo(n)});
/**
 * R3: billing opens the account of a visit a few seconds after it is sent, and until then the arrivals read has no payment answer: the list showed "Waiting"
 * with Call, then "At cashier". The visits this desk sent to the cashier are remembered here (arrival id and the moment, in memory only), and their row says
 * "Checking payment" until the answer is read, or for PAY_SETTLE_MS at most (payAwaited).
 */
const payAsked=new Map<string,number>();
if(typeof window!=="undefined"&&typeof window.addEventListener==="function")window.addEventListener("medicuria:session-reset",()=>payAsked.clear());
/** The visit job of visit-job.ts, remembering the arrival whose way (cashier or triage) the service could not say yet. */
async function sendVisit(job:VisitJob){
 const r=await sendVisitJob(job);
 if(r.ok&&!r.had&&r.to===undefined&&job.pay==="SEND_TO_CASHIER"&&job.arrival)payAsked.set(job.arrival.id,Date.now());
 return r;
}
const payUnknown=(a:Arrival)=>payAwaited(a,payAsked.get(a.arrivalId));
/** While a row says "Checking payment" the day is read again every three seconds, so the answer shows as soon as billing has it. */
function usePayWatch(list:Arrival[],read:()=>Promise<void>){
 const waits=list.some(payUnknown),[,tick]=useState(0);
 useEffect(()=>{if(!waits)return;const id=setInterval(()=>{tick(n=>n+1);void read();},3000);return()=>clearInterval(id);},[waits,read]);
}
/**
 * The choices of one visit. The usual answers stand ready (the first consultation, a new problem, the cashier); the reason is the patient's own words
 * and is never filled in. `ticket`: the arrival that already exists; its reason was asked when it was made.
 */
function useVisitChoice(ctx:DeskCtx,ticket:Arrival|null){
 const lang=ctx.lang,t=PL(lang),points=pointsOf(ctx);
 const [pick,setPoint]=useState<string|null>(null),[why,setWhy]=useState(""),[type,setType]=useState<string>(VISIT_CODES[0]),[pay,setPay]=useState<string>(PAY_CODES[0]),[later,setLater]=useState("");
 // A ticket already made for a room that has no doctor moves to one that has; when none has, it stays and the note says so.
 const point=pick??(ticket?points.some(p=>p.pointId===ticket.pointId)?usualRoom(points,ticket.pointId)||ticket.pointId:ticket.pointId:usualPoint(points));
 // The reason is the answer to the point's first written question. Without such a question there is no place to keep it, so it is not asked for:
 // what a person types is never dropped in silence. While the questions could not be read it is asked, and nothing is sent until they are.
 const [questions,setQuestions]=useState<Question[]|null>(null),read=useRef<Question[]|null>(null);
 const wants=!ticket&&canSendVisit(ctx);
 const readQuestions=async()=>{const r=await call<{questions:Question[]}>("/questions");if(!r.ok||!Array.isArray(r.data?.questions))return null;read.current=r.data.questions;setQuestions(r.data.questions);return r.data.questions;};
 useEffect(()=>{if(wants)void readQuestions();},[wants]);
 const written=(all:Question[])=>all.filter(x=>x.active&&x.answerKind==="TEXT"&&(!x.pointId||x.pointId===point)).sort((a,b)=>a.position-b.position)[0];
 const asks=!ticket&&(questions===null||!!written(questions));
 /** What still stops the visit, in words; "" when it can be sent. Asked before anything is recorded. */
 async function problem():Promise<string>{
  if(!point)return t.chooseService;
  if(pay==="EMERGENCY_PAY_LATER"&&(type!=="EMERGENCY"||!later.trim()))return t.payLaterNeed;
  // The service refuses these signs ("fever > 39"). Said before anything is recorded.
  if(/[<>]/.test(why+later))return VISIT_WORD[lang].signs;
  if(ticket)return "";
  const all=read.current??await readQuestions();
  if(!all)return VISIT_WORD[lang].questions;
  return written(all)&&!why.trim()?VISIT_WORD[lang].needWhy:"";
 }
 /** The visit as one piece of work for this patient. */
 function job(patientId:string,name:string,phone:string,language:string):VisitJob{
  const q=read.current?written(read.current):undefined;
  return {patientId,pointId:point,type,pay,later:later.trim(),arrival:ticket?{id:ticket.arrivalId,revision:ticket.revision,number:ticket.queueNumber,pointId:ticket.pointId}:null,
   ticket:ticket?null:{commandId:uuidV4(),pointId:point,name:name.trim()||"—",...(arrivalPhone(phone)?{phone:arrivalPhone(phone)}:{}),language,...(q?{answers:[{questionId:q.questionId,value:why.trim()}]}:{})}};
 }
 const clear=()=>{setPoint(null);setWhy("");setType(VISIT_CODES[0]);setPay(PAY_CODES[0]);setLater("");};
 /** "Emergency: pay later" exists only for an emergency, so choosing it says the visit is one. */
 const choosePay=(x:string)=>{setPay(x);if(x==="EMERGENCY_PAY_LATER")setType("EMERGENCY");};
 return {point,setPoint,why,setWhy,type,setType,pay,choosePay,later,setLater,asks,problem,job,clear,ticket};
}
type VisitChoice=ReturnType<typeof useVisitChoice>;
/** The fields of a visit. A list with one entry is not asked; the reason for paying later shows only when that is chosen. */
function VisitFields({ctx,t,visit:v,patient,sex,wrong}:{ctx:DeskCtx;t:T;visit:VisitChoice;patient:string|null;/** What is wrong with the field of this id (rx-visit-point, rx-visit-why), shown under it. */wrong?:(id:string)=>string|undefined;/** The patient's recorded sex, when it is known here: a service for the other sex is said (R1). */sex?:string|null}){
 const lang=ctx.lang,points=pointsOf(ctx),{asks}=v,own=v.ticket&&!points.some(p=>p.pointId===v.ticket!.pointId)?v.ticket:null;
 const room=points.find(p=>p.pointId===v.point),named=room?[room.nameEn,room.nameFr,room.department]:own&&own.pointId===v.point?[own.pointNameEn,own.pointNameFr]:[];
 const wrongSex=serviceSexMismatch(sex,...named);
 const earlier=useEarlierVisits(patient),seen=earlier?.visits.find(x=>x.pointId===v.point)??null;
 return <>
  <div className="cx-fields">
   {(points.length+(own?1:0)>1||!v.point)&&<Field label={t.service+" *"} error={wrong?.("rx-visit-point")}><select id="rx-visit-point" className="in" value={v.point} aria-required="true" onChange={e=>v.setPoint(e.target.value)} data-reception-service-point>{!v.point&&<option value="">{t.choose}</option>}
    {own&&<option value={own.pointId}>{(lang==="fr"?own.pointNameFr:own.pointNameEn)||"—"}</option>}
    {points.map(p=><option key={p.pointId} value={p.pointId}>{roomLabel(p,lang)}</option>)}</select></Field>}
   <NeedPoint ctx={ctx}/><RoomNote rooms={points} chosen={v.point} lang={lang}/>
   {asks?<Field label={t.visitReason} error={wrong?.("rx-visit-why")}><input id="rx-visit-why" className="in" maxLength={200} value={v.why} onChange={e=>v.setWhy(e.target.value)} autoComplete="off" data-reception-visit-reason/></Field>:null}
   <Field label={t.visitType}><select className="in" value={v.type} onChange={e=>v.setType(e.target.value)} data-reception-visit-type>{VISIT_CODES.map((c,i)=><option key={c} value={c}>{t.visitTypes[i]}</option>)}</select></Field>
   <Field label={t.payment}><select className="in" value={v.pay} onChange={e=>v.choosePay(e.target.value)} data-reception-payment-intent>{PAY_CODES.map((c,i)=><option key={c} value={c}>{t.payments[i]}</option>)}</select></Field>
   {v.pay==="EMERGENCY_PAY_LATER"&&<Field label={t.payLater}><input className="in" maxLength={200} value={v.later} onChange={e=>v.setLater(e.target.value)} autoComplete="off" data-reception-pay-later/></Field>}
  </div>
  {wrongSex&&<div data-reception-sex-service=""><Note icon={TriangleAlert} tone="warn" role="alert">{String(sex).toLowerCase()==="male"?R_WORD[lang].forWomen:R_WORD[lang].forMen}</Note></div>}
  {!asks&&!v.ticket&&<p className="cx-note">{t.reasonAtTriage}</p>}
  {seen&&earlier&&v.type!=="EMERGENCY"&&<div data-reception-seen-before=""><Note icon={Clock}>{fill(t.seenBefore,{d:showTime(seen.endedAt),p:seen.paymentState?payWords(seen.paymentState,lang):t.payUnknown,n:String(earlier.followUpDays)})}
   {v.type!=="FOLLOW_UP"&&<> <button type="button" className="button-secondary" onClick={()=>v.setType("FOLLOW_UP")} data-reception-use-follow-up><Check aria-hidden="true"/><span>{t.useFollowUp}</span></button></>}</Note></div>}
  {/* REG-11: the recorded insurer, card number and dates, to compare with the card in hand. */}
  {v.pay==="INSURANCE_CHECKED"&&<DeskCover patient={patient} lang={lang}/>}
 </>;
}
const COVER_WORD={
 en:{title:"Record the insurance cover",insurer:"Insurer",policy:"Policy number",member:"Member number",from:"Valid from",to:"Valid until",save:"Record the cover",saved:"The cover is recorded.",
  need:"Choose the insurer and give the policy number, the member number and the first day of validity.",dates:"The last day of validity is before the first.",none:"No insurer is in use yet. The insurance desk opens insurers.",
  off:"The hospital has just stopped recording covers at this desk. Send the patient to the insurance desk with the card.",failed:"The cover was not recorded. Try again.",
  after:"Register the patient first: the cover is recorded on the patient's visit."},
 fr:{title:"Enregistrer la couverture d’assurance",insurer:"Assureur",policy:"Numéro de police",member:"Numéro d’adhérent",from:"Valable à partir du",to:"Valable jusqu’au",save:"Enregistrer la couverture",saved:"La couverture est enregistrée.",
  need:"Choisissez l’assureur et indiquez le numéro de police, le numéro d’adhérent et le premier jour de validité.",dates:"Le dernier jour de validité précède le premier.",none:"Aucun assureur n’est encore en service. Le bureau des assurances ouvre les assureurs.",
  off:"L’hôpital vient d’arrêter l’enregistrement des couvertures à ce guichet. Envoyez le patient au bureau des assurances avec sa carte.",failed:"La couverture n’a pas été enregistrée. Réessayez.",
  after:"Enregistrez d’abord le patient : la couverture s’enregistre sur la visite du patient."}};
/**
 * The cover of an insured patient at the desk. The hospital chooses who records it (setting reception_records_cover, off at the start): the insurance
 * desk, and this desk sends the patient there; or this desk, which then gets the insurer, the numbers and the dates to fill in. The service says which.
 */
function DeskCover({patient,lang}:{patient:string|null;lang:Lang}){
 const w=COVER_WORD[lang],may=useMayRead("coverDesk");
 const {state:desk}=useRead<{recording?:boolean;items?:{id:string;name:string}[]}>(may?"/api/insurance/proxy/coverage-desk":null);
 const [f,setF]=useState({payer:"",policy:"",member:"",from:facilityToday(),to:""}),[busy,setBusy]=useState(false),[said,setSaid]=useState<{ok:boolean;text:string}|null>(null),[round,setRound]=useState(0),[stopped,setStopped]=useState(false);
 const kept=useRef<{key:string;body:string}|null>(null);
 const on=!stopped&&desk.phase==="ready"&&desk.data.recording===true,insurers=on&&Array.isArray(desk.data.items)?desk.data.items:[];
 const set=(k:keyof typeof f)=>(x:string)=>{setF(o=>({...o,[k]:x}));setSaid(null);};
 async function save(){
  if(busy||!patient)return;
  if(!f.payer||!f.policy.trim()||!f.member.trim()||!f.from){setSaid({ok:false,text:w.need});return;}
  if(f.to&&f.to<f.from){setSaid({ok:false,text:w.dates});return;}
  const body={patientRef:patient.toLowerCase(),payerId:f.payer,policyRef:f.policy.trim(),memberRef:f.member.trim(),holderRef:null,coverageFrom:f.from,coverageTo:f.to||null,cardRef:null};
  // The same press again is the same command: one key for one filled form.
  const text=JSON.stringify(body),intent=kept.current?.body===text?kept.current:{key:newIntentKey(),body:text};kept.current=intent;
  setBusy(true);setSaid(null);
  const r=await postJson<unknown>("/api/insurance/proxy/coverage-create",body,intent.key);
  setBusy(false);
  if(r.ok){kept.current=null;setF(o=>({...o,policy:"",member:"",to:""}));setRound(n=>n+1);setSaid({ok:true,text:w.saved});return;}
  if(r.error==="reception_cover_off"){setStopped(true);return;}
  setSaid({ok:false,text:w.failed});
 }
 return <>
  {patient&&<RecordedCover key={round} patientId={patient} lang={lang}/>}
  {on?<div data-reception-cover-form="">
   {!patient?<p className="cx-note" role="note">{w.after}</p>:insurers.length===0?<p className="cx-note" role="note">{w.none}</p>:<>
    <div className="cx-fields" role="group" aria-label={w.title}>
     <Field label={w.insurer+" *"}><select className="in" value={f.payer} aria-required="true" onChange={e=>set("payer")(e.target.value)} data-reception-cover-insurer><option value="">—</option>{insurers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
     <Field label={w.policy+" *"}><input className="in" maxLength={80} value={f.policy} aria-required="true" autoComplete="off" onChange={e=>set("policy")(e.target.value)} data-reception-cover-policy/></Field>
     <Field label={w.member+" *"}><input className="in" maxLength={80} value={f.member} aria-required="true" autoComplete="off" onChange={e=>set("member")(e.target.value)} data-reception-cover-member/></Field>
     <Field label={w.from+" *"}><DateInput className="in" type="date" value={f.from} aria-required="true" onChange={e=>set("from")(e.target.value)} data-reception-cover-from/></Field>
     <Field label={w.to}><DateInput className="in" type="date" value={f.to} onChange={e=>set("to")(e.target.value)} data-reception-cover-to/></Field>
    </div>
    <button type="button" className="button-secondary" disabled={busy} onClick={()=>void save()} data-reception-cover-save><Check aria-hidden="true"/><span>{w.save}</span></button>
    {said&&<p className="cx-note" role={said.ok?"status":"alert"} data-reception-cover-said={said.ok?"saved":"problem"}>{said.text}</p>}
   </>}</div>
  :<p className="cx-note" role="note" data-reception-insurance-desk>{stopped?w.off:lang==="fr"?"L’assureur, le numéro de carte et la date d’expiration sont enregistrés par le bureau des assurances. Envoyez-y le patient avec sa carte.":"The insurance desk records the insurer, the card number and the expiry date. Send the patient there with the card."}</p>}
 </>;
}
/** Today's visit of a patient whose record is known: the usual answers stand ready and one press sends them on. */
function VisitToday({ctx,t,patient,name="",phone="",onDone,onClose}:{ctx:DeskCtx;t:T;patient:string;name?:string;phone?:string;onDone:(said:string)=>void;onClose?:()=>void}){
 // An appointment of today that already names this patient is their arrival: no second one is made.
 const booked=arrivalsOf(ctx.day).find(a=>a.state==="AWAITING_IDENTITY"&&a.appointmentPatientId===patient)??null;
 const lang=ctx.lang,w=VISIT_WORD[lang],visit=useVisitChoice(ctx,booked);
 const [who,setWho]=useState({name,phone}),[sex,setSex]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),kept=useRef<{key:string;job:VisitJob}|null>(null);
 // A registered patient comes by the record id alone: the name is read from the registry and never travels in the address. The recorded sex is read too (R1).
 useEffect(()=>{let live=true;void readMatch(patient).then(m=>{if(!live)return;setSex(m.sex);if(!name)setWho({name:m.name??"",phone:m.phone??""});});return()=>{live=false;};},[patient,name]);
 const open=openTicket(ctx,patient);
 async function send(){
  if(busy)return;setBusy(true);setError("");
  try{
   const at=openTicket(ctx,patient,visit.point);
   if(at){onDone(fill(t.hadTicket,{n:ticketNo(at.queueNumber)}));return;}
   const stop=await visit.problem();if(stop){setError(stop);return;}
   // The arrival keeps its command until it is answered; the type and the payment may still be changed before the second step.
   const fresh=visit.job(patient,who.name,who.phone,lang),key=JSON.stringify([fresh.ticket?.pointId,fresh.ticket?.name,fresh.ticket?.answers]);
   if(kept.current&&(kept.current.job.arrival||kept.current.key===key)){const j=kept.current.job;j.pointId=fresh.pointId;j.type=fresh.type;j.pay=fresh.pay;j.later=fresh.later;}else kept.current={key,job:fresh};
   const r=await sendVisit(kept.current.job);
   if(!r.ok){setError(refusal(t,r.reply));return;}
   kept.current=null;markSaved();forgetHalfDone();const text=r.had?fill(t.hadTicket,{n:ticketNo(r.number)}):sentLine(lang,who.name,fresh.pay,r.number,r.to);await ctx.read();onDone(text);
  }finally{setBusy(false);}
 }
 return <Card data="visit-today"><h2>{w.title}{who.name?" · "+who.name:""}</h2>
  {open&&<Note icon={Clock}>{fill(t.hadTicket,{n:ticketNo(open.queueNumber)})}</Note>}
  <Note>{t.askId}</Note>
  <VisitFields ctx={ctx} t={t} visit={visit} patient={patient} sex={sex}/>
  {error&&<p className="cx-note urg" role="alert">{error}</p>}
  <Row end>{onClose&&<button type="button" className="button-secondary" onClick={onClose}><X aria-hidden="true"/><span>{t.cancel}</span></button>}
   <button type="button" className="button-primary" disabled={busy} aria-busy={busy||undefined} onClick={()=>void send()} data-reception-send-queue><Send aria-hidden="true"/><span>{t.sendQueue}</span></button></Row></Card>;
}
const PASS_WORD={
 en:{title:"Visitor pass",give:"Give the pass",name:"Visitor name",phone:"Phone",going:"Going to",hours:"Valid for (hours)",hoursHint:(n:number)=>"Write 1 to "+n+" hours.",blocked:"This person is on the list of people not allowed in. Send them to the gate.",check:"Check the name, the phone and the hours.",
  failed:"Not saved. Check the network and try again.",denied:"Your job does not include this step."},
 fr:{title:"Laissez-passer visiteur",give:"Délivrer le laissez-passer",name:"Nom du visiteur",phone:"Téléphone",going:"Se rend à",hours:"Valable pendant (heures)",hoursHint:(n:number)=>"Écrivez de 1 à "+n+" heures.",blocked:"Cette personne est sur la liste des entrées interdites. Orientez-la vers le poste de garde.",check:"Vérifiez le nom, le téléphone et les heures.",
  failed:"Non enregistré. Vérifiez le réseau et réessayez.",denied:"Votre fonction ne permet pas cette étape."}} as const;
/** A pass for a visitor, given at the desk and shown at the gate. The longest visit is the hospital's setting; it comes with the list of passes. */
function VisitorPassForm({t,lang,onGiven,onClose}:{t:T;lang:Lang;onGiven:(p:Pass)=>void;onClose:()=>void}){
 const w=PASS_WORD[lang],[v,setV]=useState({name:"",phone:"",going:"",hours:""}),[longest,setLongest]=useState(24),[busy,setBusy]=useState(false),[error,setError]=useState(""),[bad,setBad]=useState("");
 const writing:Writing=useRef<Writing["current"]>(null),set=(k:keyof typeof v)=>(x:string)=>{setV(s=>({...s,[k]:x}));setError("");setBad("");};
 useEffect(()=>{let live=true;void hrCall<{maxHours?:number}>("GET","visitors/passes").then(r=>{const n=r.ok?Number(r.data?.maxHours):0;if(live&&n>=1){setLongest(n);setV(s=>({...s,hours:s.hours||String(Math.min(4,n))}));}});return()=>{live=false;};},[]);
 async function give(){
  const hours=Number(v.hours);
  if(!v.name.trim()){setBad("name");setError(w.check);return;}
  if(!Number.isInteger(hours)||hours<1||hours>longest){setBad("hours");setError(w.hoursHint(longest));return;}
  setBusy(true);setError("");setBad("");
  const r=await givePass({name:v.name.trim(),phone:v.phone.trim(),going:v.going.trim(),hours:v.hours},writing);
  setBusy(false);
  if(!r.ok){const c=r.failure.code;setError(c==="visitor_blocked"?w.blocked:c==="invalid_visitor"?w.check:r.failure.kind==="forbidden"?w.denied:w.failed);return;}
  markSaved();onGiven(r.pass);
 }
 return <Card data="visitor-pass"><FormCard title={w.title} data="visitor-pass" error={error&&<p className="cx-note urg" role="alert" data-reception-form-error="">{error}</p>} actions={<><button type="button" className="button-secondary" onClick={onClose}><X aria-hidden="true"/><span>{t.cancel}</span></button>
   <button type="button" className="button-primary" disabled={busy} aria-busy={busy||undefined} onClick={()=>void give()} data-reception-give-pass><Check aria-hidden="true"/><span>{w.give}</span></button></>}>
  <Field label={w.name+" *"} error={bad==="name"?WRONG_WORD[lang].fill:undefined}><input className="in" value={v.name} maxLength={120} autoComplete="off" onChange={e=>set("name")(e.target.value)}/></Field>
  <Field label={w.phone}><PhoneInput className="in" lang={lang} value={v.phone} maxLength={30} onValueChange={set("phone")}/></Field>
  <Field label={w.going}><input className="in" value={v.going} maxLength={120} autoComplete="off" onChange={e=>set("going")(e.target.value)}/></Field>
  <Field label={w.hours+" *"} error={bad==="hours"?w.hoursHint(longest):undefined}><input className="in" type="number" min={1} max={longest} value={v.hours} onChange={e=>set("hours")(e.target.value)}/></Field>
 </FormCard></Card>;
}
function ArrivalCharts({ctx}:{ctx:DeskCtx}){return grid(<div key="h">{ctx.charts.byHour}</div>,<div key="w">{ctx.charts.byHow}</div>);}
/** Everybody who arrived today, with the queue actions of the desk. The emergency mark is a hospital setting, on by default. */
function ArrivalsPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const {emergencyMark}=useReceptionSettings();   // m01.reception.emergencyMark: shown by default, a patient-safety cue
 const list=useLinkedNames(arrivalsOf(ctx.day),ctx),lang=ctx.lang,q=useQueueDesk(ctx,t);
 const canRegister=ctx.day.kind==="ready"&&ctx.day.day.canRegister;
 // A visitor pass is the HR service's: the button shows only to who is known to hold that right. The pass just given opens as a paper.
 const mayPass=useCapabilities("hr",["m24:visitor_issue"]).can("m24:visitor_issue")===true,[visitor,setVisitor]=useState(false),[pass,setPass]=useState<Pass|null>(null);
 const [walk,setWalk]=useState(ctx.params.get("walkin")==="1"),[removing,setRemoving]=useState<Arrival|null>(null),[sel,setSel]=useState<string|null>(null);
 const cols:Col<Arrival>[]=[
  {t:t.number,f:a=><b>{ticketNo(a.queueNumber)}</b>,sort:a=>String(a.queueNumber).padStart(6,"0")},
  {t:t.person,f:a=><Who name={a.declaredName||"—"} sub={[a.patientId?recordNumber(a.patientId):"",reason(a,lang)].filter(Boolean).join(" · ")}/>,sort:a=>a.declaredName??""},
  {t:t.cameBy,f:a=>t[a.channel]??a.channel,sort:a=>a.channel},
  {t:t.arrived,f:a=><>{time(a.recordedAt)}{ctx.day.kind==="ready"&&earlierDay(a,ctx.day.day,lang)&&<> <Pill tone="warn">{earlierDay(a,ctx.day.day,lang)}</Pill></>}</>,sort:a=>a.recordedAt},
  {t:t.state,f:a=><>{a.admission==="HOLD_EXPIRED"&&!a.queueState?<Pill tone="warn">{t.holdExpired}</Pill>:payUnknown(a)?<span role="status" data-reception-pay-unknown=""><Pill tone="warn">{R_WORD[lang].payCheck}</Pill></span>:<span data-reception-stage={shownStep(a,q.entries)} data-reception-stage-gone-in={shownStep(a,q.entries)==="seen"?"":undefined}><Pill tone={toneOf(shownStep(a,q.entries))}>{t[shownStep(a,q.entries)]}</Pill></span>}{emergencyMark&&a.visitType==="EMERGENCY"&&<> <Pill tone="crit">{t.visitTypes[2]}</Pill></>}</>},
  {t:t.action,f:a=><ArrivalActions a={a} ctx={ctx} t={t} q={q} onRemove={x=>{setRemoving(x);setWalk(false);}}/>}];
 usePayWatch(list,ctx.read);
 // "G-012 joined the triage queue" or "Sent to cashier", left by Confirm identity.
 const say=q.setSaid;
 useEffect(()=>{if(saidNext){say(saidNext);saidNext="";}},[say]);
 const todo=list.filter(a=>["toConfirm","atCashier"].includes(stepOf(a))).length;
 // As drawn, a day that cannot be shown replaces the whole page by its one card; the page name stays for screen readers.
 if(ctx.day.kind!=="ready")return <><h1 className="visually-hidden">{t.arrivals}</h1><DayProblem ctx={ctx} t={t}/><Said text={q.said}/></>;
 return <>
  <Head icon={UserCheck} title={t.arrivals} sub={`${todo} ${t.arrivalsSub}`}
   acts={<><button type="button" className="button-primary" disabled={!canRegister} title={canRegister?undefined:t.denied} onClick={()=>{setWalk(true);setRemoving(null);setVisitor(false);}} data-reception-walk-in><UserPlus aria-hidden="true"/><span>{t.walkIn}</span></button>
    <SheetButton label={t.printRegister} make={registerSheet(todaysArrivals(ctx.day),q.entries,ctx.day)} lang={ctx.lang} doc="register"/>
    {mayPass&&<button type="button" className="button-secondary" aria-expanded={visitor} onClick={()=>{setVisitor(x=>!x);setWalk(false);setRemoving(null);}} data-reception-visitor-pass><TicketCheck aria-hidden="true"/><span>{PASS_WORD[lang].title}</span></button>}</>}/>
  {visitor&&<VisitorPassForm t={t} lang={lang} onClose={()=>setVisitor(false)} onGiven={p=>{setVisitor(false);setPass(p);}}/>}
  {pass&&<SheetDialog make={passSheet(pass)} lang={lang} paper="80mm" onClose={()=>setPass(null)}/>}
  {/* A known patient ("Check in today", or a record just saved): one card, one press. */}
  {walk&&canSendVisit(ctx)&&ctx.params.get("patient")?<VisitToday ctx={ctx} t={t} patient={ctx.params.get("patient")!} onClose={()=>ctx.go(deskHref("arrivals"))} onDone={text=>{saidNext=text;ctx.go(deskHref("arrivals"));}}/>
  :walk&&canRegister&&<WalkInForm ctx={ctx} t={t} onDone={(id,note)=>{setWalk(false);if(note)say(note);const known=ctx.params.get("patient");if(id)ctx.go(deskHref("identify","arrival="+encodeURIComponent(id)+(known?"&patient="+encodeURIComponent(known):"")));
   // The patient this form was opened for leaves the address, so the next walk-in never starts on that person.
   else if(ctx.params.get("patient"))ctx.go(deskHref("arrivals"));}}/>}
  {removing&&<RemoveForm a={removing} ctx={ctx} t={t} q={q} onDone={()=>setRemoving(null)}/>}
  {q.error&&!removing&&<p className="cx-note urg" role="alert">{q.error}</p>}
  <List rows={[...list].sort((a,b)=>a.queueNumber-b.queueNumber)} cols={cols} rowKey={a=>a.arrivalId} urgent={a=>emergencyMark&&a.visitType==="EMERGENCY"} lang={lang} empty={t.noArrivals} data="arrivals"
     chips={STEPS.map(s=>[s,t[s]] as [string,string])} chipOf={a=>shownStep(a,q.entries)} search={a=>[ticketNo(a.queueNumber),a.declaredName,saidName(a),reason(a,lang),a.declaredPhone].join(" ")}
     sel={sel} onSel={setSel} panel={a=><ArrivalPanel a={a} ctx={ctx} t={t} q={q} onRemove={x=>{setRemoving(x);setWalk(false);}}/>}/>
  <ArrivalCharts ctx={ctx}/>
  <Said text={q.said}/>
 </>;
}

/* ---------------- Confirm identity (Arrivals, one ticket) ---------------- */
type Match={patientId:string;name:string|null;dob:string|null;sex:string|null;status:string|null;phone:string|null;
 /* The estimated age when the date of birth is not known. */ age?:number|null};
type PageItem={patientId:string;identityStatus:string|null;revision:number;registeredAt:string;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;administrativeSex:string|null;phone?:string|null};
/**
 * The Patients list on open: the newest records of this facility from the registry page read
 * (GET /api/registry/proxy/page?order=recent&limit=25, nextCursor passed back as after for more). Phone and Health ID are not in this read.
 * status: only the records of that identity status (the chosen chip); empty reads them all. An answer for an earlier choice is dropped.
 */
function useRecent(status=""){
 const [rows,setRows]=useState<Match[]|"loading"|"failed">("loading"),[next,setNext]=useState<string|null>(null),[busy,setBusy]=useState(false);
 const latest=useRef(0);
 const load=useCallback(async(after:string|null)=>{
  const mine=++latest.current;setBusy(true);
  try{
   const q=new URLSearchParams({order:"recent",limit:"25"});if(after)q.set("after",after);if(status)q.set("status",status);
   const r=await getJson<{items?:PageItem[];nextCursor?:string|null}>("/api/registry/proxy/page?"+q.toString());
   if(mine!==latest.current)return;
   const items=r.ok&&Array.isArray(r.data?.items)?r.data.items:null;
   if(!r.ok||!items){if(!after)setRows("failed");return;}
   const m:Match[]=items.map(i=>({patientId:i.patientId,name:i.legalName,dob:i.dateOfBirth,sex:i.administrativeSex,status:i.identityStatus,phone:i.phone??null,age:i.estimatedAgeYears}));
   setRows(old=>after&&Array.isArray(old)?[...old,...m.filter(x=>!old.some(o=>o.patientId===x.patientId))]:m);
   setNext(r.data.nextCursor??null);
  }finally{if(mine===latest.current)setBusy(false);}
 },[status]);
 useEffect(()=>{void load(null);},[load]);
 return {rows,next,busy,more:()=>{if(next)void load(next);}};
}
const PHONE=/phone|mobile|t[eé]l/i,KIN=/kin|proche|next|emergency|urgence|guardian|tuteur/i;
/** The patient's phone: the newest contact whose approved type reads as a phone and not as a next of kin (the registry lists the oldest first). */
export function phoneOf(items:AttributeItem[]|null):string|null{
 const own=items?.filter(i=>i.kind==="CONTACT"&&!KIN.test(i.code??""))??[],c=own.filter(i=>PHONE.test(i.code??"")).at(-1)??own.at(-1);
 return c?.fields.value??null;
}
async function readMatch(id:string,status?:string|null):Promise<Match>{
 const [d,attr]=await Promise.all([bff<{legalName:string|null;dateOfBirth:string|null;estimatedAgeYears?:number|null;administrativeSex?:string|null;identityStatus?:string}>("registry","GET","read/"+id),
  bff<{items:AttributeItem[]}>("registry","GET","attributes/"+id)]);
 return {patientId:id,name:d.ok?d.data.legalName:null,dob:d.ok?d.data.dateOfBirth:null,age:d.ok?d.data.estimatedAgeYears??null:null,sex:d.ok?d.data.administrativeSex??null:null,
  status:(d.ok?d.data.identityStatus:null)??status??null,phone:attr.ok&&Array.isArray(attr.data?.items)?phoneOf(attr.data.items):null};
}
/** The most records the registry answers to one search (its contract). */
const SEARCH_MAX=20;
/** refused: told the reason when the service does not answer the search (rate_limited: this person asked too often in one minute). */
async function postSearch(body:Record<string,string>,refused?:(error:string)=>void):Promise<Match[]|null>{
 const r=await bff<{items:{patientId:string;identityStatus?:string}[]}>("registry","POST","search",{body});
 if(!r.ok||!Array.isArray(r.data?.items)){refused?.(r.ok?"invalid_response":r.error);return null;}
 return Promise.all(r.data.items.slice(0,25).map(h=>readMatch(h.patientId,h.identityStatus)));
}
async function searchRegistry(name:string,dob?:string,refused?:(error:string)=>void):Promise<Match[]|null>{
 return postSearch(dob&&/^\d{4}-\d{2}-\d{2}$/.test(dob)?{legalName:name,dateOfBirth:dob}:{legalName:name},refused);
}
/**
 * The Patients page search, by the words typed: a name (the keyed name index), a phone number (the
 * sealed CONTACT attributes, compared by digits), the short record reference printed on paper (the
 * first block of the reference), or a whole reference. One server search mode per query; the server
 * keeps the patient:search capability, the rate limit and the audit for every mode.
 */
async function searchPatients(raw:string):Promise<Match[]|null>{
 const words=raw.trim().replace(/\s+/g," ");
 // The hospital patient number (SPH-0000123, also 123); digits that are nobody's number may be an earlier paper file.
 const numbered=patientNumberSearch(words);
 if(numbered){const found=await postSearch(numbered);return found&&!found.length?postSearch({fileNumber:words}):found;}
 if(/^[0-9a-fA-F]{8}$/.test(words))return postSearch({recordPrefix:words.toLowerCase()});
 // A date of birth (day/month/year), alone or after a name. The service must answer it: a date it cannot search says so, never "No patient found".
 const born=/^(.*?)\s*(\d{2}\/\d{2}\/\d{4})$/.exec(words),iso=born?isoOf(born[2]):null;
 if(born&&iso&&!born[1])return postSearch({dateOfBirth:iso});
 if(born&&iso&&!/\d/.test(born[1]))return searchRegistry(born[1],iso);
 const q=classifyQuery(words);
 if(q.kind==="reference")return [await readMatch(q.patientId)];
 // A number may be a phone or the number of the earlier paper file ("1234/19"): the phone is looked for first.
 if(q.kind==="phone"){const found=await postSearch({phone:q.phone});return found&&!found.length?postSearch({fileNumber:words}):found;}
 if(q.kind==="name")return searchRegistry(q.legalName);
 if(q.kind==="short"&&/\d/.test(words)&&words.length>=2&&words.length<=60)return postSearch({fileNumber:words});
 return [];
}
/** The patient's finished consultations recent enough for a follow-up (V1340). Not read: nothing is proposed and the desk chooses as before. */
type Earlier={followUpDays:number;visits:{pointId:string;endedAt:string;paymentState:string|null}[]};
function useEarlierVisits(patient:string|null):Earlier|null{
 const [read,setRead]=useState<{patient:string;data:Earlier}|null>(null);
 useEffect(()=>{if(!patient)return;let live=true;
  void fetch("/api/clinical/triage/consultation/queue/earlier-visits/"+patient.toLowerCase(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(r=>r.ok?r.json():null).catch(()=>null).then((v:Earlier|null)=>{if(live&&v&&Array.isArray(v.visits))setRead({patient,data:v});});
  return()=>{live=false;};},[patient]);
 return read&&read.patient===patient?read.data:null;
}
const dmy=(iso:string|null)=>iso&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.split("-").reverse().join("/"):iso||"—";
function IdentifyPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const lang=ctx.lang,arrivalId=ctx.params.get("arrival");
 const a=arrivalsOf(ctx.day).find(x=>x.arrivalId===arrivalId)??null;
 const [matches,setMatches]=useState<Match[]|null|"loading"|"failed">(null);
 const [linked,setLinked]=useState<string|null>(ctx.params.get("patient")),[other,setOther]=useState(false),[picked,setPicked]=useState("");
 // Step 2 as drawn (V521), with the usual answers ready: a new problem, sent to the cashier.
 const visit=useVisitChoice(ctx,a),paymentIntent=visit.pay;
 // An appointment, or a patient chosen on the page before, already says whose arrival this is: nobody is searched for and one press sends.
 const known=ctx.params.get("patient")??a?.appointmentPatientId??null,settled=!!linked&&linked===known,took=useRef(!!linked);
 useEffect(()=>{if(known&&!took.current){took.current=true;setLinked(known);}},[known]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState(false),[went,setWent]=useState<"cashier"|"triage"|undefined>();
 const name=a?.declaredName?.trim()??"",phone=a?.declaredPhone?.trim()??"";
 // As drawn: records with the same name or the same phone number, each once, never a merged record.
 useEffect(()=>{let live=true;
  if(settled||name.length<2&&!phone){setMatches([]);return;}
  setMatches("loading");
  void Promise.all([name.length<2?[]:searchRegistry(name),phone?searchPatients(phone):[]]).then(([byName,byPhone])=>{
   if(!live)return;
   // One search refused or failed: the other's records are shown; "could not be read" only when nothing was found by the one that answered.
   const found=[...(byName??[]),...(byPhone??[])].filter((m,i,all)=>m.status?.toUpperCase()!=="MERGED"&&all.findIndex(x=>x.patientId===m.patientId)===i);
   setMatches(!found.length&&(byName===null||byPhone===null)?"failed":found);});
  return()=>{live=false;};},[name,phone,settled]);
 // A patient chosen elsewhere (registered just now, or found by other details) is shown in the list as its own row.
 useEffect(()=>{if(!linked||!Array.isArray(matches)||matches.some(m=>m.patientId===linked))return;let live=true;
  void readMatch(linked).then(m=>{if(live)setMatches(x=>Array.isArray(x)?[m,...x]:[m]);});return()=>{live=false;};},[linked,matches]);
 const back=<Go href={deskHref("arrivals")} icon={ArrowLeft}>{t.back}</Go>;
 if(ctx.day.kind!=="ready")return <><h1 className="visually-hidden">{t.identify}</h1><DayProblem ctx={ctx} t={t}/></>;
 if(!a||(a.state!=="AWAITING_IDENTITY"&&!done))return <><Head icon={UserCheck} title={t.identify} sub={t.gone} acts={back}/><Card><Empty icon={CircleCheck} title={t.gone}/></Card></>;
 const arrival=a;
 /** Confirms who the patient is and how the visit is paid. Paying later is accepted only for an emergency, with a reason. */
 async function send(){
  if(!linked)return;
  const stop=await visit.problem();if(stop){setError(stop);return;}
  setBusy(true);setError("");
  const r=await sendVisit(visit.job(linked,"","",lang));
  setBusy(false);
  if(r.ok){
   markSaved();forgetHalfDone();setDone(true);setWent(r.to);await ctx.read();
   // Back to Arrivals, which says where the person went (drawn).
   saidNext=toCashier(paymentIntent,r.to)?t.sentCashier:fill(t.joinedQueue,{n:ticketNo(arrival.queueNumber)});
   ctx.go(deskHref("arrivals"));return;
  }
  setError(refusal(t,r.reply));if(r.reply.error==="stale_revision"||r.reply.error==="state_conflict")await ctx.read();
 }
 /** The patient went away before being identified: the arrival is cancelled with that reason. */
 async function left(){
  setBusy(true);setError("");
  const r=await call("/"+arrival.arrivalId+"/cancel",{expectedRevision:arrival.revision,reason:t.patientLeft});
  setBusy(false);
  if(r.ok){forgetHalfDone();await ctx.read();ctx.go(deskHref("arrivals"));return;}
  setError(refusal(t,r));
 }
 const register=deskHref("register","arrival="+encodeURIComponent(arrival.arrivalId));
 return <UnsavedScope lang={ctx.lang}><div data-reception-identify-page>
  <Head icon={UserCheck} title={t.identify} sub={`${[ticketNo(arrival.queueNumber),arrival.declaredName||"—",t.arrivedBy].join(" · ")} ${time(arrival.recordedAt)} ${t.by} ${t[arrival.channel]??arrival.channel}`} acts={back}/>
  {/* What the registration that led here said: it stays until closed. */}
  <SavedNotice arrival={arrival.arrivalId} lang={lang}/>
  <Card data="identify-1">
   <h2>{t.step1}</h2>
   <Note>{t.askId}</Note>
   {matches==="loading"||linked&&Array.isArray(matches)&&!matches.length?<p className="g" role="status">{t.searching}</p>
    :matches==="failed"?<p className="g" role="status">{t.searchFailed}</p>
    :matches&&matches.length?<div className="cx-tbwrap"><table className="list-rows cx-tb"><thead><tr><th scope="col">{t.record}</th><th scope="col">{t.born}</th><th scope="col">{t.phone}</th><th scope="col">{t.action}</th></tr></thead>
     <tbody>{matches.map(m=><tr key={m.patientId}><td data-label={t.record}><Who name={m.name||"—"} sub={[recordNumber(m.patientId),sexShort(m.sex,lang)].filter(Boolean).join(" · ")}/></td>
      <td data-label={t.born}>{m.dob?dmy(m.dob):m.age!=null?fill(t.estAge,{n:String(m.age)}):"—"}</td><td data-label={t.phone}>{m.phone||"—"}</td>
      <td data-label={t.action}>{linked===m.patientId?<><Pill tone="ok">{t.linked}</Pill>{!done&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>{setLinked(null);setPicked("");setError("");}} data-reception-unlink><RotateCcw aria-hidden="true"/><span>{t.changeLink}</span></button>}</>:<button type="button" className="button-primary" disabled={busy||done} onClick={()=>{setLinked(m.patientId);setError("");}} data-reception-same><Check aria-hidden="true"/><span>{t.same}</span></button>}</td></tr>)}</tbody></table>{matches.length>=SEARCH_MAX&&<Note>{t.searchCut}</Note>}</div>
    :<Note icon={UserRoundSearch} tone="warn">{t.noMatch}</Note>}
   {!linked&&<Row><Go href={register} icon={UserPlus}>{t.newPatient}</Go>
    <button type="button" className="button-secondary" aria-expanded={other} onClick={()=>setOther(!other)}><Search aria-hidden="true"/><span>{t.other}</span></button></Row>}
   {!linked&&other&&<div className="rc-id-other"><PatientPicker id={"rx-identify-"+arrival.arrivalId} lang={lang} label={t.other} value={picked} onChange={v=>{setPicked(v);if(v)setLinked(v);}}/></div>}
  </Card>
  {linked&&<Card data="identify-2">
   <h2>{t.step2}</h2>
   <Note icon={Check} tone="ok" role="status">{t.record} {recordNumber(linked)}</Note>
   {done?<Note icon={CircleCheck} tone="ok" role="status">{toCashier(paymentIntent,went)?t.sentCashier:t.joined}</Note>:<>
    <VisitFields ctx={ctx} t={t} visit={visit} patient={linked} sex={Array.isArray(matches)?matches.find(m=>m.patientId===linked)?.sex:null}/>
    <Row end><button type="button" className="button-secondary" disabled={busy} onClick={()=>void left()}><X aria-hidden="true"/><span>{t.patientLeft}</span></button>
     <button type="button" className="button-primary" disabled={busy} onClick={()=>void send()} data-reception-send-queue><Send aria-hidden="true"/><span>{t.sendQueue}</span></button></Row></>}
  </Card>}
  {error&&<p className="cx-note urg" role="alert">{error}</p>}
 </div></UnsavedScope>;
}

/* ---------------- Register patient (the drawn three cards) ---------------- */
/* "" is the drawn "Choose": refused at save. The ID document starts empty (owner, 22 December 2026: the type must be chosen); "NONE" is "No document presented". */
type Reg={fn:string;gn:string;al:string;bk:""|"KNOWN"|"ESTIMATED_AGE"|"UNKNOWN";dob:string;age:string;sex:""|"female"|"male";lg:""|"en"|"fr";ph:string;addr:string;kin:string;rel:string;kph:string;old:string;idt:string;idn:string;iss:string;cs:string;notSame:boolean;/** The mother's or father's record here (REG-16). */parent:string};
const REG0:Reg={fn:"",gn:"",al:"",bk:"KNOWN",dob:"",age:"",sex:"",lg:"fr",ph:"",addr:"",kin:"",rel:"",kph:"",old:"",idt:"",idn:"",iss:"",cs:"",notSame:false,parent:""};
/**
 * What a registration said ("Patient saved: ..." and any detail that was not kept), left for the Confirm identity page it opens.
 * In memory only and tied to that arrival, so it never shows on another ticket.
 */
let savedNotice:{arrival:string;text:string}|null=null;
export function SavedNotice({arrival,lang}:{arrival:string;lang:Lang}){
 const [text,setText]=useState("");
 useEffect(()=>{setText(savedNotice?.arrival===arrival?savedNotice.text:"");},[arrival]);
 if(!text)return null;
 return <><Note icon={CircleCheck} tone="ok" role="status">{text}</Note>
  <Row end><button type="button" className="button-secondary" onClick={()=>{savedNotice=null;setText("");}} data-reception-saved-dismiss><X aria-hidden="true"/><span>{workflowText(lang).close}</span></button></Row></>;
}
/** "12/03/1992" to "1992-03-12", or null when it is not a real past date. */
export function isoOf(dmyText:string,today=facilityToday()):string|null{
 const m=/^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/((?:19|20)\d\d)$/.exec(dmyText.trim());if(!m)return null;
 const iso=`${m[3]}-${m[2]}-${m[1]}`,d=new Date(iso+"T00:00:00Z");
 return d.toISOString().slice(0,10)===iso&&iso<=today?iso:null;
}
/** The next of kin as one contact, "name (relationship) · phone"; whichever part was given is kept. */
export function kinContact(name:string,relation:string,phone:string):string{
 const n=name.trim(),r=relation.trim();
 return [n&&r?n+" ("+r+")":n||r,phone.trim()].filter(Boolean).join(" · ");
}
/** The identifier kept for the number of the hospital's earlier paper file; it is not an identity document. */
const OLD_FILE="OLD_FILE_NUMBER";
/** The link between a child's record and the parent's (REG-16): brothers and sisters are then found together. */
const PARENT_WORD={
 en:{label:"Mother's or father's record here, if any",link:"Link the parent's record",PARENT:"Parent",CHILD:"Child",SIBLING:"Brother or sister",family:"Family records",save:"Save the link",cancel:"Cancel",failed:"The link was not saved: ",unread:"The family records could not be read."},
 fr:{label:"Dossier de la mère ou du père ici, s’il existe",link:"Lier le dossier du parent",PARENT:"Parent",CHILD:"Enfant",SIBLING:"Frère ou sœur",family:"Dossiers de la famille",save:"Enregistrer le lien",cancel:"Annuler",failed:"Le lien n’a pas été enregistré : ",unread:"Les dossiers de la famille n’ont pas pu être lus."}} as const;
/** The linked records of one patient, each opening its own page, and the way to link the parent's record afterwards. */
function FamilyRecords({patientId,family,lang,onLinked}:{patientId:string;family:FamilyRecord[]|undefined;lang:Lang;onLinked:()=>void}){
 const w=PARENT_WORD[lang],[open,setOpen]=useState(false),[parent,setParent]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const names=usePatientNames((family??[]).map(f=>f.patientId)),command=useRef<{key:string;id:string}|null>(null);
 const save=async()=>{
  if(!parent||busy)return;
  // The same choice keeps its command, so a retry after a lost answer links once.
  if(command.current?.key!==parent)command.current={key:parent,id:uuidV4()};
  setBusy(true);setError("");
  const r=await bff("registry","POST","attributes/"+patientId,{body:{commandId:command.current.id,kind:"PARENT",value:parent}});
  setBusy(false);
  if(!r.ok){setError(refusedMessage(w.failed,r.error,lang));return;}
  command.current=null;setOpen(false);setParent("");onLinked();
 };
 return <div data-reception-family="">
  {!family?<p className="g">{w.unread}</p>:family.length>0&&<><h3>{w.family}</h3><ul>{family.map(f=><li key={f.relation+f.patientId}>{w[f.relation]+" : "}<Go href={deskHref("patients","patient="+encodeURIComponent(f.patientId))} icon={UsersRound}>{names(f.patientId)||recordNumber(f.patientId)}</Go></li>)}</ul></>}
  <Row><button type="button" className="button-secondary" aria-expanded={open} onClick={()=>setOpen(o=>!o)}><Baby aria-hidden="true"/><span>{w.link}</span></button></Row>
  {open&&<><PatientPicker id="rx-parent-link" lang={lang} label={w.label} value={parent} onChange={setParent}/>
   {error&&<p className="cx-note urg" role="alert">{error}</p>}
   <Row><button type="button" className="button-primary" disabled={!parent||busy} aria-busy={busy||undefined} onClick={()=>void save()}><Check aria-hidden="true"/><span>{w.save}</span></button>
    <button type="button" className="button-secondary" onClick={()=>{setOpen(false);setParent("");setError("");}}><X aria-hidden="true"/><span>{w.cancel}</span></button></Row></>}
 </div>;
}
type ConsentDue={key:string;request:{route:string;body:Record<string,string|number>}};
/** A patient who is registered, and what is still to be recorded for them. */
/** One detail of the record still to keep. `refused`: the service said no, so its text can be corrected before it is sent again. */
type RestPart={label:string;body:Record<string,string>;refused?:boolean};
/** The field a refused detail is corrected in; null for a chosen record (the parent), which is not typed. */
const typedField=(p:RestPart)=>p.body.kind==="PARENT"?null:p.body.kind==="ADDRESS"?"locality":"value";
type Rest={id:string;name:string;phone:string;language:string;/** Today's visit, until it is sent. */job:VisitJob|null;/** The service refused the visit: the choices are taken again. */again:boolean;
 parts:RestPart[];consent:ConsentDue|null;missed:string[];/** What else is said once the patient is saved. */note:string;
 /** Whether a visit was asked for, and the line that says where the patient went. */visit:boolean;said:string;arrivalId:string};
/** The arrivals page with today's visit open for this patient. The address carries the record id, never the name. */
const walkInHref=(id:string)=>deskHref("arrivals","walkin=1&patient="+id);
/**
 * The duplicate check of a new patient: the records with the same name (same words, whatever the order, case or accents), a near name, or the same phone. Used
 * quietly while the form is filled in and again at Save. null: the register did not answer. `ask` says what to do with a search the limit refused.
 */
async function findAlike(given:string,family:string,phone:string,ask:(search:(refused:(e:string)=>void)=>Promise<Match[]|null>)=>Promise<Match[]|null>):Promise<Match[]|null>{
 const full=(given.trim()+" "+family.trim()).trim();
 const words=nameWords(full).split(" "),named=await ask(r=>searchRegistry(full,undefined,r));
 // A letter typed otherwise ("Mbarga", "Mbargo"): the records that share one of the two names are read too, and only near names are kept.
 // The service counts searches per person and minute, so the same words are asked once ("Mbarga" typed, "mbarga" compared). A near search
 // that was refused stops the save as well: a possible duplicate is never passed over in silence. An initial ("J.") is too short to search.
 const parts=[...new Map([family.trim(),given.trim(),...words].map(w=>[nameWords(w),w] as const).filter(([k])=>k.replace(/ /g,"").length>1)).values()].slice(0,6);
 const nearRead:(Match[]|null)[]=named&&words.length>1&&!named.some(m=>nameWords(m.name??"")===nameWords(full))?await Promise.all(parts.map(w=>ask(r=>searchRegistry(w,undefined,r)))):[];
 const near=nearRead.includes(null)?null:nearRead.flatMap(l=>l??[]).filter(m=>nearName(m.name??"",full));
 const byName=named&&near&&[...named.filter(m=>nameWords(m.name??"")===nameWords(full)),...near],byPhone=byName&&phone.replace(/\D/g,"").length>=6?await ask(r=>postSearch({phone:phone.trim()},r)):[];
 return byName&&byPhone?[...byName,...byPhone].filter((m,i,all)=>m.status!=="MERGED"&&all.findIndex(x=>x.patientId===m.patientId)===i):null;
}
/** How long the person at the desk stops typing before similar patients are looked for. */
const EARLY_PAUSE_MS=800;
/** Registers a new patient. The registry is searched for the same person first; a possible match must be ruled out by the person at the desk. */
function RegisterPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const lang=ctx.lang,arrival=ctx.params.get("arrival");
 // The form's first language is the hospital setting m01.reception.defaultRegistrationLanguage (default French).
 const regSettings=useReceptionSettings(),reg0:Reg={...REG0,lg:regSettings.registrationLanguage};
 const [v,setV]=useState<Reg>(REG0);
 const touchedLg=useRef(false);
 // Apply the setting once it is read, unless the clerk already chose a language.
 useEffect(()=>{if(!touchedLg.current)setV(x=>({...x,lg:regSettings.registrationLanguage}));},[regSettings.registrationLanguage]);
 const [codes,setCodes]=useState<GovernedCode[]|null>(null),[msg,setMsg]=useState(""),[error,setError]=useState(""),[ok,setOk]=useState(""),[busy,setBusy]=useState(false);
 /** R6: every field to correct, in the order of the form: [the field's id, what is wrong]. All are marked and said at once, and the first is moved to. */
 const [bad,setBad]=useState<[string,string][]>([]),isBad=(id:string)=>bad.some(b=>b[0]===id)||undefined;
 /** The words under a field: what is wrong with the field of this id, or nothing. */
 const errOf=(id:string)=>bad.find(b=>b[0]===id)?.[1];
 /** R5: an empty consent is asked about once before the record is saved; the next press saves without it. It never holds an emergency. */
 const [csAsk,setCsAsk]=useState(false),csAsked=useRef(false);
 /** R2, R28: what was saved stands at the top of the page, and is moved to. `last`: the record just saved, and whether a visit was opened for it. */
 const result=useRef<HTMLDivElement>(null),[last,setLast]=useState<{id:string;visit:boolean}|null>(null),rw=R_WORD[lang];
 const [alike,setAlike]=useState<Match[]>([]);   // the records the duplicate check found, shown until the person at the desk decides
 const [waiting,setWaiting]=useState(false);     // the search limit was reached: the check is tried again by itself
 // Similar patients while the form is filled in: after a pause, once the name stands with a birth date or a phone. It never stops the typing, never
 // complains and never decides; Save checks again. An answer is shown only for the words it was asked for.
 const [early,setEarly]=useState<{of:string;found:Match[]}|null>(null);
 const birth=v.bk==="KNOWN"?isoOf(v.dob):null,earlyKey=!busy&&!msg&&!v.notSame&&v.fn.trim()&&v.gn.trim()&&(birth||v.ph.replace(/\D/g,"").length>=6&&!phoneProblem(v.ph))?JSON.stringify([v.gn.trim(),v.fn.trim(),v.ph.trim()]):"";
 useEffect(()=>{
  if(!earlyKey)return;let live=true;const [gn,fn,ph]=JSON.parse(earlyKey) as string[];
  const id=setTimeout(()=>{void findAlike(gn,fn,ph,search=>live?search(()=>{}):Promise.resolve(null)).then(found=>{if(live&&found)setEarly({of:earlyKey,found});},()=>{});},EARLY_PAUSE_MS);
  return()=>{live=false;clearTimeout(id);};
 },[earlyKey]);
 const typed=useRef(v),here=useRef(true);typed.current=v;
 useEffect(()=>{here.current=true;return()=>{here.current=false;};},[]);
 const command=useRef<{key:string;id:string}|null>(null);
 useEffect(()=>{let live=true;void bff<{items:GovernedCode[]}>("registry","GET","attribute-codes").then(r=>{if(live)setCodes(r.ok&&Array.isArray(r.data?.items)?r.data.items:[]);});return()=>{live=false;};},[]);
 const set=<K extends keyof Reg>(k:K)=>(x:Reg[K])=>{setV(s=>({...s,[k]:x,...(k==="fn"||k==="gn"||k==="dob"||k==="ph"?{notSame:false}:{})}));if(k==="fn"||k==="gn"||k==="dob"||k==="ph")setMsg("");setError("");setBad([]);setCsAsk(false);};
 // Register as a new patient (Confirm identity): the name and the phone the person gave. Read from the arrival, never from the address.
 const from=arrivalsOf(ctx.day).find(a=>a.arrivalId===arrival),given=from?.declaredPhone?.trim()??"",phoneFilled=useRef(false);
 const said=from?.declaredName?.trim()??"",nameFilled=useRef(false);
 useEffect(()=>{if(!said||nameFilled.current)return;nameFilled.current=true;const [first,...rest]=said.split(/\s+/);setV(x=>x.gn||x.fn?x:{...x,gn:first,fn:rest.join(" ")});},[said]);
 useEffect(()=>{if(!given||phoneFilled.current)return;phoneFilled.current=true;setV(x=>x.ph?x:{...x,ph:given});},[given]);
 // A list that cannot be read must not stop the desk: the standard types are offered and the service checks the choice.
 const readIdCodes=activeCodes(codes??[],"IDENTIFIER").filter(c=>c.code!==OLD_FILE),idCodes=readIdCodes.length?readIdCodes:STANDARD_DOCUMENT_TYPES,useCodes=activeCodes(codes??[],"CONTACT");
 // An emergency is never held up by papers: the document is completed later.
 // The visit of today, sent with the same press. An arrival that brought the person here is used; without one, one is made.
 const mine=from?.state==="AWAITING_IDENTITY"?from:null,visit=useVisitChoice(ctx,mine),withVisit=canSendVisit(ctx),w=VISIT_WORD[lang];
 const emergencyNow=withVisit&&visit.type==="EMERGENCY";
 const docLater=emergencyNow||from?.visitType==="EMERGENCY"||v.cs==="notpossible"?"EMERGENCY" as const:null;
 // Consent is asked but only required where the hospital says so (privacy.careConsentRequired, off by default). Unread: not required, so the desk never stops.
 const [consentRequired,setConsentRequired]=useState(false),[guardianUnderAge,setGuardianUnderAge]=useState(0);
 useEffect(()=>{let live=true;void privacyCall<{required?:boolean;guardianUnderAge?:number}>("GET","care-consents/settings").then(r=>{if(live&&r.ok){setConsentRequired(r.data?.required===true);setGuardianUnderAge(r.data?.guardianUnderAge??0);}});return()=>{live=false;};},[]);
 const docForm={type:v.idt,number:v.idn,issuer:v.iss},docRequired=regSettings.identityDocumentRequired&&!docLater;
 const own=useCodes.find(c=>PHONE.test(c.code+" "+c.labelEn)&&!KIN.test(c.code+" "+c.labelEn))??useCodes.find(c=>!KIN.test(c.code+" "+c.labelEn));
 const kinCode=useCodes.find(c=>KIN.test(c.code+" "+c.labelEn));
 /** A registered patient with something left to record. Every part keeps its own command, so "Finish the rest" never records anything twice. */
 const [rest,setRest]=useState<(Rest&{left:string[]})|null>(null),[sent,setSent]=useState<{id:string;patient:string}|null>(null);
 /** Records what is left, the visit first: a consent or a phone number that was not kept never keeps the patient from the queue. */
 async function finishRest(p:Rest){
  const left:string[]=[],saved=fill(t.saved,{m:recordNumber(p.id)});
  if(p.job){
   const job=p.job,r=await sendVisit(job);
   if(r.ok){p.said=r.had?fill(t.hadTicket,{n:ticketNo(r.number)}):sentLine(lang,p.name,job.pay,r.number,r.to);p.arrivalId=job.arrival?.id??"";p.job=null;visit.clear();}
   else{
    left.push(fill(w.visit,{w:r.reply.status&&!LOST_CODE.test(r.reply.error)?refusal(t,r.reply):w.noAnswer}));
    // Refused before any arrival was made: the corrected choices go with a new command. Without an answer the same command is sent again.
    p.again=r.refused;
   }
  }
  for(const part of [...p.parts]){
   const r=await bff("registry","POST","attributes/"+p.id,{body:part.body});
   if(r.ok){p.parts=p.parts.filter(x=>x!==part);continue;}
   // Refused: nothing was kept, so it stays here to be corrected. No answer: the same command is sent again.
   const refused=r.status>=400&&r.status<500;
   p.parts=p.parts.map(x=>x===part?{...part,refused}:x);left.push(refused?part.label+" ("+refusal(t,r)+")":part.label);
  }
  if(p.consent){
   const due=p.consent,r=await privacyCall<Partial<CareConsent>>("POST",due.request.route,{key:due.key,body:due.request.body});
   if(r.ok){p.consent=null;p.note+=due.request.route==="consent-followups"?" "+t.consentLater:r.data.state==="WAITING_APPROVAL"?" "+careConsentText(lang).WAITING_APPROVAL:"";}
   else left.push(fill(w.consent,{w:consentFailure(r,lang)}));
  }
  const text=saved+(p.said?" "+p.said:p.visit?"":w.saveOnlySaid)+p.note+(p.missed.length?" "+t.partial+p.missed.join(", "):"");
  setOk(text);setLast({id:p.id,visit:!!p.said});if(p.arrivalId)setSent({id:p.arrivalId,patient:p.id});
  if(p.said)void ctx.read();
  if(left.length){setRest({...p,left});return;}
  setRest(null);
  // The arrival the person came with is finished on its own page when only the record was wanted, and the arrivals list goes on after "Save and send".
  if(arrival&&p.said&&!p.missed.length){saidNext=text;ctx.go(deskHref("arrivals"));}
  else if(arrival&&!p.visit){savedNotice={arrival,text};ctx.go(deskHref("identify","arrival="+encodeURIComponent(arrival)+"&patient="+p.id));}
  else if(!arrival&&!p.visit&&!withVisit&&!p.missed.length){saidNext=text;ctx.go(walkInHref(p.id));}
 }
 /** "Finish the rest": the visit takes the choices as they stand now; an arrival already made, or one whose answer was lost, is not made again. */
 async function goOn(){
  if(!rest||busy)return;
  setError("");
  const p:Rest={...rest};
  if(p.job){
   const stop=p.again?await visit.problem():"";if(stop){setError(stop);return;}
   if(p.again){const now=visit.job(p.id,p.name,p.phone,p.language);p.job=p.job.arrival?{...now,arrival:p.job.arrival,ticket:null}:now;}
  }
  // An emptied detail is left out. A refused one goes with a new command, because its text may be another one now.
  p.parts=p.parts.flatMap(x=>{const f=x.refused?typedField(x):null,v=f?x.body[f].trim():"";return !x.refused?[x]:f&&!v?[]:[{label:x.label,body:{...x.body,...(f?{[f]:v}:{}),commandId:uuidV4()}}];});
  setBusy(true);try{await finishRest(p);}finally{setBusy(false);}
 }
 /** Checks the form, searches for duplicates, then registers. A failed search stops the save. Only an emergency goes on when the search limit is
  * reached, and the message then asks for a later check. */
 async function save(send:boolean){
  setError("");setOk("");setSent(null);setLast(null);setBad([]);setCsAsk(false);
  const full=(v.gn.trim()+" "+v.fn.trim()).trim();
  const dob=v.bk==="KNOWN"?isoOf(v.dob):null;
  // R6: every check is made before anything is said, so the desk sees all that is wrong at once, each on its field.
  const wrong:[string,string][]=[];
  if(!full)wrong.push(["rx-reg-fn",t.needNames]);
  if(!v.bk)wrong.push(["rx-reg-bk",t.needBk]);
  if(v.bk==="KNOWN"&&!dob)wrong.push(["rx-reg-dob",t.badDob]);
  if(v.bk==="ESTIMATED_AGE"&&!(/^\d{1,3}$/.test(v.age.trim())&&Number(v.age)<=130))wrong.push(["rx-reg-age",t.badAge]);
  if(!v.sex)wrong.push(["rx-reg-sex",t.needSex]);
  if(!v.lg)wrong.push(["rx-reg-lg",t.needLg]);
  // R4: "abc12" was kept as a phone number.
  if(phoneProblem(v.ph))wrong.push(["rx-reg-ph",rw.badPhone]);
  if(phoneProblem(v.kph))wrong.push(["rx-reg-kph",rw.badKinPhone]);
  const missing=documentProblem(docForm,{required:docRequired,later:docLater,issuerRequired:!!idCodes.find(c=>c.code===v.idt)?.issuerRequired});
  if(missing)wrong.push([missing==="type"?"rx-reg-idt":missing==="number"?"rx-reg-idn":"rx-reg-iss",problemText(missing,lang)]);
  if(!v.cs&&consentRequired)wrong.push(["rx-reg-cs",t.consentNeeded]);
  // A child's consent names the parent or guardian (next of kin above). "Not possible now" or no answer is always accepted, so the desk never stops.
  const giver={ageYears:dob?ageFrom(dob):v.bk==="ESTIMATED_AGE"?Number(v.age):null,relativeName:v.kin,relationship:v.rel};
  const guardian=guardianProblem(v.cs,{...giver,underAge:guardianUnderAge},lang);
  if(guardian)wrong.push(["rx-reg-kin",guardian]);
  // Asked before anything is recorded, so a missing reason never leaves a record without its visit.
  const stop=send?await visit.problem():"";
  if(stop)wrong.push([stop===w.needWhy?"rx-visit-why":!visit.point?"rx-visit-point":"",stop]);
  if(wrong.length){setBad(wrong);const first=wrong.find(x=>x[0]);if(first)document.getElementById(first[0])?.focus();return;}
  // R5: an empty consent is asked about once, in words, before the record is saved. It is not required here, so the same press again saves; an emergency is never asked.
  if(!v.cs&&!csAsked.current&&!emergencyNow&&from?.visitType!=="EMERGENCY"){csAsked.current=true;setCsAsk(true);document.getElementById("rx-reg-cs")?.focus();return;}
  setBusy(true);let unchecked=false;
  try{
   // The duplicate check reads the register before anything is created; a found record must be ruled out by the person at the desk.
   if(!v.notSame){
    // The same name (same words, whatever the order, case or accents) or the same phone, as drawn: a date of birth is not needed, so an
    // age-only or unknown-birth registration is checked and saved too. The phone search reads six digits or more.
    // A search refused by the limit per minute is asked again for a few seconds; an emergency does not wait for it.
    const emergency=emergencyNow||from?.visitType==="EMERGENCY",until=Date.now()+10_000;let limited=false;
    const ask=async(search:(refused:(e:string)=>void)=>Promise<Match[]|null>):Promise<Match[]|null>=>{
     for(;;){
      let why="";const found=await search(e=>{why=e;});
      if(found||why!=="rate_limited")return found;
      if(emergency||!here.current||Date.now()>=until){limited=true;return null;}
      setWaiting(true);await new Promise(done=>setTimeout(done,2500));
     }
    };
    const found=await findAlike(v.gn,v.fn,v.ph,ask);
    setWaiting(false);
    if(!here.current)return;   // the page was left during the wait: nothing is saved behind the person's back
    if(typed.current!==v){setError(t.changedWhileChecking);return;}
    // An emergency is registered whatever the search limit says; the message asks to look for a second record later.
    unchecked=found===null&&limited&&emergency;
    if(found===null&&!unchecked){setError(limited?t.searchLimited:t.searchFailed);return;}
    if(found?.length){const m=found[0];setAlike(found);setMsg(found.length>1?t.dupMany:fill(t.dupFound,{n:m.name||"—",m:recordNumber(m.patientId),d:dmy(m.dob)}));return;}
   }
   const payload={legalName:full,dateOfBirth:dob,estimatedAgeYears:v.bk==="ESTIMATED_AGE"?Number(v.age):null,birthInformation:v.bk,language:v.lg,administrativeSex:v.sex,duplicateReviewCleared:true,...documentBody(docForm,docLater)};
   const key=JSON.stringify(payload);if(command.current?.key!==key)command.current={key,id:uuidV4()};
   const r=await bff<{patientId:string}>("registry","POST","register",{body:{commandId:command.current.id,...payload}});
   if(!r.ok){setError(refusedWith(t.refused,r.error,documentRefusal(r.error,lang)?.text??refusal(t,r)));return;}
   const id=r.data.patientId;command.current=null;
   const extras:[string,Record<string,string>|null][]=[];
   const make=(label:string,f:Partial<typeof EMPTY_FORM>)=>extras.push([label,attributeBody({...EMPTY_FORM,...f},codes??[],"")]);
   if(v.al.trim())make(t.aka,{kind:"ALIAS",value:v.al});
   if(v.ph.trim())make(t.phone,{kind:"CONTACT",code:own?.code??"",value:v.ph});
   const kin=kinContact(v.kin,v.rel,v.kph);
   if(kin)make(v.kph.trim()?t.kinPhone:t.kin,{kind:"CONTACT",code:kinCode?.code??"",value:kin});
   if(v.old.trim())make(t.oldFile,{kind:"IDENTIFIER",code:OLD_FILE,value:v.old});
   if(v.addr.trim())make(t.town,{kind:"ADDRESS",locality:v.addr});
   if(v.parent)extras.push([PARENT_WORD[lang].label,{kind:"PARENT",value:v.parent}]);
   // The identity document was kept with the registration itself.
   const missed=extras.filter(([,body])=>!body).map(([label])=>label+" ("+t.noContactType+")");
   const parts=extras.flatMap(([label,body])=>body?[{label,body:{...body,commandId:uuidV4()}}]:[]);
   // The drawn consent choice is recorded for the care team (M32 care-consents), or as the follow-up of "Not possible now", which allows care for a
   // limited time. One Idempotency-Key per registered patient. A failure never undoes the registration and never holds back the visit: the page says so.
   const request=consentRequest(v.cs,id,{emergency:emergencyNow||from?.visitType==="EMERGENCY",...giver});
   const job=send?visit.job(id,full,v.ph,v.lg):null;
   // The record exists from here on: the form is empty for the next person, and whatever fails below is finished with one button.
   if(!send||!job)visit.clear();
   setV(reg0);setMsg("");setAlike([]);csAsked.current=false;
   forgetHalfDone();
   markSaved();  // the patient is registered (2xx); parts that missed are reported, not left as unsaved edits
   setOk(fill(t.saved,{m:recordNumber(id)}));
   await finishRest({id,name:full,phone:v.ph,language:v.lg,job,parts,consent:request?{key:uuidV4(),request}:null,missed,note:unchecked?t.notChecked:"",visit:send,said:"",arrivalId:"",again:false});
  }finally{setBusy(false);setWaiting(false);}
 }
 const text=(k:"fn"|"gn"|"al"|"dob"|"age"|"ph"|"addr"|"kin"|"rel"|"kph"|"old"|"idn"|"iss",label:string,type="text",extra?:{disabled?:boolean})=>
  // A switched-off field says why in visible text, linked with aria-describedby (a title alone is not announced or shown on touch).
  <Field error={errOf("rx-reg-"+k)} label={<>{label}{extra?.disabled&&<small id={"rx-reg-"+k+"-why"} className="g">{t.notYet}</small>}</>}><DateInput id={"rx-reg-"+k} className="in" type={type} value={v[k]} inputMode={k==="dob"?"numeric":undefined} onChange={e=>set(k)(k==="dob"?typeDateInput(v.dob,e.target.value,"date",{}):e.target.value)} autoComplete="off" spellCheck={false} disabled={extra?.disabled} aria-invalid={isBad("rx-reg-"+k)} aria-describedby={extra?.disabled?"rx-reg-"+k+"-why":undefined}/></Field>;
 // The one phone box: the hospital's dialling code before the number (setting m29.phone.countryCode), or Other for a number of another country.
 const phone=(k:"ph"|"kph",label:string)=>
  <Field label={label} error={errOf("rx-reg-"+k)}><PhoneInput id={"rx-reg-"+k} className="in" lang={lang} value={v[k]} onValueChange={set(k)} aria-invalid={isBad("rx-reg-"+k)}/></Field>;
 // R2: the page moves to what was saved (the form below is already empty for the next person); Tab goes on into the form.
 const shown=ok+"|"+(rest?rest.id+rest.left.join(";"):"");
 useEffect(()=>{const el=result.current;if(shown==="|"||!el)return;el.scrollIntoView?.({block:"center"});el.focus?.({preventScroll:true});},[shown]);
 /** The similar records, each with the way to use it instead of a new one. */
 const alikeTable=(list:Match[])=><div className="cx-tbwrap"><table className="list-rows cx-tb"><thead><tr><th scope="col">{t.record}</th><th scope="col">{t.born}</th><th scope="col">{t.phone}</th><th scope="col">{t.action}</th></tr></thead>
    <tbody>{list.map(m=><tr key={m.patientId}><td data-label={t.record}><Who name={m.name||"—"} sub={[recordNumber(m.patientId),sexShort(m.sex,lang)].filter(Boolean).join(" · ")}/></td>
     <td data-label={t.born}>{m.dob?dmy(m.dob):m.age!=null?"≈ "+m.age:"—"}</td><td data-label={t.phone}>{m.phone||"—"}</td>
     <td data-label={t.action}><Go href={arrival?deskHref("identify","arrival="+encodeURIComponent(arrival)+"&patient="+encodeURIComponent(m.patientId)):deskHref("patients","patient="+encodeURIComponent(m.patientId))} icon={Check} data="use-record">{t.useRecord}</Go></td></tr>)}</tbody></table></div>;
 /** The arrival just sent, once the list of the day shows it: its ticket can be printed here. */
 const sentTicket=sent&&arrivalsOf(ctx.day).find(a=>a.arrivalId===sent.id)||null;
 return <UnsavedScope lang={ctx.lang}><div data-reception-register>
  <Head icon={UserPlus} title={t.register} sub={t.registerSub} acts={<Go href="/workforce/triage/emergency-intake" icon={AlertOctagon} data="unknown-patient">{t.unknownPatient}</Go>}/>
  {/* R2, R28: what was saved, the queue number, the ticket and what is still missing stand here, above the emptied form, and the page moves to them. */}
  {(ok||rest)&&<div ref={result} tabIndex={-1} data-reception-register-result="">
   {ok&&<Note icon={CircleCheck} tone="ok" role="status">{ok}</Note>}
   {ok&&!rest&&(sentTicket||last)&&<Row>{sentTicket&&<TicketButton a={sentTicket} label={t.printTicket} lang={lang}/>}
    {last&&<Go href={deskHref("patients","patient="+encodeURIComponent(last.id))} icon={Folder} data="saved-record">{w.openRecord}</Go>}
    {last&&!last.visit&&withVisit&&<Go href={walkInHref(last.id)} icon={Send} data="saved-visit">{rw.openVisit}</Go>}</Row>}
   {rest&&<div role="alert" data-reception-rest={rest.id}><Note icon={TriangleAlert} tone="urg">{fill(w.left,{m:rest.left.join("; ")})}</Note>
    {rest.parts.some(p=>p.refused&&typedField(p))&&<div className="cx-fields">{rest.parts.map((p,i)=>{const f=p.refused?typedField(p):null;return f&&<Field key={i} label={p.label}><input className="in" value={p.body[f]} autoComplete="off" spellCheck={false} disabled={busy} data-reception-rest-part={p.body.kind}
      onChange={e=>{const v=e.target.value;setRest(x=>x&&{...x,parts:x.parts.map((q,n)=>n===i?{...q,body:{...q.body,[f]:v}}:q)});}}/></Field>;})}</div>}
    {error&&<p className="cx-note urg" role="alert">{error}</p>}
    <Row end><button type="button" className="button-secondary" disabled={busy} onClick={()=>{setRest(null);setOk("");setError("");setLast(null);visit.clear();}}><UserPlus aria-hidden="true"/><span>{w.next}</span></button>
     <Go href={deskHref("patients","patient="+encodeURIComponent(rest.id))} icon={Folder}>{w.openRecord}</Go>
     <button type="button" className="button-primary" disabled={busy} aria-busy={busy||undefined} onClick={()=>void goOn()} data-reception-consent-retry data-reception-finish-rest><RotateCcw aria-hidden="true"/><span>{w.finish}</span></button></Row></div>}
  </div>}
  {/* What is wrong (launch test, 28 Dec 2026): one line here, at the top where the page moves to the first wrong field, says how many fields are
      concerned and is read aloud with each message; each message stands under its own field (Field error). A message about no field of this
      form is written here in full. The boxes at the bottom of the form were below the fold. */}
  {bad.length>0&&<div role="alert" data-reception-register-wrong=""><div className="cx-note urg" data-reception-wrong-count={bad.length}><TriangleAlert aria-hidden="true"/><span>{WRONG_WORD[lang].count(bad.length)}</span></div>
   {bad.map(([id,said])=><p key={id+said} className={id?"visually-hidden":"cx-note urg"}>{said}</p>)}</div>}
  <Card data="who"><h2>{t.who}</h2><div className="cx-fields">
   {text("fn",t.family)}{text("gn",t.given)}{text("al",t.aka)}
   <Field label={t.dobIs} error={errOf("rx-reg-bk")}><select id="rx-reg-bk" className="in" value={v.bk} aria-invalid={isBad("rx-reg-bk")} onChange={e=>set("bk")(e.target.value as Reg["bk"])}><option value="">{t.choose}</option><option value="KNOWN">{t.known}</option><option value="ESTIMATED_AGE">{t.ageOnly}</option><option value="UNKNOWN">{t.unknownB}</option></select></Field>
   {/* R8: only the box that applies: the date when it is known, the age when it is estimated, neither when the birth is not known. */}
   {v.bk==="KNOWN"&&text("dob",t.dob)}{v.bk==="ESTIMATED_AGE"&&text("age",t.age,"number")}
   <Field label={t.sex} error={errOf("rx-reg-sex")}><select id="rx-reg-sex" className="in" value={v.sex} aria-required="true" aria-invalid={isBad("rx-reg-sex")} onChange={e=>set("sex")(e.target.value as Reg["sex"])}><option value="">{t.choose}</option><option value="female">{t.female}</option><option value="male">{t.male}</option></select></Field>
   <Field label={t.language} error={errOf("rx-reg-lg")}><select id="rx-reg-lg" className="in" value={v.lg} aria-required="true" aria-invalid={isBad("rx-reg-lg")} onChange={e=>{touchedLg.current=true;set("lg")(e.target.value as Reg["lg"]);}}><option value="">{t.choose}</option><option value="en">{t.english}</option><option value="fr">Français</option></select></Field>
  </div></Card>
  <Card data="contact"><h2>{t.contact}</h2><div className="cx-fields">
   {phone("ph",t.phone)}{text("addr",t.town)}
  </div>
  {/* The next of kin is asked after the patient's own contact: its three fields stand together under their own small heading. */}
  <h3 className="rc-group">{t.kin}</h3><div className="cx-fields">
   {text("kin",t.kin)}{text("rel",t.relation)}{phone("kph",t.kinPhone)}
  </div>
  <PatientPicker id="rx-reg-parent" lang={lang} label={PARENT_WORD[lang].label} value={v.parent} onChange={x=>set("parent")(x)}/></Card>
  {/* Under the name and the phone that raised it, not at the foot of the form. */}
  {early&&early.of===earlyKey&&early.found.length>0&&<div role="status" data-reception-early-match=""><Note icon={TriangleAlert} tone="warn">{t.dupMany}</Note>{alikeTable(early.found)}</div>}
  <Card data="identity"><h2>{t.idAndConsent}</h2><div className="cx-fields">
   <Field label={t.idDoc+(docRequired?" *":"")} error={errOf("rx-reg-idt")}><select id="rx-reg-idt" className="in" value={v.idt} aria-required={docRequired} aria-invalid={isBad("rx-reg-idt")} onChange={e=>set("idt")(e.target.value)} data-reception-id-type><option value="">{t.choose}</option><option value={NO_DOCUMENT}>{DOCUMENT_TEXT[lang].none}</option>{idCodes.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.labelFr:c.labelEn}</option>)}</select></Field>
   {text("old",t.oldFile)}
   {v.idt!==NO_DOCUMENT&&<>{text("idn",t.docNumber+(isDocument(v.idt)?" *":""))}{text("iss",t.issuedBy)}</>}
   <Field label={t.consent+(consentRequired?" *":"")} error={errOf("rx-reg-cs")}><select id="rx-reg-cs" className="in" value={v.cs} aria-required={consentRequired} aria-invalid={isBad("rx-reg-cs")} aria-describedby={csAsk?"rx-reg-cs-ask":undefined} onChange={e=>set("cs")(e.target.value)} data-reception-consent><option value="">{t.choose}</option><option value="given">{t.consents[0]}</option><option value="relative">{t.consents[1]}</option><option value="notpossible">{t.consents[2]}</option><option value="refused">{t.consents[3]}</option></select></Field>
  </div></Card>
  {withVisit&&<Card data="visit-today"><h2>{w.title}</h2><VisitFields ctx={ctx} t={t} visit={visit} patient={null} sex={v.sex} wrong={id=>(id==="rx-visit-point"?!visit.point:!visit.why.trim())?errOf(id):undefined}/></Card>}
  <Note icon={IdCard}>{t.ohnNote}</Note>
  {msg&&<div role="alert"><Note icon={TriangleAlert} tone="urg">{msg}</Note>
   <label className="rc-tick"><input type="checkbox" checked={v.notSame} onChange={e=>set("notSame")(e.target.checked)}/>{t.notSame}</label>
   {alike.length>0&&alikeTable(alike)}</div>}
  {waiting&&<Note icon={Clock} tone="warn" role="status">{t.searchWaiting}</Note>}
  {csAsk&&<div id="rx-reg-cs-ask" data-reception-consent-ask=""><Note icon={CircleHelp} tone="warn" role="alert">{rw.consentAsk}</Note></div>}
  {error&&!rest&&<p className="cx-note urg" role="alert">{error}</p>}
  <Row end><button type="button" className="button-secondary" disabled={!!rest} onClick={()=>{setV(reg0);setMsg("");setError("");setOk("");setBad([]);setCsAsk(false);setLast(null);csAsked.current=false;visit.clear();}}><Eraser aria-hidden="true"/><span>{t.clear}</span></button>
   <button type="button" className={withVisit?"button-secondary":"button-primary"} disabled={busy||!!rest} onClick={()=>void save(false)} data-reception-save-patient><Check aria-hidden="true"/><span>{withVisit?w.saveOnly:t.savePatient}</span></button>
   {withVisit&&<button type="button" className="button-primary" disabled={busy||!!rest} aria-busy={busy||undefined} onClick={()=>void save(true)} data-reception-save-send><Send aria-hidden="true"/><span>{w.saveSend}</span></button>}</Row>
 </div></UnsavedScope>;
}

/* ---------------- Appointments (M02: calendar, waiting list, clinic slots) ---------------- */
type SRow={id:string;status:string;version:number;starts_at?:string;ends_at?:string;patient_ref?:string;resource_id?:string;resource_code?:string;priority?:number;preferred_from?:string|null;preferred_until?:string|null;offer_expires_at?:string|null;
 /* Added by scheduling (V563): the slot's covering staff reference, and the appointment's place, reason and reminder state. Absent on older servers. */
 practitionerId?:string|null;location?:string|null;reason?:string|null;reminderState?:string|null;
 /* The service's English and French name (V567); null or absent: its code is shown. */
 resource_name_en?:string|null;resource_name_fr?:string|null;
 /* Waiting-list rows: the slot offered to the patient, kept when the offer is booked or expired. */
 offered_slot_id?:string|null};
/** The service of a row, by name in this language, else its code, else a dash. */
const svcOf=(r:SRow,l:Lang)=>serviceName(r,l)||"—";
const isPage=(v:unknown):v is {items:SRow[]}=>!!v&&Array.isArray((v as {items?:unknown}).items);
/** Patient names for the rows shown, fifty in one read of the registry. null: the registry gave none. */
export function useNames(ids:string[]){
 const [names,setNames]=useState<Record<string,string|null>>({});
 const key=[...new Set(ids)].sort().join(",");
 useEffect(()=>{let live=true;const want=key?key.split(","):[];
  // The rows keep the reference as scheduling wrote it; the registry answers in small letters.
  const tell=(a:Record<string,{legalName?:unknown}|null|undefined>)=>{if(live)setNames(old=>({...old,...Object.fromEntries(want.filter(id=>id.toLowerCase() in a).map(id=>{const n=a[id.toLowerCase()]?.legalName;return [id,typeof n==="string"?n:null];}))}));};
  void readNamesTogether(want,tell);return()=>{live=false;};},[key]);
 return names;
}
type Dated={state:ReadState<{items:SRow[]}>;more:boolean;read:()=>Promise<void>;readMore:()=>Promise<void>};
const PAGE=100,WINDOW_PAGES=20;
type SchedPage=(after?:string)=>ReturnType<typeof getJson<{items:SRow[];nextCursor?:string}>>;
const newestPage=(table:"appointments"|"slots"|"waitlist"):SchedPage=>after=>getJson("/api/scheduling/proxy/"+table+"/page?limit="+PAGE+(after?"&after="+encodeURIComponent(after):""));
/** Only appointments and clinic slots are read by date; the waiting list has no window. */
const windowPage=(table:"appointments"|"slots",{from,to}:{from:string;to:string}):SchedPage=>after=>getJson("/api/scheduling/proxy/"+table+"/page?limit="+PAGE+"&from="+encodeURIComponent(from)+"&to="+encodeURIComponent(to)+(after?"&after="+encodeURIComponent(after):""));
/**
 * A long list of scheduling: every row of the window `dated` reads (all its pages; kept by the caller between renders), and after them the newest entries, whatever their date.
 * The service lists the newest booking first, so today's appointment booked weeks ago is found by its date, not by its place in that list.
 */
function useSchedList(table:"appointments"|"slots"|"waitlist",on:boolean,dated:SchedPage|null,firstPages=1):Dated{
 const [state,setState]=useState<ReadState<{items:SRow[]}>>({phase:on?"loading":"off"}),[more,setMore]=useState(false);
 const run=useRef(0),depth=useRef(firstPages);
 const read=useCallback(async()=>{
  const mine=++run.current;
  if(!on){setState({phase:"off"});return;}
  const [near,newest]=await Promise.all([dated?readPages(dated,WINDOW_PAGES):null,readPages(newestPage(table),depth.current)]);
  if(mine!==run.current)return;
  const bad=near&&!near.ok?near:!newest.ok?newest:null;
  if(bad&&!bad.ok){setState(deskReadPhase(bad.status,bad.code??""));return;}
  const rows=[...(near?.ok?near.rows:[]),...(newest.ok?newest.rows:[])];
  setMore((newest.ok&&newest.more)||(near?.ok===true&&near.more));
  setState({phase:"ready",data:{items:[...new Map(rows.map(r=>[r.id,r])).values()]}});
 },[table,on,dated]);
 useEffect(()=>{depth.current=firstPages;setState({phase:on?"loading":"off"});void read();},[read,on,firstPages]);
 useAutoRefresh(()=>void read(),on,60000);
 return {state,more,read,readMore:()=>{depth.current+=firstPages;return read();}};
}
/** Days around today, as the moments the service takes: `back` days before today's first minute, `span` days long (the service takes 31 at most). */
const daysAround=(now:Date,timeZone:string|null|undefined,back:number,span:number)=>{const start=dayWindow(now,timeZone).start.getTime()-back*86400000;
 return {from:new Date(start).toISOString(),to:new Date(start+span*86400000).toISOString()};};
/** An appointment's state in the drawing's words. */
const apptWords=(x:T):Record<string,string>=>({REQUESTED:x.requested,CONFIRMED:x.confirmed,ARRIVED:x.arrivedS,FULFILLED:x.completed,CANCELLED:x.cancelled,NO_SHOW:x.missed});
/** The drawn list of the day: the day stands as its number, each language with its own state words, and the reception signature line. */
const apptListSheet=(rows:SRow[],nameOf:(r:SRow)=>string,today:string)=>(l:Lang):Sheet=>{const x=PL(l),state=apptWords(x);
 return {title:x.apptList,file:slug("appointments"),period:dmy(today||null),head:[x.time,x.patient,x.service,x.reason,x.state],
  rows:[...rows].sort((a,b)=>(a.starts_at??"").localeCompare(b.starts_at??"")).map(r=>[time(r.starts_at),nameOf(r),svcOf(r,l),r.reason||"—",state[r.status]??r.status]),
  signs:["Réception · Reception"]};};
/** The drawn appointment slip: seven facts, what to do before coming, the reception signature. Its copies are counted per appointment. */
const slipSheet=(r:SRow,name:string,preparation:{en:string;fr:string},timeZone?:string|null)=>(l:Lang):Sheet=>{const fr=l==="fr",no=r.id.slice(0,8).toUpperCase();
 return {title:docTitle("slip",l),file:slug("appointment-"+r.id.slice(0,8)),number:no,head:[],record:{documentType:"APPOINTMENT_SLIP",documentRef:"appointment:"+r.id},
  rows:[["Patient",name],[fr?"Dossier":"Record",r.patient_ref?recordNumber(r.patient_ref):"—"],["Date",r.starts_at?dmy(facilityDay(new Date(r.starts_at),timeZone)):"—"],[fr?"Heure":"Time",time(r.starts_at)],
   ["Service",svcOf(r,l)],[fr?"Lieu":"Place",r.location||"—"],[fr?"Motif":"Reason",r.reason||"—"]],
  noteHead:fr?"Préparation":"Before you come",
  note:preparation[l],   // the hospital's own sentence (m01.reception.appointmentPreparationFr / En)
  signs:["Réception · Reception"]};};
/** Today's appointments and the coming ones in the order of the clock; the days that have passed stand under them, so the desk never scrolls past last week. */
const todayFirst=(timeZone:string|null|undefined,today:string)=>(a:SRow,b:SRow)=>{const past=(r:SRow)=>!!r.starts_at&&(facilityDay(new Date(r.starts_at),timeZone)??"")<today;
 return Number(past(a))-Number(past(b))||(a.starts_at??"").localeCompare(b.starts_at??"");};
function AppointmentsPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const lang=ctx.lang,today=facilityDay(ctx.now,ctx.timeZone)??"",w=workflowText(lang),{preparation}=useReceptionSettings();
 const bookFor=ctx.params.get("book");
 const [tab,setTab]=useState<"cal"|"wait"|"slots">("cal"),[sel,setSel]=useState<string|null>(null);
 // The drawn forms: the page head's New appointment / Add to waiting list / Publish a slot, and the panel's Move, Cancel appointment and Offer a time.
 const [form,setForm]=useState<""|"book"|"waitadd"|"slotadd"|"move"|"cancelap"|"offer">(bookFor?"book":"");
 // The windows move with the hospital day, not with every tick of the clock.
 const [week,ahead]=useMemo(()=>[windowPage("appointments",daysAround(ctx.now,ctx.timeZone,7,31)),windowPage("slots",daysAround(ctx.now,ctx.timeZone,0,31))],[today,ctx.timeZone]);   // eslint-disable-line react-hooks/exhaustive-deps
 const cal=useSchedList("appointments",tab==="cal",week),wait=useSchedList("waitlist",tab==="wait",null,10);
 // What the doctor asked for (V100): the reason and phone of a waiting row, and follow-ups asked at discharge, which have no waiting-list entry.
 type Asked={followUpId:string;version:number;patientRef:string;dueOn:string;reason:string|null;contactPhone:string|null;status:string;stands:string};
 const followFrom=facilityDay(new Date(new Date(ctx.now).getTime()-90*86400000),ctx.timeZone)??"";
 const [followUps,setFollowUps]=useState<{rows:Asked[];more:boolean}|"failed"|null>(null);
 const readFollowUps=useCallback(async()=>{if(tab!=="wait"||!followFrom)return;
  const r=await byDueDay<Asked>(from=>getJson("/api/scheduling/proxy/follow-ups?limit="+PAGE+"&from="+from),followFrom,PAGE);
  setFollowUps(r.ok?{rows:r.rows,more:r.more}:"failed");},[tab,followFrom]);
 useEffect(()=>{void readFollowUps();},[readFollowUps]);
 useAutoRefresh(()=>void readFollowUps(),tab==="wait",60000);
 const asked=followUps&&followUps!=="failed"?followUps.rows.filter(f=>f.status==="OPEN"):[];
 const askedOf=(r:SRow)=>asked.find(f=>f.patientRef===r.patient_ref&&(!r.preferred_from||f.dueOn===facilityDay(new Date(r.preferred_from),ctx.timeZone)));
 /** The follow-up being booked from the waiting list: the booking form opens with its patient, and the new appointment is linked to it. */
 const [bookAsk,setBookAsk]=useState<Asked|null>(null);
 const slots=useSchedList("slots",tab==="slots",ahead);
 // Publish slot is offered only when the server says this viewer may publish: m02:slot_publish, or the hospital setting
 // m02.reception.mayPublishSlots is ON and the viewer books. The server holds the default and re-checks on save.
 const pub=useRead<{viewerMayPublish:boolean;viewerMayBlock?:boolean;mode?:string}>(tab==="slots"?"/api/scheduling/proxy/reception-publish-settings":null,60000,
  (v):v is {viewerMayPublish:boolean;viewerMayBlock?:boolean;mode?:string}=>!!v&&typeof (v as {viewerMayPublish?:unknown}).viewerMayPublish==="boolean");
 const mayPublish=pub.state.phase==="ready"&&pub.state.data.viewerMayPublish;
 // The hospital switched it off for reception: the page says why the buttons are gone and who can do it.
 const slotsOff=pub.state.phase==="ready"&&pub.state.data.mode==="OFF"&&!pub.state.data.viewerMayPublish;
 // Block and Unblock follow the same setting. They stay hidden only when the server says no; the server re-checks every press.
 const mayBlock=pub.state.phase!=="ready"||pub.state.data.viewerMayBlock!==false;
 const cur=tab==="cal"?cal:tab==="wait"?wait:slots;
 // Every row carries its service's code and names (V567). An older server sends slot and waiting-list rows with resource_id only: then the
 // service comes from the resources list.
 const resources=useResources();
 // Booked appointments whose doctor is away or whose shift was taken back: one line above the calendar, only when there are any.
 const gaps=useRead<{items:SRow[];hasMore?:boolean}>(tab==="cal"?"/api/scheduling/proxy/appointments/without-staff":null,60000,
  (v):v is {items:SRow[];hasMore?:boolean}=>Array.isArray((v as {items?:unknown}|null)?.items));
 const alone=gaps.state.phase==="ready"?gaps.state.data.items:[],aloneIds=new Set(alone.map(r=>r.id)),[onlyAlone,setOnlyAlone]=useState(false);
 const listed=cur.state.phase==="ready"?cur.state.data.items:[],listedIds=new Set(listed.map(r=>r.id));
 const rows=[...listed,...(cur.state.phase==="ready"&&tab==="cal"?alone.filter(r=>!listedIds.has(r.id)):[])].map((r):SRow=>{
  const x=r.resource_code||!r.resource_id?undefined:resources?.find(s=>s.id===r.resource_id);
  return x?{...r,resource_code:x.resource_code,resource_name_en:x.name_en,resource_name_fr:x.name_fr}:r;});
 const svc=(r:SRow)=>svcOf(r,lang);
 const names=useNames([...rows.map(r=>r.patient_ref),...asked.map(f=>f.patientRef)].filter((x):x is string=>!!x));
 // Slot doctor names: the slot's practitionerId (a staff reference) looked up in the staff directory. "No doctor" only when the server says the
 // slot has none (null); a name that cannot be read, or an older server that sends no such field, stays "—".
 const staffDir=useStaffDirectory();
 const doctorOf=(r:SRow)=>r.practitionerId?staffDir.find(r.practitionerId)?.displayName||"—":r.practitionerId===null?t.noDoctor:"—";
 const {said,setSaid}=useSaid();   // the drawing's toast
 const [acted,setActed]=useState(0);   // counts the commands answered, so the open panel reads its history again (a reminder changes no version)
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[slip,setSlip]=useState<SRow|null>(null);
 const keys=useRef<Record<string,string>>({});
 const block=useSlotBlock(w);
 /** One scheduling command. Its key belongs to the route and the content and is kept until a definite answer, so a retry books once. */
 async function send(route:string,body:object){
  const intent=route+"|"+JSON.stringify(body),key=(keys.current[intent]??=uuidV4());
  const r=await scheduling<{status?:string}>("POST",route,{body,idempotencyKey:key});
  if(r.ok||(r.status>=400&&r.status<500&&r.status!==401))delete keys.current[intent];
  return r;
 }
 /** One press. `confirm`: a Requested appointment is confirmed first, because scheduling lets only a confirmed one arrive or be missed; when the
  *  second command fails the row is read again as Confirmed, so the next press sends that command alone. */
 async function run(route:string,body:object,confirm?:SRow){
  setBusy(route);setError("");
  let r=confirm?await send("appointments/"+confirm.id+"/confirm",{expectedVersion:confirm.version}):null;
  if(!r||r.ok)r=await send(route,body);
  setBusy("");
  if(!r.ok)setError(r.status===409?conflictText(w,route,r.error):r.status===412?t.stale:r.status===403||r.status===404?t.forbidden:LOST_CODE.test(r.error)?t.lost:t.unknown);
  else if(route.endsWith("/reminders"))setSaid(t.reminderSaid);
  else if(route.endsWith("/accept"))setSaid(t.booked);
  setActed(n=>n+1);
  const came=r.ok&&/^appointments\/[^/]+\/arrive$/.test(route)?route.split("/")[1]:"";
  if(came){await giveNumber(came);return;}
  await Promise.all([cur.read(),gaps.read()]);
 }
 /** Drawn: Arrived gives the person today's next number at the service's check-in point and opens Confirm identity (M03, V1157). The appointment is
  *  already marked when this fails, so the message says so and its panel offers Give a queue number. One command id per appointment and point: the
  *  server answers a repeat with the same ticket. */
 const [askPoint,setAskPoint]=useState<string|null>(null),[atPoint,setAtPoint]=useState("");
 /** Gives today's queue number to a patient who came for an appointment. When the service cannot tell the consultation point, the desk is asked for it. */
 async function giveNumber(id:string,point?:string){
  const key="from-appointment|"+id+"|"+(point??"");
  setBusy("from-appointment");setError("");
  const r=await call<{arrivalId:string;queueNumber:number;state:string}>("/from-appointment",{commandId:(keys.current[key]??=uuidV4()),appointmentId:id,language:lang,...(point?{pointId:point}:{})});
  setBusy("");
  if(!r.ok){
   setSel(id);
   if(r.error==="point_required"){setAtPoint("");setAskPoint(id);}
   else setError(r.error==="appointment_not_today"||r.error==="appointment_not_arrived"||r.error==="point_inactive"||r.error==="patient_deceased"||LOST_CODE.test(r.error)?refusal(t,r):t.arriveKept);
   await cur.read();return;
  }
  delete keys.current[key];setAskPoint(null);markSaved();
  await ctx.read();
  if(r.data.state==="AWAITING_IDENTITY"&&ctx.day.kind==="ready"&&ctx.day.day.canIdentify){
   const who=rows.find(x=>x.id===id)?.patient_ref;
   ctx.go(deskHref("identify","arrival="+encodeURIComponent(r.data.arrivalId)+(who?"&patient="+encodeURIComponent(who):"")));return;
  }
  const row=rows.find(x=>x.id===id);
  setSaid(fill(t.arriveNumber,{p:row?nameOf(row):"—",n:ticketNo(r.data.queueNumber)}));
  await Promise.all([cur.read(),gaps.read()]);
 }
 const done=(saved:boolean)=>{setForm("");if(saved){setSaid(w.saved);setActed(n=>n+1);void cur.read();void gaps.read();}};
 /** After New appointment. When it answers a doctor's follow-up, the appointment is linked to it, so the doctor sees "Booked" and the desk no longer
  *  sees it as still to book. The service refuses the link when another patient was chosen in the form: the follow-up then stays on the list. */
 async function linkFollowUp(appointmentId:string){
  const ask=bookAsk;
  if(!ask)return;
  const r=await send("follow-ups/"+ask.followUpId+"/actions",{action:"LINK",expectedVersion:ask.version,appointmentId});
  if(!r.ok)setError(lang==="fr"?"Le rendez-vous est pris, mais il n’a pas été relié à la demande de suivi. Elle reste dans la liste d’attente.":"The appointment is booked, but it was not linked to the follow-up request. The request stays on the waiting list.");
 }
 const day=(iso?:string)=>iso?(facilityDay(new Date(iso),ctx.timeZone)===today?t.today:dmy(facilityDay(new Date(iso),ctx.timeZone))):"—";
 const nameOf=(r:SRow)=>r.patient_ref?names[r.patient_ref]||"—":"—";
 /** A moment as its hospital day. */
 const dayOnly=(at?:string|null)=>dmy(at?facilityDay(new Date(at),ctx.timeZone):null);
 const words=(x:T):Record<string,string>=>({...apptWords(x),
  WAITING:x.waiting,OFFERED:x.offered,BOOKED:x.booked,EXPIRED:x.expired,OPEN:x.openS,BLOCKED:x.blocked});
 const W=words(t);
 // The drawing's colours: Blocked red, Booked blue, Cancelled grey, Confirmed green like Arrived; Expired amber with the waiting states.
 const tone=(s:string):"ok"|"warn"|"urg"|"info"|"off"=>s==="BOOKED"?"info":["ARRIVED","FULFILLED","OPEN","CONFIRMED"].includes(s)?"ok":s==="CANCELLED"?"off":"warn";
 const badge=(s:string)=><Pill tone={tone(s)}>{W[s]??s}</Pill>;
 const live=(r:SRow)=>r.status==="REQUESTED"||r.status==="CONFIRMED",isToday=(r:SRow)=>!!r.starts_at&&facilityDay(new Date(r.starts_at),ctx.timeZone)===today;
 const btn=(route:string,label:string,icon:LucideIcon,primary?:boolean,body:object={},hook?:string,confirm?:SRow)=>{const I=icon;   // hook: optional data-reception-* test attribute; confirm: see run()
  return <button type="button" className={primary?"button-primary":"button-secondary"} disabled={busy!==""} aria-busy={busy===route||undefined} onClick={()=>void run(route,body,confirm)} {...(hook?{[hook]:""}:{})}><I aria-hidden="true"/><span>{label}</span></button>;};
 const toggle=(f:typeof form,label:string,icon:LucideIcon,primary?:boolean)=>{const I=icon;
  return <button type="button" className={primary?"button-primary":"button-secondary"} aria-expanded={form===f} onClick={()=>{setBookAsk(null);setForm(form===f?"":f);}} data-reception-form-open={f}><I aria-hidden="true"/><span>{label}</span></button>;};
 /** Arrived and Did not come, for a Requested or Confirmed appointment of today, as drawn. */
 const stepBtn=(r:SRow,action:"arrive"|"no-show",label:string,icon:LucideIcon,primary?:boolean)=>{const first=r.status==="REQUESTED";
  return btn("appointments/"+r.id+"/"+action,label,icon,primary,{expectedVersion:first?r.version+1:r.version},undefined,first?r:undefined);};
 /** An appointment of today marked Arrived that holds no number yet (marked elsewhere, or its number failed). Not offered when the day's list was cut. */
 const noNumber=(r:SRow)=>r.status==="ARRIVED"&&isToday(r)&&ctx.day.kind==="ready"&&!ctx.day.day.truncated&&ctx.day.day.canRegister
  &&!ctx.day.day.arrivals.some(a=>a.state!=="CANCELLED"&&(a.appointmentId===r.id||!!r.patient_ref&&a.patientId===r.patient_ref));
 /** The service has no check-in point in the hospital's settings: reception chooses where the patient waits. */
 const pointForm=(r:SRow)=><FormCard title={t.arriveAt} data="appointment-point" actions={<>
   <button type="button" className="button-secondary" onClick={()=>setAskPoint(null)}><X aria-hidden="true"/><span>{t.cancel}</span></button>
   <button type="button" className="button-primary" disabled={busy!==""||!atPoint} onClick={()=>void giveNumber(r.id,atPoint)}><Check aria-hidden="true"/><span>{t.arriveAt}</span></button></>}>
  <p className="g">{t.arrivePoint}</p>
  <Field label={t.service}><select className="in" value={atPoint} onChange={e=>setAtPoint(e.target.value)}><option value="">{t.choose}</option>
   {pointsOf(ctx).map(p=><option key={p.pointId} value={p.pointId}>{roomLabel(p,lang)}</option>)}</select></Field>
  <NeedPoint ctx={ctx}/><RoomNote rooms={pointsOf(ctx)} chosen={atPoint} lang={lang}/>
 </FormCard>;
 const apptPanel=(r:SRow)=><ApptPanel key={r.id} r={r} t={t} lang={lang} acted={acted} staffName={id=>staffDir.find(id)?.displayName||""} name={nameOf(r)} badge={badge(r.status)}
  when={r.starts_at?dmy(facilityDay(new Date(r.starts_at),ctx.timeZone))+" "+time(r.starts_at):"—"}
  acts={<>{r.status==="REQUESTED"&&btn("appointments/"+r.id+"/confirm",t.apConfirm,Check,true,{expectedVersion:r.version},"data-reception-appt-confirm")}
   {live(r)&&isToday(r)&&stepBtn(r,"arrive",t.arrivedS,UserCheck,true)}
   {noNumber(r)&&askPoint!==r.id&&<button type="button" className="button-primary" disabled={busy!==""} aria-busy={busy==="from-appointment"||undefined} onClick={()=>void giveNumber(r.id)} data-reception-appt-number><UserCheck aria-hidden="true"/><span>{t.arriveAt}</span></button>}
   {r.status==="ARRIVED"&&btn("appointments/"+r.id+"/fulfil",t.markDone,CheckCheck,false,{expectedVersion:r.version})}
   {live(r)&&toggle("move",t.move,Calendar)}
   {live(r)&&toggle("cancelap",t.cancelAppt,X)}
   {live(r)&&(isToday(r)||!!r.starts_at&&Date.parse(r.starts_at)<ctx.now.getTime())&&stepBtn(r,"no-show",t.noShow,UserX)}
   {r.status==="NO_SHOW"&&isToday(r)&&btn("appointments/"+r.id+"/arrive",t.arrivedS,UserCheck,true,{expectedVersion:r.version},"data-reception-late-arrival")}
   {/* As drawn, for a Requested or Confirmed appointment: reception phoned the patient and records it; nothing is sent. */}
   {live(r)&&btn("appointments/"+r.id+"/reminders",t.remind,Bell,false,{method:"PHONE"},"data-reception-appt-remind")}
   {(live(r)||r.status==="ARRIVED")&&<button type="button" className="button-secondary" onClick={()=>setSlip(r)} data-reception-print="appointment-slip"><Printer aria-hidden="true"/><span>{t.printSlip}</span></button>}</>}
  form={askPoint===r.id&&r.status==="ARRIVED"?pointForm(r):form==="move"?<MoveForm key={r.id} r={r as WRow} name={nameOf(r)} t={w} timeZone={ctx.timeZone} onDone={done}/>
   :form==="cancelap"?<CancelForm key={r.id} r={r as WRow} name={nameOf(r)} when={time(r.starts_at)} t={w} onDone={done}/>:null}/>;
 let body:ReactNode;
 if(cur.state.phase!=="ready")body=<Card><Problem text={why(t,cur.state.phase)} retry={cur.state.phase==="failed"?()=>void cur.read():undefined} t={t}/></Card>;
 else if(tab==="cal"){
  const todays=rows.filter(isToday);
  body=<>{alone.length>0&&<Note tone="warn" role="status"><span data-appointments-alone>{t.aloneN(alone.length+(gaps.state.phase==="ready"&&gaps.state.data.hasMore?"+":""))} </span>
    <button type="button" className="button-secondary" aria-pressed={onlyAlone} onClick={()=>{setOnlyAlone(x=>!x);setSel(null);}}><Calendar aria-hidden="true"/><span>{onlyAlone?t.aloneAll:t.aloneShow}</span></button></Note>}
   {gaps.state.phase==="failed"&&<Note>{t.aloneFailed}</Note>}
   <List rows={rows.filter(r=>!onlyAlone||!alone.length||aloneIds.has(r.id)).sort(todayFirst(ctx.timeZone,today))} rowKey={r=>r.id} lang={lang} data="calendar" sel={sel} onSel={k=>{setSel(k);if(form==="move"||form==="cancelap")setForm("");}} panel={apptPanel}
   chips={[["REQUESTED",t.requested],["CONFIRMED",t.confirmed],["ARRIVED",t.arrivedS],["FULFILLED",t.completed],["CANCELLED",t.cancelled],["NO_SHOW",t.missed]]} chipOf={r=>r.status}
   search={r=>[nameOf(r),r.patient_ref?recordNumber(r.patient_ref):"",svc(r),r.resource_code,r.reason??"",r.id].join(" ")}
   cols={[{t:t.when,f:r=><><b>{time(r.starts_at)}</b><small>{day(r.starts_at)}</small></>,sort:r=>r.starts_at??""},
    {t:t.patient,f:r=><Who name={nameOf(r)} sub={r.patient_ref?recordNumber(r.patient_ref):""}/>,sort:r=>nameOf(r)},
    {t:t.service,f:r=><>{svc(r)}{r.reason&&<small>{r.reason}</small>}</>,sort:svc},
    {t:t.state,f:r=>badge(r.status),sort:r=>r.status},
    {t:t.action,f:r=>live(r)&&isToday(r)?stepBtn(r,"arrive",t.arrivedS,UserCheck,true)
     :<button type="button" className="button-secondary" onClick={()=>{setSel(r.id);setForm("");}}><Eye aria-hidden="true"/><span>{t.open}</span></button>}]}/>
   {grid(<Chart key="s" title={t.apptsToday} sub={t.byState}><Donut rows={countBy(todays,r=>W[r.status]??r.status)} label={t.apptsToday} t={t}/></Chart>,
    <Chart key="b" title={t.bookings} sub={cur.more?t.shownOnly:t.allDates}><HBars rows={countBy(rows,svc)} t={t}/></Chart>)}</>;
 }else if(tab==="wait")body=<List rows={rows} rowKey={r=>r.id} lang={lang} data="waitlist" sel={sel} onSel={k=>{setSel(k);if(form==="offer")setForm("");}}
   chips={[["WAITING",t.waiting],["OFFERED",t.offered],["BOOKED",t.booked],["EXPIRED",t.expired],["CANCELLED",t.cancelled]]} chipOf={r=>r.status}
   search={r=>[nameOf(r),r.patient_ref?recordNumber(r.patient_ref):""].join(" ")}
   panel={r=><><h2>{nameOf(r)}</h2>{badge(r.status)}<Kv rows={[[t.number,r.id.slice(0,8).toUpperCase()],[t.service,svc(r)],[t.priority,String(r.priority??"—")],
    [t.wanted,dayOnly(r.preferred_from)+(lang==="fr"?" au ":" to ")+dayOnly(r.preferred_until)],
    ...((a):[string,ReactNode][]=>a?[[lang==="fr"?"Motif":"Reason",a.reason||"—"],[lang==="fr"?"Téléphone":"Phone",a.contactPhone?<a key="tel" href={"tel:"+a.contactPhone}>{a.contactPhone}</a>:"—"]]:[])(askedOf(r)),
    ...(r.offered_slot_id?[[t.offered,<OfferedAt key={r.offered_slot_id} slotId={r.offered_slot_id} timeZone={ctx.timeZone}/>] as [string,ReactNode]]:[]),...(r.offer_expires_at?[[t.answerBefore,dayOnly(r.offer_expires_at)] as [string,string]]:[])]}/>
    <Row>{r.status==="WAITING"&&toggle("offer",t.offerTime,Send,true)}
     {r.status==="OFFERED"&&<>{btn("waitlist/"+r.id+"/accept",t.accepts,Check,true,{expectedVersion:r.version})}{btn("waitlist/"+r.id+"/expire",t.offerExpired,Hourglass,false,{expectedVersion:r.version})}</>}
     {/* One press, as drawn. The service needs a governed closure reason: the desk takes a patient off the list at the patient's request. */}
     {(r.status==="WAITING"||r.status==="OFFERED")&&btn("waitlist/"+r.id+"/cancel",t.removeWait,X,false,{expectedVersion:r.version,reasonCode:"PATIENT_REQUEST"})}</Row>
    {form==="offer"&&r.status==="WAITING"&&<OfferForm key={r.id} r={r as WRow} t={w} timeZone={ctx.timeZone} onDone={done}/>}</>}
   cols={[{t:t.priority,f:r=><b>{r.priority??"—"}</b>,sort:r=>String(r.priority??9)},{t:t.patient,f:r=><Who name={nameOf(r)} sub={r.patient_ref?recordNumber(r.patient_ref):""}/>,sort:r=>nameOf(r)},
    {t:t.service,f:svc},{t:t.wanted,f:r=>dayOnly(r.preferred_from)+" – "+dayOnly(r.preferred_until),sort:r=>r.preferred_from??""},
    {t:t.state,f:r=>badge(r.status)},{t:t.action,f:r=><button type="button" className="button-secondary" onClick={()=>{setSel(r.id);setForm("");}}><Eye aria-hidden="true"/><span>{t.open}</span></button>}]}/>;
 else body=<List rows={rows} rowKey={r=>r.id} rowIds lang={lang} data="slots"
   chips={[["OPEN",t.openS],["BLOCKED",t.blocked]]} chipOf={r=>r.status} search={r=>[svc(r),r.resource_code,day(r.starts_at)].join(" ")}
   cols={[{t:t.date,f:r=>day(r.starts_at),sort:r=>r.starts_at??""},{t:t.time,f:r=><b>{time(r.starts_at)} – {time(r.ends_at)}</b>,sort:r=>r.starts_at??""},{t:t.service,f:svc},
    {t:t.doctor,f:r=>doctorOf(r),sort:r=>doctorOf(r)},{t:t.state,f:r=>badge(r.status)},
    {t:t.action,f:r=>!mayBlock?"—":r.status==="BLOCKED"?btn("slots/"+r.id+"/unblock",t.unblock,LockOpen,false,{expectedVersion:r.version})
     :r.status==="OPEN"?<button type="button" className="button-secondary" data-reception-slot-block disabled={busy!==""} onClick={()=>{setBusy("block");setError("");void block(r as WRow).then(x=>{setBusy("");if(!x.ok)setError(x.message);void cur.read();});}}><Lock aria-hidden="true"/><span>{t.block}</span></button>:"—"}]}/>;
 // Follow-ups a doctor asked for that are on no waiting-list row (after a discharge): the desk books them from here.
 if(tab==="wait"){
  const paired=new Set(rows.map(r=>askedOf(r)?.followUpId)),alone=cur.state.phase==="ready"?asked.filter(f=>!paired.has(f.followUpId)&&(f.stands==="DUE"||f.stands==="MISSED")):[];
  if(alone.length)body=<>{body}<h2>{lang==="fr"?"Suivis demandés par un médecin":"Follow-ups asked by a doctor"}</h2>
   <List rows={alone} rowKey={f=>f.followUpId} lang={lang} data="follow-ups" search={f=>[names[f.patientRef]||"",recordNumber(f.patientRef),f.reason??""].join(" ")}
    cols={[{t:t.patient,f:f=><Who name={names[f.patientRef]||"—"} sub={recordNumber(f.patientRef)}/>,sort:f=>names[f.patientRef]||""},
     {t:t.wanted,f:f=>dmy(f.dueOn),sort:f=>f.dueOn},{t:lang==="fr"?"Motif":"Reason",f:f=>f.reason||"—"},
     {t:lang==="fr"?"Téléphone":"Phone",f:f=>f.contactPhone?<a href={"tel:"+f.contactPhone}>{f.contactPhone}</a>:"—"},
     {t:t.action,f:f=><button type="button" className="button-secondary" onClick={()=>{setBookAsk(f);setSel(null);setTab("cal");setForm("book");}}><Calendar aria-hidden="true"/><span>{t.bookFor}</span></button>}]}/></>;
 }
 const lead=tab==="cal"?toggle("book",t.newAppt,Plus,true):tab==="wait"?toggle("waitadd",t.addWait,Plus,true):mayPublish?toggle("slotadd",t.publishSlot,Plus,true):null;
 return <>
  <Head icon={Calendar} title={t.appointments} sub={t.apptsSub} acts={<>{lead}{tab==="cal"&&<SheetButton label={t.printApptList} lang={lang} disabled={cur.state.phase!=="ready"} make={apptListSheet(rows.filter(isToday),nameOf,today)}/>}</>}/>
  {form==="book"&&tab==="cal"&&<BookForm lang={lang} t={w} timeZone={ctx.timeZone} key={bookAsk?.followUpId??"new"} patient={bookAsk?.patientRef??bookFor??undefined} onBooked={id=>void linkFollowUp(id)} onDone={saved=>{setBookAsk(null);done(saved);}}/>}
  {form==="waitadd"&&tab==="wait"&&<WaitForm lang={lang} t={w} timeZone={ctx.timeZone} onDone={done}/>}
  {form==="slotadd"&&tab==="slots"&&mayPublish&&<SlotForm lang={lang} t={w} timeZone={ctx.timeZone} onDone={done}/>}
  <Tabs tabs={[["cal",t.calendar],["wait",t.waitList],["slots",t.slots]]} hooks={{cal:"calendar",wait:"waitlist",slots:"slots"}} value={tab} onChange={k=>{setTab(k);setSel(null);setError("");setForm("");setBookAsk(null);}}/>
  {error&&<p className="cx-note urg" role="alert">{error}</p>}
  {tab==="slots"&&slotsOff&&<Note role="status">{t.slotsOff}</Note>}
  {body}
  {tab==="wait"&&(followUps==="failed"||followUps?.more)&&<Note>{followUps==="failed"?t.followFailed:t.followCut}</Note>}
  {cur.state.phase==="ready"&&cur.more&&<Row><button type="button" className="button-secondary" onClick={()=>void cur.readMore()} data-appointments-more><Plus aria-hidden="true"/><span>{t.showMore}</span></button></Row>}
  <Said text={said}/>
  {slip&&<SheetDialog make={slipSheet(slip,nameOf(slip),preparation,ctx.timeZone)} lang={lang} paper="A5" onClose={()=>setSlip(null)}/>}
 </>;
}
/** The date and time offered to a patient on the waiting list, read from the offered slot. */
function OfferedAt({slotId,timeZone}:{slotId:string;timeZone?:string|null}){
 const {state}=useRead<{starts_at?:string}>("/api/scheduling/proxy/slots/"+slotId);
 const at=state.phase==="ready"?state.data.starts_at:undefined;
 return <>{at?dmy(facilityDay(new Date(at),timeZone))+" "+time(at):"—"}</>;
}
/** The appointment history in the drawing's sentences, by the audit action scheduling writes; other actions keep the shared words. */
const APPT_HISTORY:Record<Lang,Record<string,string>>={
 en:{REQUEST:"Booked",CONFIRMED:"Confirmed",ARRIVED:"Arrived",FULFILLED:"Completed",CANCELLED:"Cancelled",NO_SHOW:"Marked as did not come",RESCHEDULE:"Moved",REMINDER_REQUESTED:"Reminder recorded"},
 fr:{REQUEST:"Réservé",CONFIRMED:"Confirmé",ARRIVED:"Arrivé",FULFILLED:"Terminé",CANCELLED:"Annulé",NO_SHOW:"Noté comme non venu",RESCHEDULE:"Déplacé",REMINDER_REQUESTED:"Rappel noté"}};
/** actor_id is sent only to viewers who may read patients (m02:read_patient). */
type ApptEvent={action:string;created_at:string;actor_id?:string|null;reason_code?:string|null};
/** The record number of a patient, leading to the record: no further button beside the steps. */
function RecordLink({id}:{id:string}){const href=deskHref("patients","patient="+encodeURIComponent(id));return <Link href={href} data-reception-record-link onClick={e=>workspaceNavigationIntent(e,href)}>{recordNumber(id)}</Link>;}
/** acted: changes after each command, so the history is read again. staffName: the name behind a staff reference, "" when unknown. */
function ApptPanel({r,t,lang,acted,staffName,name,badge,when,acts,form}:{r:SRow;t:T;lang:Lang;acted:number;staffName:(ref:string)=>string;name:string;badge:ReactNode;when:string;acts:ReactNode;form?:ReactNode}){
 const {state,read}=useRead<{events:ApptEvent[]}>("/api/scheduling/proxy/appointments/"+r.id+"/history?limit=50",0,(v):v is {events:ApptEvent[]}=>!!v&&Array.isArray((v as {events?:unknown}).events));
 useEffect(()=>{if(acted)void read();},[acted,read]);
 const sentence=(e:ApptEvent)=>{const by=e.actor_id?staffName(e.actor_id):"";
  // PHONE on a reminder is how it was given, not a reason; a move or a cancellation ends with its reason, as drawn.
  const phoned=e.action==="REMINDER_REQUESTED"&&e.reason_code==="PHONE",reason=phoned?"":historyReason(workflowText(lang),lang,e.action,e.reason_code);
  return (phoned?(lang==="fr"?"Rappel par téléphone noté":"Reminder by phone recorded"):APPT_HISTORY[lang][e.action]??historyLabel(e.action,lang)??e.action.charAt(0)+e.action.slice(1).toLowerCase().replace(/_/g," "))
   +(by?(lang==="fr"?" par ":" by ")+by:"")+(reason?(lang==="fr"?" : ":": ")+reason:"");};
 return <div data-reception-appt-panel><h2>{name}</h2>{badge}
  <Kv rows={[[t.number,r.id.slice(0,8).toUpperCase()],[t.record,r.patient_ref?<RecordLink key="r" id={r.patient_ref}/>:"—"],[t.when,when],[t.service,svcOf(r,lang)],[t.where,r.location||"—"],[t.reason,r.reason||"—"],
   // The number of reminders recorded, counted in the history; unreadable stays "—".
   [t.reminders,state.phase==="ready"?String(state.data.events.filter(e=>e.action==="REMINDER_REQUESTED").length):"—"]]}/>
  <Row>{acts}</Row>{form}
  <h3 className="cx-h">{t.history}</h3>
  {state.phase!=="ready"?<p className="g">{why(t,state.phase)}</p>:state.data.events.map((e,k)=><div key={k} className="cx-line"><span>{dmy(facilityDay(e.created_at,facilityZone()))} {time(e.created_at)} · {sentence(e)}</span></div>)}
 </div>;
}

/* ---------------- Today's queue ---------------- */
function QueuePage({ctx,t}:{ctx:DeskCtx;t:T}){
 const {emergencyMark}=useReceptionSettings();   // m01.reception.emergencyMark: shown by default, a patient-safety cue
 const lang=ctx.lang,q=useQueueDesk(ctx,t),all=useLinkedNames(arrivalsOf(ctx.day),ctx),
  // R3: a visit whose payment answer is not read yet is not in the queue: it comes in once it is known to be waiting.
  list=all.filter(a=>["waiting","called","seen","removed"].includes(stepOf(a))&&!payUnknown(a));
 usePayWatch(all,ctx.read);
 const [removing,setRemoving]=useState<Arrival|null>(null),[sel,setSel]=useState<string|null>(null);
 // The doors for the printed paper list (the same shared read as the Service cells); read again when the points change.
 const [places,setPlaces]=useState<Map<string,{door:string|null}>|null>(null);
 useEffect(()=>{let live=true;void readPlaces(false).then(m=>{if(live)setPlaces(m);});return()=>{live=false;};},[ctx.points]);
 /** Paid, Insurance, Later (emergency), or a dash while no payment answer or choice is known. */
 const pay=(a:Arrival)=>{const p=panelPay(a,entryOf(a,q.entries),t,lang);return p===t.notChosen?"—":p;};
 const step=(a:Arrival)=>shownStep(a,q.entries);
 const cols:Col<Arrival>[]=[
  {t:t.number,f:a=><b data-reception-queue-number>{ticketNo(a.queueNumber)}</b>,sort:a=>String(a.queueNumber).padStart(6,"0")},
  {t:t.person,f:a=><Who name={a.declaredName||"—"} sub={a.patientId?recordNumber(a.patientId):""}/>,sort:a=>a.declaredName??""},
  {t:t.service,f:a=><>{(lang==="fr"?a.pointNameFr:a.pointNameEn)||"—"}<small><PlaceText pointId={a.pointId} points={ctx.points} lang={lang}/></small></>,sort:a=>a.pointNameEn??""},
  {t:t.payment,f:pay},
  {t:t.state,f:a=><><Pill tone={toneOf(step(a))}>{t[step(a)]}</Pill>{emergencyMark&&a.visitType==="EMERGENCY"&&<> <Pill tone="crit">{t.visitTypes[2]}</Pill></>}</>},
  {t:t.action,f:a=><ArrivalActions a={a} ctx={ctx} t={t} q={q} onRemove={setRemoving}/>}];
 return <>
  <Head icon={Users} title={t.queue} sub={t.queueSub} acts={<><Go href={deskHref("screen")} icon={Tv}>{t.screen}</Go><SheetButton doc="queue-list" label={t.printQueue} make={queueSheet(list,q.entries,places)} lang={lang} disabled={ctx.day.kind!=="ready"}/></>}/>
  {removing&&<RemoveForm a={removing} ctx={ctx} t={t} q={q} onDone={()=>setRemoving(null)}/>}
  {q.error&&!removing&&<p className="cx-note urg" role="alert">{q.error}</p>}
  {ctx.day.kind!=="ready"?<DayProblem ctx={ctx} t={t}/>
   :<List rows={[...list].sort((a,b)=>a.queueNumber-b.queueNumber)} cols={cols} rowKey={a=>a.arrivalId} urgent={a=>emergencyMark&&a.visitType==="EMERGENCY"} lang={lang} empty={t.empty} data="queue" sel={sel} onSel={setSel}
     panel={a=><ArrivalPanel a={a} ctx={ctx} t={t} q={q} onRemove={setRemoving}/>}
     chips={(["waiting","called","seen","removed"] as Step[]).map(s=>[s,t[s]] as [string,string])} chipOf={step} search={a=>[ticketNo(a.queueNumber),a.declaredName,saidName(a),a.patientId?recordNumber(a.patientId):""].join(" ")}/>}
  {grid(<div key="p">{ctx.charts.byPoint}</div>,<StateChart key="s" ctx={ctx} t={t}/>)}
  <Said text={q.said}/>
 </>;
}

/* ---------------- Patient search (Patients, Patient documents) ---------------- */
/** The registry searches by name (and date of birth): the list's search box sends the words to it once they are long enough. */
function useSearch(){
 const [state,setState]=useState<null|"loading"|"failed"|Match[]>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),run=useRef(0);
 function search(q:string){
  if(timer.current)clearTimeout(timer.current);
  const words=q.trim();
  if(words.length<2){setState(null);return;}
  timer.current=setTimeout(()=>{const n=++run.current;setState("loading");void searchPatients(words).then(m=>{if(n===run.current)setState(m??"failed");});},400);
 }
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 return {state,search};
}
const STATUS_WORD=(t:T,s:string|null)=>s==="VERIFIED"?t.verified:s==="MERGED"?t.merged:t.provisional;
const statusTone=(s:string|null):"ok"|"warn"|"urg"=>s==="VERIFIED"?"ok":s==="MERGED"?"urg":"warn";
/** Born, as drawn: the date, "40 years (estimated)" for an age-only record, "Unknown" when the record says neither; "—" when it could not be read. */
const bornText=(t:T,p:{name:string|null;dob:string|null;age?:number|null})=>p.dob?dmy(p.dob):p.age!=null?fill(t.estAge,{n:String(p.age)}):p.name?t.unknownB:"—";
/** The Health ID link from OHN (programmes): read only, never created here. Unreadable shows "—", never "Not linked". The desk reads it with its own
 * right while the hospital's setting "Reception sees the patient's Health ID" is on; with it off the service answers shown:false, which is unreadable too. */
type HealthIdLink=""|"LINKED"|"PROPOSED"|"NONE";
const healthIdWord=(t:T,s:HealthIdLink)=>s==="LINKED"?t.linkedOhn:s==="PROPOSED"?t.proposed:s==="NONE"?t.notLinkedOhn:"";
function useHealthIdLink(patientId:string):HealthIdLink{
 const may=useMayRead("healthIds");
 const {state}=useRead<{items:{status:string}[];shown?:boolean}>(may?"/api/programmes/proxy/identity/health-id-links?patientRef="+encodeURIComponent(patientId):null,0,(v):v is {items:{status:string}[];shown?:boolean}=>!!v&&Array.isArray((v as {items?:unknown}).items));
 if(state.phase!=="ready"||state.data.shown===false)return "";
 // Only the OHN link counts here. It stays in force until its removal is approved; a refused or ended one is no link.
 return state.data.items.some(x=>x.status==="LINKED"||x.status==="UNLINK_PROPOSED")?"LINKED":state.data.items.some(x=>x.status==="PROPOSED")?"PROPOSED":"NONE";
}
type CountsBody={total:number;byState:Record<string,number>;bySex:Record<string,number>};
const isCounts=(v:unknown):v is CountsBody=>!!v&&typeof v==="object"&&typeof (v as {total?:unknown}).total==="number"
 &&!!(v as CountsBody).byState&&!!(v as CountsBody).bySex;
/** Records by state and by sex from the registry counts read (every record of this facility; counts only, no patient leaves). */
function RegistryCounts({t,charts}:{t:T;charts:"state"|"sex"|"both"}){
 const {state,read}=useRead<CountsBody>("/api/registry/proxy/counts",0,isCounts);
 const problem=(title:string,sub:string)=><Chart key={title} title={title} sub={sub}><Problem text={why(t,state.phase)} retry={state.phase==="failed"?()=>void read():undefined} t={t}/></Chart>;
 if(state.phase!=="ready")return charts==="state"?problem(t.byRecordState,t.everyRecord):charts==="sex"?problem(t.byRecordSex,t.everyRecord)
  :<>{problem(t.byRecordState,t.everyRecord)}{problem(t.byRecordSex,t.everyRecord)}</>;
 const d=state.data,order=["VERIFIED","PROVISIONAL","MERGED"];
 const stateRows=[...order.filter(s=>d.byState[s]),...Object.keys(d.byState).filter(s=>!order.includes(s))]
  .map(s=>[STATUS_WORD(t,s),d.byState[s]] as [string,number]).filter(x=>x[1]>0);
 const sexRows:[string,number][]=[[t.female,d.bySex.female??0] as [string,number],[t.male,d.bySex.male??0] as [string,number],...(d.bySex.notRecorded?[[t.notRecorded,d.bySex.notRecorded] as [string,number]]:[])]
  .filter(x=>x[1]>0);
 const stateChart=<Chart key="s" title={t.byRecordState} sub={t.everyRecord}><Donut rows={stateRows} label={t.byRecordState} t={t}/></Chart>;
 const sexChart=<Chart key="x" title={t.byRecordSex} sub={t.everyRecord}><Donut rows={sexRows} label={t.byRecordSex} t={t}/></Chart>;
 return charts==="state"?stateChart:charts==="sex"?sexChart:<>{stateChart}{sexChart}</>;
}
/**
 * The drawn Consent row of the patient panel, from the patient's consent for care (M32, GET care-consents?subjectRef=<patient>).
 * An unreadable or absent record shows "—", never an invented state.
 */
type ConsentState=""|"ACTIVE"|"RELATIVE"|"REVOKED"|"PENDING";
const consentWord=(t:T,s:ConsentState)=>s==="ACTIVE"?t.consents[0]:s==="RELATIVE"?t.consents[1]:s==="REVOKED"?t.consentRevoked:s==="PENDING"?t.consentPending:"";
function useConsentState(patientId:string,tick=0):ConsentState{
 const [state,setState]=useState<ConsentState>("");
 useEffect(()=>{let live=true;setState("");
  void privacyCall<CareConsent>("GET","care-consents",{query:{subjectRef:patientId}}).then(r=>{
   // Kept as a guard: an answer about another patient is never shown.
   if(!live||!r.ok||r.data?.subjectRef!==patientId)return;
   const s=r.data.state;
   setState(s==="RECORDED"?(r.data.givenBy==="RELATIVE"?"RELATIVE":"ACTIVE"):s==="REFUSED"?"REVOKED":s==="NOT_RECORDED"?"":"PENDING");});
  return()=>{live=false;};},[patientId,tick]);
 return state;
}
/** What the drawn registration form prints about one patient; an empty value prints the drawn dotted line. */
type RegistrationFacts={patientId:string;name:string|null;alias?:string;born:(t:T)=>string;sex:string|null;language?:string|null;phone:string|null;town?:string;kin?:string;kinPhone?:string;idDoc?:(l:Lang)=>string;consent:ConsentState};
/** The drawn registration form (HT-PAT-004): eleven labels and values without a heading row, the declaration and two signature lines. */
function registrationSheet(f:RegistrationFacts){
 return (l:Lang):Sheet=>{
  const x=PL(l),fr=l==="fr",v=(s:string|null|undefined)=>s?.trim()??"";
  const rows=[[fr?"Nom":"Name",v(f.name)],[fr?"Autre nom":"Also known as",v(f.alias)],[fr?"Né(e) le":"Born",v(f.born(x))],[fr?"Sexe":"Sex",v(sexShort(f.sex,l))],
    [fr?"Langue":"Language",v(f.language==="en"?x.english:f.language==="fr"?"Français":"")],[fr?"Téléphone":"Phone",v(f.phone)],[fr?"Ville et quartier":"Town and quarter",v(f.town)],
    [fr?"Proche":"Next of kin",v(f.kin)],[fr?"Téléphone du proche":"Next of kin phone",v(f.kinPhone)],[fr?"Pièce d’identité":"Identity document",v(f.idDoc?.(l))],[fr?"Consentement":"Consent",v(consentWord(x,f.consent))]];
  return {title:fr?"Fiche d’enregistrement":"Registration form",file:slug("registration-"+recordNumber(f.patientId)),number:recordNumber(f.patientId),head:[],rows,
   note:fr?"Je déclare que ces renseignements sont exacts.":"I declare that these details are correct.",signs:["Patient ou tuteur · Patient or guardian","Réception · Reception"]};};
}
/** The seven drawn rows of the patient identity card, in one language. */
function cardSheet(f:{patientId:string;name:string|null;born:(t:T)=>string;sex:string|null;phone:string|null;healthId:HealthIdLink;status:string|null}){
 return (l:Lang):Sheet=>{
  const x=PL(l),fr=l==="fr",v=(s:string|null)=>s?.trim()??"";
  const rows=[[fr?"Nom":"Name",v(f.name)],[fr?"Né(e) le":"Born",v(f.born(x))],[fr?"Sexe":"Sex",v(sexShort(f.sex,l))],[fr?"Dossier":"Record",recordNumber(f.patientId)],[fr?"Téléphone":"Phone",v(f.phone)],
    [fr?"Identifiant santé (OHN)":"Health ID (OHN)",v(healthIdWord(x,f.healthId))],[fr?"État":"Record state",STATUS_WORD(x,f.status)]];
  return {title:docTitle("card",l),file:slug("card-"+recordNumber(f.patientId)),number:recordNumber(f.patientId),head:[],rows,
   signs:["Réception · Reception"],record:{documentType:"PATIENT_CARD",subjectRef:f.patientId}};};
}
const VISIT_LIST={
 en:{title:"Appointments and visits",none:"No appointment and no visit today.",failed:"The appointments could not be read.",today:"Today",earlier:"Consultation ended",more:"Older appointments are not listed here."},
 fr:{title:"Rendez-vous et passages",none:"Aucun rendez-vous et aucun passage aujourd’hui.",failed:"Les rendez-vous n’ont pas pu être lus.",today:"Aujourd’hui",earlier:"Consultation terminée",more:"Les rendez-vous plus anciens ne sont pas listés ici."}} as const;
const PATIENT_VISITS=8;
/** What this patient has at the hospital: today's ticket, the appointments (newest first) and the finished consultations still open to a follow-up. Read only. */
function PatientVisits({patientId,ctx,t}:{patientId:string;ctx:DeskCtx;t:T}){
 const lang=ctx.lang,w=VISIT_LIST[lang],may=ctx.can?.("M02")??false,earlier=useEarlierVisits(patientId);
 const {state}=useRead<{items:SRow[];nextCursor?:string}>(may?"/api/scheduling/proxy/appointments/page?limit=50&patient="+encodeURIComponent(patientId):null,0,isPage);
 const words:Record<string,string>={REQUESTED:t.requested,CONFIRMED:t.confirmed,ARRIVED:t.arrivedS,FULFILLED:t.completed,CANCELLED:t.cancelled,NO_SHOW:t.missed};
 const today=arrivalsOf(ctx.day).filter(a=>a.patientId?.toLowerCase()===patientId.toLowerCase());
 const all=state.phase==="ready"?[...state.data.items].sort((a,b)=>(b.starts_at??"").localeCompare(a.starts_at??"")):[],booked=all.slice(0,PATIENT_VISITS),past=earlier?.visits??[];
 const point=(id:string)=>{const p=pointsOf(ctx).find(x=>x.pointId===id);return p?(lang==="fr"?p.nameFr:p.nameEn):"";};
 return <div data-reception-visits=""><h3 className="cx-h">{w.title}</h3>
  {today.map(a=><div key={a.arrivalId} className="cx-line"><span>{(ctx.day.kind==="ready"&&earlierDay(a,ctx.day.day,lang))||w.today} {time(a.recordedAt)} · {ticketNo(a.queueNumber)} · {(lang==="fr"?a.pointNameFr:a.pointNameEn)||"—"}</span><b><Pill tone={toneOf(stepOf(a))}>{t[stepOf(a)]}</Pill></b></div>)}
  {booked.map(r=><div key={r.id} className="cx-line"><span>{r.starts_at?dmy(facilityDay(new Date(r.starts_at),ctx.timeZone))+" "+time(r.starts_at):"—"} · {svcOf(r,lang)}</span><b>{words[r.status]??r.status}</b></div>)}
  {past.map(v=><div key={v.pointId+v.endedAt} className="cx-line"><span>{dmy(facilityDay(new Date(v.endedAt),ctx.timeZone))}{point(v.pointId)?" · "+point(v.pointId):""}</span><b>{w.earlier}</b></div>)}
  {/* Arrivals not read are said, never taken for "no visit today". */ctx.day.kind!=="ready"&&<p className="g">{w.today+(lang==="fr"?" : ":": ")+ctx.why}</p>}
  {state.phase==="failed"?<p className="g">{w.failed}</p>:state.phase==="loading"?<p className="g">{t.loading}</p>:!today.length&&!booked.length&&!past.length&&may&&ctx.day.kind==="ready"&&<p className="g">{w.none}</p>}
  {state.phase==="ready"&&(all.length>booked.length||!!state.data.nextCursor)&&<p className="g">{w.more}</p>}
 </div>;
}
/** One patient at the desk: details, other registry values and family links, read from the registry. */
function PatientPanel({p,ctx,t,onChanged}:{p:Match;ctx:DeskCtx;t:T;onChanged:()=>void}){
 const lang=ctx.lang,w=workflowText(lang);
 const {state,read}=useRead<{items:AttributeItem[];family?:FamilyRecord[]}>("/api/registry/proxy/attributes/"+p.patientId,0,(v):v is {items:AttributeItem[];family?:FamilyRecord[]}=>!!v&&Array.isArray((v as {items?:unknown}).items));
 const {d,read:reread}=useDetail(p.patientId);
 const detail=d&&d!=="failed"?d:null;
 const [form,setForm]=useState<""|"correct"|"verify">(""),[card,setCard]=useState(false);
 const [consentTick,setConsentTick]=useState(0);
 const {said,setSaid}=useSaid(),consent=useConsentState(p.patientId,consentTick),healthId=useHealthIdLink(p.patientId),staff=useStaffDirectory();
 const items=state.phase==="ready"?state.data.items:null;
 const kin=items?.find(i=>i.kind==="CONTACT"&&KIN.test(i.code??"")),addr=items?.find(i=>i.kind==="ADDRESS"),idDoc=items?.find(i=>i.kind==="IDENTIFIER");
 // Register patient keeps the next of kin as one contact, "name · phone": the form prints the two apart.
 const kinParts=(kin?.fields.value??"").split(" · "),kinPhone=kinParts.length>1?kinParts.slice(1).join(" · "):/^[+\d][\d\s().-]*$/.test(kinParts[0])?kinParts[0]:"";
 // The ID document in the hospital's own words for its code ("National ID card 10245567"); an unread list falls back to the code.
 const [codes,setCodes]=useState<GovernedCode[]>([]);
 useEffect(()=>{let live=true;void bff<{items:GovernedCode[]}>("registry","GET","attribute-codes").then(r=>{if(live&&r.ok&&Array.isArray(r.data?.items))setCodes(r.data.items);});return()=>{live=false;};},[]);
 const idText=(l:Lang)=>{if(!idDoc)return items?PL(l).noneShown:"";
  const c=codes.find(x=>x.codeKind==="IDENTIFIER_SYSTEM"&&x.code===idDoc.code);return [c?(l==="fr"?c.labelFr:c.labelEn):idDoc.code,idDoc.fields.value].filter(Boolean).join(" ");};
 const person={name:detail?.legalName??p.name,dob:detail?.dateOfBirth??p.dob,age:detail?.estimatedAgeYears??p.age};
 const status=detail?.identityStatus??p.status;
 const cardSrc=identityCardPrintPath(p.patientId,status??"",null,detail?.legalName??p.name);
 const checkIn=deskHref("arrivals","walkin=1&patient="+p.patientId),visitHere=canSendVisit(ctx)&&status?.toUpperCase()!=="MERGED";
 const done=(saved:boolean)=>{setForm("");if(saved){setSaid(w.saved);void reread();void read();onChanged();}};
 const toggle=(f:typeof form,label:string,icon:LucideIcon)=>{const I=icon;
  return <button type="button" className="button-secondary" aria-expanded={form===f} disabled={!detail} onClick={()=>setForm(form===f?"":f)} data-reception-form-open={f}><I aria-hidden="true"/><span>{label}</span></button>;};
 const who=(id:string)=><DupWho id={id} lang={lang} born={w.born}/>;
 return <>
  <h2>{detail?.legalName??p.name??"—"}</h2><Pill tone={statusTone(status)}>{STATUS_WORD(t,status)}</Pill>
  <Kv rows={[[t.record,recordNumber(p.patientId)],[t.born,bornText(t,person)],[t.sex.replace(/\s*\*$/,""),sexShort(detail?.administrativeSex??p.sex,lang)||"—"],[t.phone,p.phone||t.none],[t.town2,addr?.fields.locality||addr?.fields.line1||"—"],
   [t.languageShort,detail?.language==="en"?t.english:detail?.language==="fr"?"Français":"—"],[t.kinShort,kin?.fields.value||"—"],[t.idDocument,idText(lang)||"—"],[t.healthIdOhn,healthId?<Pill key="h" tone={healthId==="LINKED"?"ok":"warn"}>{healthIdWord(t,healthId)}</Pill>:<span key="h" className="g">—</span>],[t.consentShort,consentWord(t,consent)||"—"]]}/>
  {state.phase==="ready"&&<FamilyRecords patientId={p.patientId} family={state.data.family} lang={lang} onLinked={()=>void read()}/>}
  <CareConsentNotice patientId={p.patientId} lang={lang} ageYears={ageFrom(person.dob)??person.age??null} onSaved={()=>setConsentTick(n=>n+1)}/>
  {/* The patient is chosen: today's visit stands ready and one press sends them on. A job that may not send keeps the way to the arrivals page. */}
  {visitHere&&<VisitToday key={p.patientId} ctx={ctx} t={t} patient={p.patientId} name={detail?.legalName??p.name??""} phone={p.phone??""} onDone={text=>setSaid(text)}/>}
  <Row>{!visitHere&&<Go href={checkIn} icon={UserCheck} primary>{t.checkIn}</Go>}
   <Go href={deskHref("appointments","book="+encodeURIComponent(p.patientId))} icon={Calendar}>{t.bookFor}</Go>
   {toggle("correct",t.correct,Pencil)}
   {status==="PROVISIONAL"&&toggle("verify",t.verify,ShieldCheck)}</Row>
  <Row>{cardSrc?<button type="button" className="button-secondary" onClick={()=>setCard(true)} data-reception-print="patient-card"><IdCard aria-hidden="true"/><span>{t.printCard}</span></button>:null}<SheetButton doc="registration-form" label={t.printReg} lang={lang} disabled={!detail}
    make={registrationSheet({patientId:p.patientId,name:person.name,alias:items?.find(i=>i.kind==="ALIAS")?.fields.value,born:x=>bornText(x,person),sex:detail?.administrativeSex??p.sex,language:detail?.language,phone:p.phone,
     town:addr?.fields.locality||addr?.fields.line1,kin:kinPhone&&kinParts.length===1?"":kinParts[0],kinPhone,idDoc:idText,consent})}/></Row>
  {form==="correct"&&detail&&<CorrectForm key={detail.revision} patientId={p.patientId} detail={detail} phone={p.phone??""} t={w} onDone={done}/>}
  {form==="verify"&&detail&&<VerifyForm key={detail.revision} patientId={p.patientId} detail={detail} t={w} onDone={done}/>}
  <Said text={said}/>
  <PatientVisits key={"visits-"+p.patientId} patientId={p.patientId} ctx={ctx} t={t}/>
  <h3 className="cx-h">{t.dups}</h3><Duplicates patientId={p.patientId} t={w} who={who} lang={lang}/>
  <h3 className="cx-h">{t.changes}</h3><ChangeHistory patientId={p.patientId} detail={d} t={w} lang={lang} nameOf={ref=>staff.find(ref)?.displayName??""}/>
  {card&&cardSrc&&<SheetDialog lang={lang} paper="A5" onClose={()=>setCard(false)}
   make={cardSheet({patientId:p.patientId,name:person.name,born:x=>bornText(x,person),sex:detail?.administrativeSex??p.sex,phone:p.phone,healthId,status})}/>}
 </>;
}
/** One possible duplicate in the drawn words: "Name, record · born dd/mm/yyyy". */
function DupWho({id,lang,born}:{id:string;lang:Lang;born:string}){
 const [m,setM]=useState<Match|null>(null);
 useEffect(()=>{let live=true;void readMatch(id).then(x=>{if(live)setM(x);});return()=>{live=false;};},[id]);
 void lang;
 return <Who name={m?.name||"—"} sub={recordNumber(id)+(m?.dob?" · "+born+" "+dmy(m.dob):"")}/>;
}
/** Patient search (?desk=patients). Words typed in the top bar arrive here and are searched once. */
function PatientsPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const lang=ctx.lang,{state,search}=useSearch(),wanted=ctx.params.get("patient"),asked=searchWords(ctx.params.get("search"));
 // Words typed in the top bar search (?search=, search-words.ts) are searched once on opening; ReceptionDesk opens the page afresh for new words.
 useEffect(()=>{if(asked)search(asked);},[asked]);   // eslint-disable-line react-hooks/exhaustive-deps
 const [sel,setSel]=useState<string|null>(wanted),[opened,setOpened]=useState<Match|null>(null);
 // Opened from a row elsewhere ("Open record"): that patient is read and shown first, with its panel open.
 useEffect(()=>{let live=true;if(!wanted)return;void readMatch(wanted).then(m=>{if(live)setOpened(m);});return()=>{live=false;};},[wanted]);
 // The chosen chip is asked of the server, so it lists every record of that state and not only those among the newest rows.
 const [chipState,setChipState]=useState(""),recent=useRecent(chipState),reading=state===null&&recent.busy;
 // "n of N" counts every record of the hospital, not only the rows read so far.
 const {state:counts}=useRead<CountsBody>("/api/registry/proxy/counts",0,isCounts);
 // Empty search box: the newest records. A search replaces them; clearing the box shows them again.
 const found=Array.isArray(state)?state:state===null&&Array.isArray(recent.rows)?recent.rows:[];
 const rows=opened&&!found.some(m=>m.patientId===opened.patientId)?[opened,...found]:found;
 const reread=()=>{if(opened)void readMatch(opened.patientId).then(setOpened);};
 // Health IDs for the visible rows in one batched read (programmes, ≤100 per call). Absent shows "—"; without the right it is not asked.
 const mayHid=useMayRead("healthIds");
 const [hid,setHid]=useState<Record<string,string>>({}),[hidWaits,setHidWaits]=useState<Record<string,boolean>>({});
 // Open consent follow-ups in one read per page (≤100), matched to the rows by subjectRef.
 const follow=useOpenFollowups(0);
 const idKey=rows.map(p=>p.patientId).filter(id=>!(id in hid)).slice(0,100).join(",");
 useEffect(()=>{let live=true;if(!idKey||!mayHid)return;
  void getJson<{items?:{patientRef:string;healthId:string|null;status?:string}[];shown?:boolean}>("/api/programmes/proxy/identity/health-id-links?patientRef="+encodeURIComponent(idKey)).then(r=>{
   // shown:false is the hospital's setting switched off for the desk: a dash, as for an answer that could not be read.
   if(!live)return;const m:Record<string,string>={},waits:Record<string,boolean>={};const read=r.ok&&Array.isArray(r.data?.items)&&r.data?.shown!==false;for(const id of idKey.split(","))m[id]=read?"":"?";
   if(r.ok&&Array.isArray(r.data?.items))for(const x of r.data.items)if(x.healthId&&x.patientRef in m){m[x.patientRef]=x.healthId;waits[x.patientRef]=x.status!=="LINKED";}
   setHid(o=>({...o,...m}));setHidWaits(o=>({...o,...waits}));});
  return()=>{live=false;};},[idKey,mayHid]);
 const cols:Col<Match>[]=[
  {t:t.patient,f:p=><Who name={p.name||"—"} sub={[recordNumber(p.patientId),sexShort(p.sex,lang)].filter(Boolean).join(" · ")}/>,sort:p=>p.name??""},
  {t:t.born,f:p=><span className="rc-line">{bornText(t,p)}</span>,sort:p=>p.dob??""},
  {t:t.phone,f:p=><span className="rc-line">{p.phone||"—"}</span>},
  // The drawn pill; the number OHN issued stays under it. A number whose link still waits for its second person is "proposed", not "Linked". "?" is an answer that could not be read: a dash, never "Not linked".
  {t:t.healthId,f:p=>{const h=hid[p.patientId];return <span data-patient-health-id>{h===undefined||h==="?"?"—":h?<>{hidWaits[p.patientId]?<Pill tone="warn">{t.proposed}</Pill>:<Pill tone="ok">{t.linkedOhn}</Pill>}<small>{h}</small></>:<Pill tone="warn">{t.notLinkedOhn}</Pill>}</span>;}},
  {t:t.state,f:p=><><Pill tone={statusTone(p.status)}>{STATUS_WORD(t,p.status)}</Pill>{follow?.bySubject[p.patientId]&&<> <FollowPill f={follow.bySubject[p.patientId]} t={t}/></>}</>,sort:p=>p.status??""},
  {t:t.action,f:p=><button type="button" className="button-secondary" onClick={()=>setSel(p.patientId)}><Folder aria-hidden="true"/><span>{t.openRecord}</span></button>}];
 // R9: with a record open the list is half as wide and its State column was cut off. The panel beside it already shows the phone, the Health ID and
 // the state of that record, so these three columns leave the list until the panel is closed.
 const recordOpen=!!sel&&rows.some(p=>p.patientId===sel),IN_PANEL=[t.phone,t.healthId,t.state];
 const listCols=recordOpen?cols.filter(c=>!IN_PANEL.includes(c.t)):cols;
 return <>
  <Head icon={Folders} title={t.patients} sub={t.patientsSub} acts={<><PrintRowsButton lang={lang} disabled={!rows.length} make={()=>({title:t.patients,
    warnings:[Array.isArray(state)&&state.length>=SEARCH_MAX&&t.searchCut,state===null&&!!recent.next&&(lang==="fr"?"Liste incomplète : la page a d’autres patients à afficher.":"Not the whole list: the page has more patients to show.")],
    cols:[t.patient,lang==="fr"?"N° de dossier":"Record number",lang==="fr"?"Sexe":"Sex",t.born,t.phone,t.state],rows:rows.map(p=>[{text:p.name||null,strong:true},recordNumber(p.patientId),sexShort(p.sex,lang)||null,bornText(t,p),p.phone||null,STATUS_WORD(t,p.status)])})}/>
   <Go href={deskHref("register")} icon={UserPlus} primary>{t.register}</Go></>}/>
  <List rows={rows} cols={listCols} rowKey={p=>p.patientId} lang={lang} data="patients" initialQ={asked} onSearch={search} sel={sel} onSel={setSel} panel={p=><PatientPanel p={p} ctx={ctx} t={t} onChanged={reread}/>}
   total={state===null&&counts.phase==="ready"?Math.max(counts.data.total,rows.length):undefined} emptyIsState={state==="loading"||state==="failed"||reading||(state===null&&!Array.isArray(recent.rows))}
   noMatch={reading?t.loading:t.noPatient} onChip={c=>setChipState(c==="all"?"":c)} chipTotals={state===null&&counts.phase==="ready"?{...counts.data.byState,all:counts.data.total}:undefined}
   empty={state===null?(recent.rows==="loading"?t.loading:recent.rows==="failed"||(!chipState&&counts.phase==="ready"&&counts.data.total>0)?t.searchFirst+" "+t.phoneReady:t.noPatient):state==="loading"?t.loading:state==="failed"?t.searchFailed:t.noPatient} search={()=>""}
   chips={[["VERIFIED",t.verified],["PROVISIONAL",t.provisional],["MERGED",t.merged]]} chipOf={p=>p.status==="VERIFIED"||p.status==="MERGED"?p.status:"PROVISIONAL"}/>
  {Array.isArray(state)&&state.length>=SEARCH_MAX&&<Note>{t.searchCut}</Note>}
  {state===null&&recent.next&&<Row><button type="button" className="button-secondary" disabled={recent.busy} onClick={recent.more} data-patients-more><Plus aria-hidden="true"/><span>{recent.busy?t.loading:t.showMore}</span></button></Row>}
  {grid(<RegistryCounts key="c" t={t} charts="both"/>)}
 </>;
}

/* ---------------- Patient documents ---------------- */
type DocRow={id:string;code:string;en:string;fr:string;paper:string;built:boolean};
/** Preview opens that document's print preview over the page (onPreview), as drawn. */
function DocTable({docs,t,lang,onPreview}:{docs:DocRow[];t:T;lang:Lang;onPreview:(id:string)=>void}){
 return <Card data="documents"><h2>{t.docsTitle}</h2><small>{t.docsSub}</small>
  <div className="cx-tbwrap"><table className="list-rows cx-tb"><thead><tr><th scope="col">{t.code}</th><th scope="col">{t.document}</th><th scope="col">{t.paper}</th><th scope="col">{t.platform}</th><th scope="col">{t.action}</th></tr></thead>
   <tbody>{docs.map(d=><tr key={d.id}><td data-label={t.code}>{d.code}</td><td data-label={t.document}><b>{lang==="fr"?d.fr:d.en}</b><small>{lang==="fr"?d.en:d.fr}</small></td>
    <td data-label={t.paper}>{d.paper}</td><td data-label={t.platform}><Pill tone={d.built?"ok":"warn"}>{d.built?t.inPlatform:t.toBuild}</Pill></td>
    <td data-label={t.action}><button type="button" className="button-secondary" disabled={!d.built} title={d.built?undefined:t.notYet} onClick={()=>onPreview(d.id)} data-reception-doc-preview={d.id}><Eye aria-hidden="true"/><span>{t.preview}</span></button></td></tr>)}</tbody></table></div>
 </Card>;
}
const DOCS:Record<string,DocRow>={
 card:{id:"card",code:"P01",en:"Patient identity card",fr:"Carte du patient",paper:"A5",built:true},
 regform:{id:"regform",code:"HT-PAT-004",en:"Registration form",fr:"Fiche d'enregistrement",paper:"A4",built:true},
 slip:{id:"slip",code:"P02",en:"Appointment slip",fr:"Convocation de rendez-vous",paper:"A5",built:true},
 ticket:{id:"ticket",code:"HT-PAT-017",en:"Queue ticket",fr:"Ticket de file d'attente",paper:"80mm",built:true},
 register:{id:"register",code:"—",en:"Daily arrivals register",fr:"Registre des arrivées",paper:"A4",built:true},
 queuelist:{id:"queuelist",code:"—",en:"Queue list (paper back-up)",fr:"Liste d'attente (secours)",paper:"A4",built:true},
 apptlist:{id:"apptlist",code:"—",en:"Appointment list of the day",fr:"Liste des rendez-vous du jour",paper:"A4",built:true},
 daily:{id:"daily",code:"—",en:"Daily reception report",fr:"Rapport journalier de l'accueil",paper:"A4",built:true},
 poster:{id:"poster",code:"Poster",en:"Check-in wall poster",fr:"Affiche d'enregistrement",paper:"A4",built:true},
 doorcard:{id:"doorcard",code:"Door card",en:"Door card",fr:"Carte de porte",paper:"A5",built:true}};
const docRows=(ids:string[])=>ids.map(id=>DOCS[id]);
/** A document's drawn name, for the preview bar, the printed title and the count of the day's prints. */
const docTitle=(id:string,l:Lang)=>DOCS[id][l].replace(/'/g,"’");

/* The print preview of one drawn document. Without a chosen record it opens on the drawn default: the first patient, the first waiting
   arrival, the first confirmed appointment, the first check-in point. Each part reads only what its own document needs, once it is open. */
type DocPick={id:string;patient?:Match;appt?:SRow};
/** What is said instead of a sheet: loading, or why there is none (it stays until it is closed). */
export function DocWait({text,onClose}:{text:string;onClose?:()=>void}){
 if(onClose)return <NoticeBox notice={{text,error:true,clear:onClose}} className="toast" data={{"data-reception-doc-wait":""}}/>;
 return <div role="status" data-reception-doc-wait><div className="toast">{text}</div></div>;
}
/** One patient's identity card or registration form, from the record, its attributes, consent and Health ID link. */
function PatientSheet({p,card,lang,t,onClose}:{p:Match;card:boolean;lang:Lang;t:T;onClose:()=>void}){
 const {state}=useRead<{items:AttributeItem[]}>("/api/registry/proxy/attributes/"+p.patientId,0,(v):v is {items:AttributeItem[]}=>!!v&&Array.isArray((v as {items?:unknown}).items));
 const {d}=useDetail(p.patientId),consent=useConsentState(p.patientId),healthId=useHealthIdLink(p.patientId);
 const [codes,setCodes]=useState<GovernedCode[]>([]);
 useEffect(()=>{let live=true;void bff<{items:GovernedCode[]}>("registry","GET","attribute-codes").then(r=>{if(live&&r.ok&&Array.isArray(r.data?.items))setCodes(r.data.items);});return()=>{live=false;};},[]);
 if(!d||state.phase==="loading")return <DocWait text={t.loading}/>;
 // A record that cannot be read again prints what the list row already has; the rest stays a dotted line.
 const detail=d==="failed"?null:d,items=state.phase==="ready"?state.data.items:[];
 const born=(x:T)=>bornText(x,{name:detail?.legalName??p.name,dob:detail?.dateOfBirth??p.dob,age:detail?.estimatedAgeYears??p.age}),name=detail?.legalName??p.name,sex=detail?.administrativeSex??p.sex;
 if(card)return <SheetDialog lang={lang} paper="A5" onClose={onClose} make={cardSheet({patientId:p.patientId,name,born,sex,phone:p.phone,healthId,status:detail?.identityStatus??p.status})}/>;
 const kin=(items.find(i=>i.kind==="CONTACT"&&KIN.test(i.code??""))?.fields.value??"").split(" · "),addr=items.find(i=>i.kind==="ADDRESS"),idDoc=items.find(i=>i.kind==="IDENTIFIER");
 // The next of kin is kept as "name · phone"; a contact that is only a number is a phone.
 const onlyPhone=kin.length===1&&/^[+\d][\d\s().-]*$/.test(kin[0]);
 const idText=(l:Lang)=>{if(!idDoc)return "";const c=codes.find(x=>x.codeKind==="IDENTIFIER_SYSTEM"&&x.code===idDoc.code);
  return [c?(l==="fr"?c.labelFr:c.labelEn):idDoc.code,idDoc.fields.value].filter(Boolean).join(" ");};
 return <SheetDialog lang={lang} paper="A4" onClose={onClose} make={registrationSheet({patientId:p.patientId,name,alias:items.find(i=>i.kind==="ALIAS")?.fields.value,born,sex,language:detail?.language,phone:p.phone,
  town:addr?.fields.locality||addr?.fields.line1,kin:onlyPhone?"":kin[0],kinPhone:onlyPhone?kin[0]:kin.slice(1).join(" · "),idDoc:idText,consent})}/>;
}
function FirstPatientSheet({card,lang,t,onClose}:{card:boolean;lang:Lang;t:T;onClose:()=>void}){
 const {rows}=useRecent();
 if(rows==="loading")return <DocWait text={t.loading}/>;
 const p=rows==="failed"?undefined:rows.find(x=>x.status!=="MERGED");
 return p?<PatientSheet p={p} card={card} lang={lang} t={t} onClose={onClose}/>:<DocWait text={rows==="failed"?t.failed:t.nothing} onClose={onClose}/>;
}
function TicketSheet({a,lang,onClose}:{a:Arrival;lang:Lang;onClose:()=>void}){
 const place=usePointPlace(a.pointId,0),{floors}=useReceptionSettings();
 return <SheetDialog make={ticketSheet(a,place,floors)} lang={lang} paper="80mm" onClose={onClose}/>;
}
/** The arrivals register or the paper queue list, with the same steps as the pages they come from. */
function DaySheet({queue,ctx,t,onClose}:{queue:boolean;ctx:DeskCtx;t:T;onClose:()=>void}){
 const {entries}=useQueueDesk(ctx,t),list=arrivalsOf(ctx.day);
 const [places,setPlaces]=useState<Map<string,{door:string|null}>|null>(null);
 useEffect(()=>{if(!queue)return;let live=true;void readPlaces(false).then(m=>{if(live)setPlaces(m);});return()=>{live=false;};},[queue]);
 return <SheetDialog make={queue?queueSheet(list,entries,places):registerSheet(todaysArrivals(ctx.day),entries,ctx.day)} lang={ctx.lang} paper="A4" onClose={onClose}/>;
}
/** The appointment list of the day, or the slip of the first confirmed appointment. */
function ApptSheet({slip,ctx,t,onClose}:{slip:boolean;ctx:DeskCtx;t:T;onClose:()=>void}){
 const today=facilityDay(ctx.now,ctx.timeZone),{preparation}=useReceptionSettings();
 // The printed list is the whole hospital day, every page of it; the slip is the newest confirmed appointment.
 const window=useMemo(()=>slip?null:windowPage("appointments",daysAround(ctx.now,ctx.timeZone,0,1)),[slip,today,ctx.timeZone]);   // eslint-disable-line react-hooks/exhaustive-deps
 const {state}=useSchedList("appointments",true,window);
 const all=state.phase==="ready"?state.data.items:[],first=all.find(r=>r.status==="CONFIRMED")??all[0];
 const rows=slip?(first?[first]:[]):all.filter(r=>!!r.starts_at&&facilityDay(new Date(r.starts_at),ctx.timeZone)===today);
 const names=useNames(rows.map(r=>r.patient_ref).filter((x):x is string=>!!x)),nameOf=(r:SRow)=>r.patient_ref?names[r.patient_ref]||"—":"—";
 if(state.phase==="loading"||rows.some(r=>r.patient_ref&&!(r.patient_ref in names)))return <DocWait text={t.loading}/>;
 if(state.phase!=="ready"||(slip&&!first))return <DocWait text={state.phase==="ready"?t.nothing:why(t,state.phase)} onClose={onClose}/>;
 return <SheetDialog make={slip&&first?slipSheet(first,nameOf(first),preparation,ctx.timeZone):apptListSheet(rows,nameOf,today)} lang={ctx.lang} paper={slip?"A5":"A4"} onClose={onClose}/>;
}
function DocPreview({pick,ctx,t,daily,onClose}:{pick:DocPick;ctx:DeskCtx;t:T;daily?:(l:Lang)=>Sheet;onClose:()=>void}){
 const {id,patient,appt}=pick,lang=ctx.lang,may=(m:string)=>ctx.can?.(m)??false,{preparation}=useReceptionSettings();
 const none=(text:string)=><DocWait text={text} onClose={onClose}/>;
 if(id==="card"||id==="regform")return patient?<PatientSheet p={patient} card={id==="card"} lang={lang} t={t} onClose={onClose}/>
  :may("M01")?<FirstPatientSheet card={id==="card"} lang={lang} t={t} onClose={onClose}/>:none(t.denied);
 if(id==="slip"&&appt)return <SheetDialog make={slipSheet(appt,patient?.name||"—",preparation,ctx.timeZone)} lang={lang} paper="A5" onClose={onClose}/>;
 if(id==="slip"||id==="apptlist")return may("M02")?<ApptSheet slip={id==="slip"} ctx={ctx} t={t} onClose={onClose}/>:none(t.denied);
 if(id==="poster"||id==="doorcard"){
  const p=ctx.points.kind==="ready"?ctx.points.points.find(x=>x.active&&!!x.qrToken):undefined;
  return p&&ctx.poster?<>{ctx.poster(p,id==="poster"?"poster":"card",onClose)}</>:none(ctx.points.kind==="ready"?t.nothing:why(t,ctx.points.kind));
 }
 if(ctx.day.kind!=="ready")return none(why(t,ctx.day.kind));
 if(id==="daily")return daily?<SheetDialog make={daily} lang={lang} paper="A4" onClose={onClose}/>:null;
 if(id==="ticket"){
  const list=arrivalsOf(ctx.day),a=list.find(x=>stepOf(x)==="waiting")??list[0];
  return a?<TicketSheet a={a} lang={lang} onClose={onClose}/>:none(t.nothing);
 }
 return <DaySheet queue={id==="queuelist"} ctx={ctx} t={t} onClose={onClose}/>;
}
/**
 * The Appointment slip button of one patient row: reads that patient's own appointments (GET appointments/page?patient=<ref>, past and
 * future) and offers the slip of the next one still to come (requested or confirmed) or of today's one already marked Arrived. No such
 * appointment: no button.
 */
function SlipButton({patientId,timeZone,t,onOpen}:{patientId:string;timeZone?:string|null;t:T;onOpen:(r:SRow)=>void}){
 const {state}=useRead<{items:SRow[]}>("/api/scheduling/proxy/appointments/page?limit=50&patient="+encodeURIComponent(patientId),0,isPage);
 if(state.phase!=="ready")return null;
 const now=Date.now(),today=facilityDay(now,timeZone);
 const next=state.data.items.filter(r=>!!r.starts_at&&(r.status==="ARRIVED"?facilityDay(r.starts_at,timeZone)===today
   :(r.status==="REQUESTED"||r.status==="CONFIRMED")&&Date.parse(r.starts_at)>=now-3600000))
  .sort((a,b)=>(a.starts_at??"").localeCompare(b.starts_at??""))[0];
 return next?<button type="button" className="button-secondary" onClick={()=>onOpen(next)} data-reception-slip><Calendar aria-hidden="true"/><span>{t.slip}</span></button>:null;
}
function DocumentsPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const lang=ctx.lang,{state,search}=useSearch(),recent=useRecent();
 const [pick,setPick]=useState<DocPick|null>(null);   // the open print preview
 // The newest records on opening; a search replaces them. Merged records have no documents of their own.
 const rows=(Array.isArray(state)?state:state===null&&Array.isArray(recent.rows)?recent.rows:[]).filter(p=>p.status!=="MERGED");
 const wait=state==="loading"||(state===null&&recent.rows==="loading")?t.loading:state==="failed"||(state===null&&recent.rows==="failed")?t.searchFailed:"";
 const cols:Col<Match>[]=[
  {t:t.patient,f:p=><Who name={p.name||"—"} sub={recordNumber(p.patientId)}/>,sort:p=>p.name??""},
  {t:t.born,f:p=>dmy(p.dob)},
  {t:t.action,f:p=>{const card=identityCardPrintPath(p.patientId,p.status??"",null,p.name);
   return <div className="rc-row-acts">{card?<button type="button" className="button-secondary" onClick={()=>setPick({id:"card",patient:p})} data-reception-doc="patient-card"><IdCard aria-hidden="true"/><span>{t.card}</span></button>:null}
    <button type="button" className="button-secondary" onClick={()=>setPick({id:"regform",patient:p})} data-reception-doc="registration-form"><FileText aria-hidden="true"/><span>{t.regForm}</span></button>
    <SlipButton patientId={p.patientId} timeZone={ctx.timeZone} t={t} onOpen={r=>setPick({id:"slip",patient:p,appt:r})}/></div>;}}];
 return <>
  <Head icon={FileText} title={t.documents} sub={t.documentsSub}/>
  <List rows={rows} cols={cols} rowKey={p=>p.patientId} lang={lang} per={6} data="documents" onSearch={search} search={()=>""}
   empty={wait||undefined} emptyIsState={!!wait}/>
  <DocTable docs={docRows(["card","regform","slip","ticket"])} t={t} lang={lang} onPreview={id=>setPick({id})}/>
  {grid(<PrintedToday key="p" t={t} lang={lang} timeZone={ctx.timeZone} on={ctx.can?.("M31")??false}/>,<div key="h">{ctx.charts.byHow}</div>)}
  {pick&&<DocPreview key={pick.id+(pick.patient?.patientId??"")} pick={pick} ctx={ctx} t={t} onClose={()=>setPick(null)}/>}
 </>;
}

/* ---------------- Messages (M37 personal inbox) ---------------- */
type Msg={item_id:string;template_ref?:string|null;title:string|null;severity?:string|null;state:string;local_escalated_at?:string|null;created_at:string;source?:string|null;body?:string|null;sender_ref?:string|null;
 /* Sent rows (GET connectors/M37/sent) carry recipient_ref; outgoing marks them on this page only. */
 recipient_ref?:string|null;outgoing?:boolean;
 /** Sent rows: why a message to a role is waiting (role_not_addressable: the administrator has not named who receives it). */
 held_reason?:string|null;
 /** This person's own read mark (V1278), and the server's rule that somebody must acknowledge it (urgent or escalated). */
 read_at?:string|null;actionRequired?:boolean;
 /** noticeRef of the row as it was sent ("system" for a notice of the system), set on this page only. */
 ref?:string|null};
const isMsgs=(v:unknown):v is Msg[]=>Array.isArray(v);
/** Read here, in the bell or on the Notifications page, or acknowledged. */
const msgRead=(m:Msg)=>m.state==="ACKNOWLEDGED"||!!m.read_at;
const ackable=(m:Msg)=>m.state==="DELIVERED"||m.state==="ESCALATED"||(!!m.local_escalated_at&&m.state!=="ACKNOWLEDGED");
/**
 * New message and Reply, as drawn (Messages > New message: To, Subject, Message, Send), through the
 * M37 compose command (POST connectors/M37/compose): one internal message to a staff member, one
 * command id per set of words so a retry after a lost answer sends once. The service requires
 * m37:create; a refusal is said in words. With `to` fixed (the Team page) the person is shown, not re-chosen. With `replying` the
 * form is the drawn Reply: only the message is asked; the person and the "Re:" subject are still sent.
 */
function MessageCompose({ctx,t,to,subject,replying,onDone,onClose}:{ctx:DeskCtx;t:T;to?:string;subject?:string;replying?:boolean;onDone:(m:string)=>void;onClose:()=>void}){
 const staff=useStaffDirectory(),people=staff.entries.filter(e=>e.userRef),{recordsOfficeRole}=useReceptionSettings();
 const [dest,setDest]=useState(to??""),[subj,setSubj]=useState(subject??""),[body,setBody]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const key=useRef<{k:string;id:string}|null>(null),{said,failSaid}=useSaid();
 /** Sends a message to a person or to the records office. The same message keeps its key, so a retry does not send it twice. */
 async function sendMsg(){
  // The drawing's need(): a toast naming the first empty field.
  const empty=!dest?t.to:!subj.trim()?t.subject:!body.trim()?t.message:"";
  if(empty){failSaid(t.fillIn+empty);return;}
  // A person, or the records office role (its people are the role's active M37 route; without one the message waits, held and audited).
  const payload={recipientRef:dest.startsWith("role:")?dest:"staff:"+dest,title:subj.trim(),body:body.trim(),severity:"MEDIUM",locale:ctx.lang};
  const ks=JSON.stringify(payload);if(key.current?.k!==ks)key.current={k:ks,id:uuidV4()};
  setBusy(true);setError("");
  const r=await postJson("/api/operations/proxy/connectors/M37/compose",{...payload,commandId:key.current.id},key.current.id);
  setBusy(false);
  if(!r.ok){setError(r.status===403?t.forbidden:LOST_CODE.test(r.error)?answerLostText(ctx.lang):t.msgRefused+t.unknown);return;}
  markSaved();onDone(t.msgSent);
 }
 return <div data-reception-card="compose"><FormCard title={replying?t.reply:t.newMessage} data="compose" error={error&&<p className="cx-note urg" role="alert" data-reception-form-error="">{error}</p>}
  actions={<><button type="button" className="button-secondary" onClick={onClose}><X aria-hidden="true"/><span>{t.cancel}</span></button>
   <button type="button" className="button-primary" disabled={busy} onClick={()=>void sendMsg()} data-reception-send-message><Send aria-hidden="true"/><span>{t.send}</span></button></>}>
  {!replying&&<><Field label={t.to}><select className="in" value={dest} disabled={!!to||staff.phase!=="ready"} onChange={e=>{setDest(e.target.value);setError("");}} data-reception-msg-to>
   <option value="">{staff.phase==="failed"?t.staffFailed:t.choose}</option>
   {(to&&!people.some(p=>p.userRef===to)?[{userRef:to,displayName:staff.find(to)?.displayName||to} as typeof people[number]]:people).map(p=><option key={String(p.userRef)} value={p.userRef??""}>{p.displayName}</option>)}
   {!to&&recordsOfficeRole&&<option value={"role:"+recordsOfficeRole}>{t.recordsOffice}</option>}
  </select></Field>
  <Field label={t.subject}><input className="in" value={subj} onChange={e=>{setSubj(e.target.value);setError("");}} autoComplete="off" data-reception-msg-subject/></Field></>}
  <Field label={t.message} wide><textarea className="in" value={body} onChange={e=>{setBody(e.target.value);setError("");}} data-reception-msg-body/></Field>
 </FormCard><Said text={said}/>{staff.phase==="failed"&&!replying&&<p className="g" role="status">{t.staffFailed}</p>}</div>;
}
/** The drawing's STATES card for the pages below: Loading, No connection (a failed read), signed out (401) or Not allowed, each with Retry. */
/** offline: what to do when this page cannot be read; without it the drawn sentence about the paper queue list, which only fits the queue. */
function StateCard({phase:read,signedOut,t,retry,offline}:{offline?:string;phase:string;signedOut?:boolean;t:T;retry:()=>void}){
 const phase=signedOut?"signedout":read;
 const [I,title,sub]:[LucideIcon,string,string]=phase==="loading"?[LoaderCircle,t.loading,t.stLoading]:phase==="signedout"?[Lock,t.stOut,t.stOutSub]
  :phase==="denied"||phase==="off"?[ShieldX,t.stDenied,t.stDeniedSub]:phase==="unlinked"?[UsersRound,t.stUnlinked,t.stUnlinkedSub]:noNetwork()?[WifiOff,t.stOffline,offline??t.stOfflineSub]:[RefreshCw,t.stUnread,t.stReadFailed];
 return <div className="cx-card cx-empty" role={phase==="loading"?"status":"alert"} data-reception-state={phase}><I aria-hidden="true"/><b>{title}</b><span>{sub}</span>
  <button type="button" className="button-primary" onClick={retry}><RefreshCw aria-hidden="true"/><span>{t.stRetry}</span></button></div>;
}
/** A message's time as drawn: the hour today, "Yesterday" the day before, otherwise date and time (the hospital's day, not the browser's). */
function msgWhen(iso:string,ctx:DeskCtx,t:T){
 const back=daysTo(iso,ctx);
 return back===0?time(iso):back===-1?t.yesterday:iso?showTime(iso):"—";
}
/** Whole hospital days from today to a moment: 0 today, 1 tomorrow, -1 yesterday; null when it cannot be told. */
function daysTo(v:unknown,ctx:DeskCtx):number|null{
 const day=typeof v==="string"&&v?facilityDay(v,ctx.timeZone):"",today=facilityDay(ctx.now,ctx.timeZone);
 return day&&today?Math.round((Date.parse(day+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/864e5):null;
}
function MessagesPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const {state,read}=useRead<Msg[]>("/api/operations/proxy/connectors/M37/inbox?limit=25",30000,isMsgs);
 // The messages this user sent (M37 sent): read beside the inbox and shown under the drawn "Sent" chip, never marked read.
 const sentRead=useRead<Msg[]>("/api/operations/proxy/connectors/M37/sent?limit=25",30000,isMsgs);
 const staffNames=useStaffDirectory();
 const [sel,setSel]=useState<string|null>(null),[error,setError]=useState("");
 // "Send message" on Team & roster opens the form on that person (?to=); closing or sending it frees the To field for the next message.
 const [to,setTo]=useState(ctx.params.get("to")??"");
 const [compose,setCompose]=useState(!!to),[replyTo,setReplyTo]=useState<string|null>(null),{said,setSaid}=useSaid();
 const keys=useMemo(()=>new Map<string,string>(),[]);
 // Opening a message marks it read, as drawn: the server's acknowledge, one key per message while it is retried.
 async function open(m:Msg|undefined){
  if(!m)return;setSel(m.item_id);
  if(m.outgoing||!ackable(m))return;
  // Opening an urgent, critical or escalated message only marks it read: acknowledging it stops its escalation, so that stays a deliberate press
  // on the bell or the Notifications page.
  if(m.actionRequired===true){
   if(!m.read_at){if(!(await markNoticesRead([m.item_id])).has(m.item_id))setError(t.unknown);await read();}
   return;
  }
  const key=keys.get(m.item_id)??newIntentKey();keys.set(m.item_id,key);
  const r=await postJson("/api/operations/proxy/connectors/M37/"+encodeURIComponent(m.item_id)+"/acknowledge",{},key);
  if(r.ok)keys.delete(m.item_id);else setError(r.status===403?t.forbidden:LOST_CODE.test(r.error)?t.lost:t.unknown);
  await read();
 }
 // A text of the system comes in both languages: the desk sees one. A colleague's message stays as written.
 const inbox=state.phase==="ready"?state.data.map(m=>({...m,ref:noticeRef(m),title:m.title&&ownWords(m.title,ctx.lang,noticeRef(m)),body:m.body&&ownWords(m.body,ctx.lang,noticeRef(m))})):[];
 // A notice of the system can be answered only when a colleague of the staff list stands behind it (the person who decided).
 const answerable=(m:Msg)=>!!m.sender_ref&&!!m.template_ref?.startsWith("staff-")&&(m.ref!=="system"||!!staffNames.find(m.sender_ref)?.displayName);
 const sentRows=sentRead.state.phase==="ready"?sentRead.state.data.filter(m=>!inbox.some(x=>x.item_id===m.item_id)).map(m=>({...m,outgoing:true})):[];
 // Newest first, as drawn: a message just sent goes to the top.
 const rows=state.phase==="ready"?[...inbox,...sentRows].sort((a,b)=>b.created_at.localeCompare(a.created_at)):[];
 // This user's replies to a message, oldest first: same person, "Re:" its subject, sent after it.
 const replySubject=(m:Msg)=>("Re: "+(m.title??"")).trim();
 const repliesTo=(m:Msg)=>m.outgoing||!m.sender_ref?[]:sentRows.filter(r=>r.recipient_ref==="staff:"+m.sender_ref&&r.title===replySubject(m)&&r.created_at>m.created_at).reverse();
 const unread=inbox.filter(m=>!msgRead(m)).length;
 const word=(m:Msg)=>m.outgoing?t.sent:msgRead(m)?t.read:t.unreadOne;
 // A sent message shows who it went to ("To <name>"); a received one shows where it came from.
 // sender_ref is the bare account id; recipient_ref carries a "staff:" prefix the directory does not use.
 const {recordsOfficeRole}=useReceptionSettings();
 const from=(m:Msg)=>m.outgoing?t.to+" "+(recordsOfficeRole&&m.recipient_ref==="role:"+recordsOfficeRole?t.recordsOffice:staffNames.find(m.recipient_ref?.replace(/^staff:/,""))?.displayName||"—"):noticeSender(m.ref,staffNames.find(m.sender_ref)?.displayName||m.source,ctx.lang);
 const cols:Col<Msg>[]=[
  {t:t.from,f:m=><Who name={from(m)} sub={msgWhen(m.created_at,ctx,t)}/>,sort:m=>from(m)},
  {t:t.subject,f:m=>!m.outgoing&&!msgRead(m)?<b>{m.title||"—"}</b>:m.title||"—",sort:m=>m.title??""},
  {t:t.state,f:m=><Pill tone={m.outgoing&&!m.held_reason?"ok":"warn"}>{m.outgoing?(m.held_reason?t.msgHeld:t.done):word(m)}</Pill>},
  {t:t.action,f:m=><button type="button" className="button-secondary" onClick={()=>void open(m)}><MailOpen aria-hidden="true"/><span>{t.open}</span></button>}];
 return <>
  <Head icon={MessagesSquare} title={t.messages} sub={state.phase==="ready"?`${unread} ${t.unread}`:why(t,state.phase)} acts={<button type="button" className="button-primary" aria-expanded={compose} onClick={()=>{setCompose(!compose);setTo("");setSaid("");}} data-reception-new-message><Send aria-hidden="true"/><span>{t.newMessage}</span></button>}/>
  <Said text={said}/>
  {compose&&<MessageCompose ctx={ctx} t={t} to={to||undefined} onClose={()=>{setCompose(false);setTo("");}} onDone={m=>{setCompose(false);setTo("");setSaid(m);void read();void sentRead.read();}}/>}
  {sentRows.some(m=>m.held_reason==="role_not_addressable")&&<Note icon={Hourglass} tone="warn" role="status">{t.heldAny}</Note>}
  {error&&<p className="cx-note urg" role="alert">{error}</p>}
  {state.phase!=="ready"?<StateCard phase={state.phase} signedOut={state.signedOut} t={t} offline={t.stReadFailed} retry={()=>void read()}/>
   :<List rows={rows} cols={cols} rowKey={m=>m.item_id} lang={ctx.lang} empty={t.noMessages} data="messages" search={m=>[from(m),m.title,m.body].join(" ")}
     sel={sel} onSel={k=>k?void open(rows.find(m=>m.item_id===k)):setSel(null)}
     panel={m=><><h2>{m.title||"—"}</h2><small>{from(m)} · {msgWhen(m.created_at,ctx,t)}</small>{m.body&&<p>{m.body}</p>}
     {m.outgoing&&m.held_reason&&<Note icon={Hourglass} tone="warn">{m.held_reason==="role_not_addressable"?t.heldNoReceiver:t.heldNobodyOnDuty}</Note>}
     {repliesTo(m).map(r=><Note key={r.item_id} icon={CornerDownRight}>{t.you}, {time(r.created_at)}: {r.body}</Note>)}
     <Row>{m.outgoing?null:answerable(m)?<button type="button" className="button-primary" aria-expanded={replyTo===m.item_id} onClick={()=>setReplyTo(replyTo===m.item_id?null:m.item_id)} data-reception-reply><Send aria-hidden="true"/><span>{t.reply}</span></button>
      :<button type="button" className="button-primary" disabled title={t.replyNoSender}><Send aria-hidden="true"/><span>{t.reply}</span><span className="visually-hidden"> ({t.replyNoSender})</span></button>}</Row>
     {replyTo===m.item_id&&m.sender_ref&&<MessageCompose ctx={ctx} t={t} to={m.sender_ref} subject={replySubject(m)} replying onClose={()=>setReplyTo(null)} onDone={x=>{setReplyTo(null);setSaid(x);void read();void sentRead.read();}}/>}</>}
     chips={[["unread",t.unreadOne],["read",t.read],["sent",t.sent]]} chipOf={m=>m.outgoing?"sent":msgRead(m)?"read":"unread"}/>}
  {grid(<Chart key="m" title={t.messages} sub={t.byState}>{state.phase==="ready"?<Donut rows={countBy(rows,word)} label={t.messages} t={t}/>:<Problem text={why(t,state.phase)} t={t}/>}</Chart>)}
 </>;
}

/* ---------------- My workday (M24 my workday) ---------------- */
type Period={startsAt:string;endsAt:string;status?:string};
type Workday={shifts:Period[];attendance:Period[]};
const isWorkday=(v:unknown):v is Workday=>!!v&&Array.isArray((v as Workday).shifts)&&Array.isArray((v as Workday).attendance);
/** Today's steps of the hospital's day plan (m01.reception.dayPlan) and when this person marked each done (GET registry reception-day-plan). */
type DayStep={time:string;en:string;fr:string;doneAt:string|null};
type DayPlan={workDate:string;steps:DayStep[]};
const DAY_PLAN="/api/registry/proxy/reception-day-plan";
const isDayPlan=(v:unknown):v is DayPlan=>!!v&&Array.isArray((v as DayPlan).steps);
/**
 * My workday, as drawn: the steps of the day (Time, Work, State, Mark done). Mark done records the step for this person and this hospital day
 * on the server, one command id per step, so a second press or a retry after a lost reply records nothing twice. The shift in the subtitle comes
 * from HR. The gate QR scan is its own action and shows, with the attendance rows, only when m01.reception.workdayGateScan is ON.
 */
function WorkdayPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const {gateScan}=useReceptionSettings();
 const plan=useRead<DayPlan>(DAY_PLAN,0,isDayPlan);
 const [busy,setBusy]=useState(""),[error,setError]=useState("");
 const keys=useRef(new Map<string,string>());
 /** Marks one step of the desk's day plan as done. When the plan changed meanwhile it is read again. */
 async function markStep(at:string){
  const intent=(plan.state.phase==="ready"?plan.state.data.workDate:"")+"|"+at;
  let commandId=keys.current.get(intent);if(!commandId){commandId=uuidV4();keys.current.set(intent,commandId);}
  setBusy(at);setError("");
  const r=await postJson(DAY_PLAN,{commandId,stepTime:at},commandId);
  setBusy("");
  // 409 or 422: the day plan changed meanwhile, so the list is read again.
  if(!r.ok)setError(LOST_CODE.test(r.error)?answerLostText(ctx.lang):t.refused+(r.status===401||r.status===403?t.forbidden:r.status===409||r.status===422?t.stale:t.unknown));
  if(r.ok||r.status===409||r.status===422)await plan.read();
 }
 const date=facilityDay(ctx.now,ctx.timeZone)??"";
 const {state,read}=useRead<Workday>(date?"/api/hr/proxy/me/workday?date="+date:null,0,isWorkday);
 const gate=useRead<{self?:boolean}>(gateScan?"/api/hr/proxy/gate/access":null,0,(v):v is {self?:boolean}=>!!v&&typeof v==="object");
 const [showGate,setShowGate]=useState(false);
 const canGate=gateScan&&gate.state.phase==="ready"&&gate.state.data.self===true;
 const onSite=state.phase==="ready"&&state.data.attendance.some(s=>!s.endsAt);
 /** step: the plan's own step (its time is the hospital's wall clock, as written in the setting); an attendance row has none. */
 type R={k:string;at:string;work:string;done:boolean;step:boolean};
 const nowIso=ctx.now.toISOString();
 const rows:R[]=plan.state.phase==="ready"?[...plan.state.data.steps.map(s=>({k:"p"+s.time,at:s.time,work:s[ctx.lang],done:!!s.doneAt,step:true})),
  ...(gateScan&&state.phase==="ready"?state.data.attendance.map((s,i)=>({k:"a"+i,at:time(s.startsAt),work:`${t.attendance} · ${time(s.startsAt)} – ${time(s.endsAt)}`,done:!!s.endsAt&&s.endsAt<=nowIso,step:false})):[])]
  .sort((a,b)=>a.at.localeCompare(b.at)):[];
 const first=state.phase==="ready"?state.data.shifts[0]:undefined;
 // The drawn line starts with a capital in French too ("Vendredi 4 décembre 2026 · de service ...").
 const sub=[ctx.dayWords.charAt(0).toUpperCase()+ctx.dayWords.slice(1),first?`${t.onDuty} ${time(first.startsAt)} – ${time(first.endsAt)}`:state.phase==="ready"?t.noShift:""].filter(Boolean).join(" · ");
 const cols:Col<R>[]=[{t:t.time,f:r=><b>{r.at}</b>,sort:r=>r.at},{t:t.work,f:r=>r.work},
  {t:t.state,f:r=><Pill tone={r.done?"ok":"warn"}>{r.done?t.done:t.todo}</Pill>},
  {t:t.action,f:r=>r.done||!r.step?"—":<button type="button" className="button-secondary" disabled={busy!==""} aria-busy={busy===r.at||undefined} onClick={()=>void markStep(r.at)} data-reception-mark-done={r.at}><Check aria-hidden="true"/><span>{t.markDay}</span></button>}];
 return <>
  <Head icon={Clock} title={t.workday} sub={sub}
   acts={canGate?<button type="button" className="button-secondary" aria-expanded={showGate} onClick={()=>setShowGate(v=>!v)} data-reception-gate-scan><QrCode aria-hidden="true"/><span>{t.gateScan}</span></button>:undefined}/>
   {canGate&&<Note icon={QrCode}>{t.gateNote}</Note>}
  {error&&<p className="cx-note urg" role="alert">{error}</p>}
   {showGate&&canGate&&<Card data="gate"><GateAttendance embedded kind="GATE" lang={ctx.lang} next={onSite?"OUT":"IN"} onRecorded={()=>void read()}/></Card>}
  {plan.state.phase!=="ready"?<StateCard phase={plan.state.phase} signedOut={plan.state.signedOut} t={t} offline={t.stReadFailed} retry={()=>void plan.read()}/>
   :<List rows={rows} cols={cols} rowKey={r=>r.k} lang={ctx.lang} empty={t.nothingPlanned} data="workday" search={r=>r.work} chips={[["todo",t.todo],["done",t.done]]} chipOf={r=>r.done?"done":"todo"}/>}
  {grid(<div key="h">{ctx.charts.byHour}</div>,<Chart key="d" title={t.dayProgress} sub={t.stepsDone}>{plan.state.phase==="ready"?<Donut rows={[[t.done,rows.filter(r=>r.step&&r.done).length],[t.todo,rows.filter(r=>r.step&&!r.done).length]]} label={t.dayProgress} t={t}/>:<Problem text={why(t,plan.state.phase)} t={t}/>}</Chart>)}
 </>;
}

/* ---------------- Tasks (today's reception worklists) ---------------- */
type TaskPolicy={policyId:string;categorySystem:string;categoryCode:string;sourceRef?:string|null;status:string;critical?:boolean;requiresVerification?:boolean};
const tkStr=(v:unknown)=>typeof v==="string"?v:"";
/**
 * Add task, as drawn (What to do, Due, Priority), through the nursing task service's ward task (M10):
 * a governed ACTIVE task kind (the policies read), the department's ward, and the due day end in the
 * hospital's time zone. One command id per intent, kept while the answer is unknown. The service
 * decides who may direct a ward task; a refusal is shown in its words, never hidden.
 */
function TaskAddForm({ctx,t,ward,onWard,onDone,onClose}:{ctx:DeskCtx;t:T;ward:string;onWard:(w:string)=>void;onDone:(m:string,taskId:string)=>void;onClose:()=>void}){
 // The usual answer stands chosen and can be changed: a normal task for today.
 const [what,setWhat]=useState(""),[dueOpt,setDueOpt]=useState<""|"today"|"tomorrow"|"week">("today"),[priority,setPriority]=useState("ROUTINE"),[policyId,setPolicyId]=useState("");
 const {said,setSaid,failSaid}=useSaid();
 const [policies,setPolicies]=useState<{rows:TaskPolicy[]|null;failed:boolean}>({rows:null,failed:false});
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const intent=useRef<{key:string;id:string}|null>(null);
 // As drawn, only What to do, Due and Priority are asked once the hospital has named the department and the kind (m01.reception.defaultTaskWard
 // and defaultTaskKind). A kind that is no longer active, or a list that cannot be read, brings both fields back: the task service needs them.
 const {defaultTaskWard,defaultTaskKind}=useReceptionSettings();
 const preset=defaultTaskWard&&defaultTaskKind?(policies.rows??[]).find(p=>p.categoryCode===defaultTaskKind):undefined;
 const fixed=!!defaultTaskWard&&!!defaultTaskKind&&(!!preset||(policies.rows===null&&!policies.failed));
 useEffect(()=>{let live=true;setPolicies({rows:null,failed:false});
  void nursingCall("GET","policies").then(r=>{if(!live)return;const p=r.ok&&Array.isArray(r.data.policies)?(r.data.policies as TaskPolicy[]).filter(x=>x.status==="ACTIVE"&&!x.critical&&!x.requiresVerification):null;
   setPolicies(p?{rows:p,failed:false}:{rows:null,failed:true});});return()=>{live=false;};},[]);
 /** Creates a desk task. The due day ends at 23:59 of the hospital's day, not the computer's. */
 async function submit(){
  const policy=fixed?preset:(policies.rows??[]).find(p=>p.policyId===policyId),dept=fixed?defaultTaskWard:ward;
  const empty=!what.trim()?t.whatTodo:!dept?t.department:!policy?t.taskKind:!dueOpt?t.due:!priority?t.priority:"";
  if(empty||!policy){failSaid(t.fillIn+empty);return;}
  const long=tooLong(ctx.lang,t.whatTodo,what.trim(),500);if(long){failSaid(long);return;}
  const base=facilityDay(ctx.now,ctx.timeZone);if(!base){setError(t.unknown);return;}
  const d=new Date(base+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+(dueOpt==="today"?0:dueOpt==="tomorrow"?1:7));
  const dueAt=facilityInputToIso(d.toISOString().slice(0,10)+"T23:59",ctx.timeZone||undefined);
  const body={categorySystem:policy.categorySystem,categoryCode:policy.categoryCode,categoryDisplay:what.trim().slice(0,200),
   description:what.trim(),priority,dueAt};
  const key=dept.toLowerCase()+"|"+JSON.stringify(body);
  if(!intent.current||intent.current.key!==key)intent.current={key,id:uuidV4()};
  setBusy(true);setError("");
  const r=await nursingCall("POST","wards/"+dept.toLowerCase()+"/tasks",{commandId:intent.current.id,...body});
  setBusy(false);
  if(!r.ok){setError(refusedWith(t.refused,r.error,nursingRefusal(r.error,ctx.lang,serverMessage)));return;}
  intent.current=null;markSaved();onDone(t.taskAdded,tkStr(r.data.taskId).toLowerCase());
 }
 return <div data-reception-card="task-add"><FormCard title={t.addTaskTitle} data="task-add" error={error&&<p className="cx-note urg" role="alert" data-reception-form-error="">{error}</p>}
  actions={<><button type="button" className="button-secondary" onClick={onClose}><X aria-hidden="true"/><span>{t.cancel}</span></button>
   <button type="button" className="button-primary" disabled={busy||(fixed&&!preset)} aria-busy={busy||undefined} onClick={()=>void submit()} data-reception-add-task-submit><Check aria-hidden="true"/><span>{t.save}</span></button></>}>
  <Field label={t.whatTodo}><input className="in" type="text" value={what} onChange={e=>{setWhat(e.target.value);setError("");}} autoComplete="off" data-reception-task-what/></Field>
  {!fixed&&<>
  {/* The picker prints its own label. */}
  <WardPicker id="rx-task-ward" lang={ctx.lang} label={t.department} value={ward} onChange={v=>{onWard(v);setError("");}}/>
  <Field label={t.taskKind}>{policies.failed?<span className="g" role="status">{t.taskPolicyDown}</span>
   :policies.rows&&!policies.rows.length?<span className="g" role="status">{t.taskNoPolicy}</span>
   :<select className="in" value={policyId} disabled={policies.rows===null} onChange={e=>{setPolicyId(e.target.value);setError("");}} data-reception-task-kind>
    <option value="">{t.choose}</option>{(policies.rows??[]).map(p=><option key={p.policyId} value={p.policyId}>{/* in words; the code and the source of the rule are for the administrator */stateLabel(p.categoryCode,ctx.lang)}</option>)}</select>}</Field></>}
  <Field label={t.due}><select className="in" value={dueOpt} onChange={e=>setDueOpt(e.target.value as typeof dueOpt)}>
   <option value="">{t.choose}</option><option value="today">{t.dueTodayOpt}</option><option value="tomorrow">{t.dueTomorrow}</option><option value="week">{t.dueWeek}</option></select></Field>
  <Field label={t.priority}><select className="in" value={priority} onChange={e=>setPriority(e.target.value)}>
   <option value="">{t.choose}</option><option value="ROUTINE">{t.normal}</option><option value="URGENT">{t.high}</option></select></Field>
 </FormCard><Said text={said}/></div>;
}
/**
 * The nursing-service tasks (M10) shown in the one drawn Tasks list. On opening: the tasks given to this person, those this person gave
 * and those this person finished today (never read without M10), and the tasks of the reception department nobody has started (desk-tasks). A ward's own list is never read here: it holds nursing care. One button at a time, as drawn:
 * Start (POST tasks/{id}/accept), then Done (POST tasks/{id}/perform) and, once done, Reopen (POST tasks/{id}/reopen with a written reason).
 * An accepted task keeps the status ASSIGNED on the server; acceptedBy says it has been started. Every command sends the row's version (expectedVersion) and one command id per intent: a retry after a lost reply reuses the id, so the
 * server records the change once. A refusal is shown in words, never swallowed.
 */
const TASK_DONE=["PERFORMED","REVIEWED"],TASK_DOING=["ACCEPTED","IN_PROGRESS"],TASK_CLOSED=["NOT_DONE","CANCELLED","ENTERED_IN_ERROR"];
type DeskTask=Record<string,unknown>;
/** The tasks of the desk and their steps, read from the task lists of the nursing service. */
function useDeskTasks(ctx:DeskCtx,t:T,tick:number,say:(m:string)=>void){
 const lang=ctx.lang,own=ctx.can?.("M10")??false;
 const [state,setState]=useState<{rows:DeskTask[];failed:boolean}>({rows:[],failed:false});
 const [again,setAgain]=useState(0),[busy,setBusy]=useState(""),[error,setError]=useState("");
 const [why,setWhy]=useState<{id:string;text:string}|null>(null);
 // One command id per intent (task, command, version, reason): the same intent pressed again reuses it.
 const keys=useRef(new Map<string,string>());
 useEffect(()=>{let live=true;
  const routes=[...(own?["my-tasks","tasks-assigned-by-me","tasks-created-by-me","desk-tasks","my-completed-tasks"]:[])];
  void Promise.all(routes.map(route=>nursingCall("GET",route,undefined,"limit=50"))).then(all=>{
   if(!live)return;
   // The same task can come from several reads: kept once. Any read that gave no list is said on the page, never shown as "no task".
   const byId=new Map<string,DeskTask>();let failed=false;
   for(const r of all){if(r.ok&&Array.isArray(r.data.tasks))for(const x of r.data.tasks as DeskTask[])byId.set(tkStr(x.taskId).toLowerCase(),x);else failed=true;}
   setState({rows:[...byId.values()],failed});});
  return()=>{live=false;};},[own,tick,again]);
 // The hospital chooses who may reopen a done task (m10.taskReopen.allowedBy); the service says whether this person may. Not read: the button stays and the service answers.
 const [mayReopen,setMayReopen]=useState(true);
 useEffect(()=>{if(!own)return;let live=true;
  void nursingCall("GET","task-reopen-settings").then(r=>{if(live&&r.ok)setMayReopen(r.data.mayReopenOwn!==false);});
  return()=>{live=false;};},[own,tick]);
 /** Sends one task command; a refusal is shown with the nursing service's own words. */
 async function act(r:Record<string,unknown>,cmd:"accept"|"perform"|"reopen",extra:Record<string,unknown>={}){
  const id=tkStr(r.taskId).toLowerCase(),version=Number(r.version);
  if(!id||!Number.isFinite(version))return;
  const intent=id+"|"+cmd+"|"+version+"|"+JSON.stringify(extra);
  let commandId=keys.current.get(intent);if(!commandId){commandId=uuidV4();keys.current.set(intent,commandId);}
  setBusy(id+cmd);setError("");
  const res=await nursingCall("POST","tasks/"+id+"/"+cmd,{commandId,expectedVersion:version,...extra});
  setBusy("");
  if(!res.ok){setError(refusedWith(t.refused,res.error,nursingRefusal(res.error,lang,serverMessage)));return;}
  keys.current.delete(intent);setWhy(null);say(t.taskUpdated);setAgain(n=>n+1);
 }
 const status=(r:DeskTask)=>tkStr(r.status).toUpperCase();
 const stateOf=(r:DeskTask):"todo"|"doing"|"done"=>TASK_DONE.includes(status(r))?"done":TASK_DOING.includes(status(r))||!!r.acceptedBy?"doing":"todo";
 const btn=(r:DeskTask,cmd:"accept"|"perform",label:string,I:LucideIcon)=>{const id=tkStr(r.taskId).toLowerCase();
  return <button type="button" className="button-primary" disabled={busy!==""} aria-busy={busy===id+cmd||undefined} onClick={()=>void act(r,cmd)} data-reception-task-cmd={cmd}><I aria-hidden="true"/><span>{busy===id+cmd?t.taskSaving:label}</span></button>;};
 // "Your tasks for today": open tasks, and those finished today (hospital day).
 const rows=state.rows.filter(r=>!TASK_CLOSED.includes(status(r))&&(stateOf(r)!=="done"||daysTo(r.outcomeAt,ctx)===0));
 const action=(r:DeskTask)=>{const id=tkStr(r.taskId).toLowerCase(),st=stateOf(r);
  return st==="todo"?btn(r,"accept",t.start,Play):st==="doing"?btn(r,"perform",t.done,Check):!mayReopen?"—"
      :why?.id===id
       ?<span className="cx-row"><input className="in" aria-label={t.reopenWhy} placeholder={t.reopenWhy} value={why.text} onChange={e=>setWhy({id,text:e.target.value})} autoComplete="off" data-reception-task-reopen-why/>
        <button type="button" className="button-primary" disabled={busy!==""||why.text.trim().length<5} onClick={()=>void act(r,"reopen",{reason:why.text.trim().slice(0,500)})} data-reception-task-cmd="reopen"><RotateCcw aria-hidden="true"/><span>{busy===id+"reopen"?t.taskSaving:t.reopen}</span></button>
        <button type="button" className="button-secondary" onClick={()=>setWhy(null)}><X aria-hidden="true"/><span>{t.cancel}</span></button></span>
       :<button type="button" className="button-secondary" disabled={busy!==""} onClick={()=>{setWhy({id,text:""});setError("");}} data-reception-task-reopen><RotateCcw aria-hidden="true"/><span>{t.reopen}</span></button>;};
 return {rows,failed:state.failed,error,action,stateOf};
}
/** A task's due day as drawn: Today, Tomorrow, This week; any other day is written as its date. */
function dueWord(v:unknown,ctx:DeskCtx,t:T){
 const days=daysTo(v,ctx);
 return days===null?"—":days===0?t.dueTodayOpt:days===1?t.dueTomorrow:days>1&&days<=7?t.dueWeek:showTime(tkStr(v),{part:"date"});
}
/* ---------------- Consent follow-ups (M32): patients registered when consent was not possible ---------------- */
type Followup={id:string;subjectRef:string;status:string;dueAt:string;overdue:boolean;version:number};
type FollowState={items:Followup[];openCount:number;overdueCount:number;bySubject:Record<string,Followup>};
/** One read of the OPEN follow-ups (GET consent-followups?status=OPEN&limit=100); null while unread or refused. */
function useOpenFollowups(tick:number,on=true):FollowState|null{
 const [s,setS]=useState<FollowState|null>(null);
 useEffect(()=>{if(!on){setS(null);return;}let live=true;   // not read at all where the hospital does not show them
  void privacyCall<{items?:Followup[];openCount?:number;overdueCount?:number}>("GET","consent-followups",{query:{status:"OPEN",limit:100}}).then(r=>{
   if(!live)return;
   if(!r.ok||!Array.isArray(r.data?.items)){setS(null);return;}
   const items=r.data.items.filter(f=>f.status==="OPEN"),bySubject:Record<string,Followup>={};
   for(const f of items)bySubject[f.subjectRef]=f;
   setS({items,openCount:r.data.openCount??items.length,overdueCount:r.data.overdueCount??items.filter(f=>f.overdue).length,bySubject});});
  return()=>{live=false;};},[tick,on]);
 return s;
}
/** "Consent pending" (warn), or "Consent overdue" (urgent) once past its due time. */
function FollowPill({f,t}:{f:Followup;t:T}){
 return <span data-patient-consent={f.overdue?"overdue":"pending"}><Pill tone={f.overdue?"urg":"warn"}>{f.overdue?t.consentFollowOverdue:t.consentFollowPending}</Pill></span>;
}
const CLOSE_REASONS=["PATIENT_DECLINED","PATIENT_DISCHARGED","DUPLICATE"] as const;
/**
 * The "Consents to collect" list opened from Tasks: each open follow-up with its patient, due time and state.
 * Collecting consent (a directive on the patient record) closes it on the server; here it can also be closed by hand
 * with a reason (POST consent-followups/{id}/close {expectedVersion, reason}), one Idempotency-Key per close intent.
 */
function ConsentFollowups({follow,lang,t,onClosed,timeZone}:{follow:FollowState;lang:Lang;t:T;onClosed:()=>void;timeZone?:string|null}){
 const locale=useDisplayLocale(lang);
 const [why,setWhy]=useState<Record<string,string>>({}),[busy,setBusy]=useState(""),[note,setNote]=useState(""),[error,setError]=useState("");
 const keys=useRef<Record<string,string>>({});
 /** Closes a consent follow-up with a reason, sent with the version read. */
 async function close(f:Followup){
  const r0=why[f.id];if(!r0)return;
  setBusy(f.id);setError("");setNote("");
  const intent=f.id+":"+f.version+":"+r0;keys.current[intent]??=uuidV4();
  try{
   const r=await privacyCall("POST","consent-followups/"+f.id+"/close",{key:keys.current[intent],body:{expectedVersion:f.version,reason:r0}});
   if(!r.ok){setError(LOST_CODE.test(r.code)?t.lost:t.refused+(r.status===403?t.forbidden:r.status===409||r.code==="stale_revision"?t.stale:t.unknown));return;}
   setNote(t.followClosed);onClosed();
  }finally{setBusy("");}
 }
 const cols:Col<Followup>[]=[
  {t:t.patient,f:f=><DupWho id={f.subjectRef} lang={lang} born={t.born}/>},
  // data-reception-date (ISO) and data-reception-locale let a test prove the display locale setting reaches this formatted date.
  {t:t.dueBy,f:f=><time dateTime={f.dueAt} data-reception-date={f.dueAt} data-reception-locale={locale}>{new Date(f.dueAt).toLocaleString(locale,{dateStyle:"short",timeStyle:"short",timeZone:timeZone??facilityZone()??undefined})}</time>,sort:f=>f.dueAt},
  {t:t.state,f:f=><FollowPill f={f} t={t}/>},
  {t:t.action,f:f=><span className="cx-acts">
   <Go href={deskHref("patients","patient="+f.subjectRef)} icon={Folder}>{t.openRecord}</Go>
   <select className="in" aria-label={t.closeWhyFollow} value={why[f.id]??""} onChange={e=>setWhy(w=>({...w,[f.id]:e.target.value}))}><option value="">{t.closeWhyFollow}</option>{CLOSE_REASONS.map(c=><option key={c} value={c}>{t.closeReasons[c]}</option>)}</select>
   <button type="button" className="button-secondary" disabled={!why[f.id]||busy===f.id} onClick={()=>void close(f)} data-reception-close-followup><Check aria-hidden="true"/><span>{t.closeFollow}</span></button></span>}];
 return <Card data="consent-followups"><h2>{t.tConsents}</h2><p className="g">{t.consentsSub}</p>
  {note&&<Note icon={Check} tone="ok" role="status">{note}</Note>}{error&&<Note icon={TriangleAlert} tone="urg" role="alert">{error}</Note>}
  <List rows={follow.items} cols={cols} rowKey={f=>f.id} lang={lang} empty={t.nothing} data="consent-followups" search={f=>f.subjectRef}/></Card>;
}
/** What waits for the desk today. The count of provisional identities is the server's total, not the length of the list read. */
function TasksPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const list=arrivalsOf(ctx.day);
 const prov=ctx.loaded?.provisional;
 // The server's uncapped total (the list is one page); a body without it falls back to the rows read.
 const provBody=prov?.phase==="ready"?prov.body as {items?:unknown;total?:unknown}:null;
 const provItems=provBody&&Array.isArray(provBody.items)?(Number.isSafeInteger(provBody.total)?provBody.total as number:provBody.items.length):null;
 const [addOpen,setAddOpen]=useState(false),[wardId,setWardId]=useState(""),[deptTick,setDeptTick]=useState(0),[added,setAdded]=useState<string[]>([]);
 const {said,setSaid}=useSaid(),desk=useDeskTasks(ctx,t,deptTick,setSaid);
 // m01.reception.consentRemindersOnTasks: the drawing shows no consent reminders here; the follow-ups themselves stay open and the Patients list marks them.
 const {consentReminders}=useReceptionSettings();
 const [followTick,setFollowTick]=useState(0),follow=useOpenFollowups(followTick,consentReminders);
 // One drawn list: the nursing-service tasks first (a task just added on top, then by due time), then the counted work of the desk.
 type R={id:string;task:string;n:number|null;href?:string;own?:DeskTask};
 const idOf=(r:DeskTask)=>tkStr(r.taskId).toLowerCase(),isHigh=(r:R)=>!!r.own&&["URGENT","ASAP","STAT"].includes(tkStr(r.own.priority).toUpperCase());
 const rank=(r:DeskTask)=>{const k=added.indexOf(idOf(r));return k<0?added.length:k;};
 const dueOf=(r:R):unknown=>r.own?r.own.dueAt:ctx.now.toISOString();
 const rows:R[]=[
  ...[...desk.rows].sort((a,b)=>rank(a)-rank(b)||tkStr(a.dueAt).localeCompare(tkStr(b.dueAt))).map((r,i):R=>({id:idOf(r)||"task-"+i,task:tkStr(r.description)||tkStr(r.categoryDisplay)||"—",n:null,own:r})),
  {id:"confirm",task:t.tConfirm,n:ctx.day.kind==="ready"?list.filter(a=>stepOf(a)==="toConfirm").length:null,href:deskHref("arrivals")},
  {id:"requested",task:t.tRequested,n:ctx.appts.phase==="ready"?ctx.appts.rows.filter(r=>r.status==="REQUESTED").length:null,href:deskHref("appointments")},
  {id:"provisional",task:t.tProvisional,n:provItems,href:deskHref("patients")},
  ...(consentReminders?[{id:"consents",task:t.tConsents+(follow?.overdueCount?` · ${follow.overdueCount} ${t.overdueN}`:""),n:follow?follow.openCount:null,href:deskHref("tasks","view=consents")}]:[])];
 const st=(r:R)=>r.own?desk.stateOf(r.own):r.n===null?"notRead":r.n>0?"todo":"done";
 const stWord=(r:R)=>st(r)==="todo"?t.todo:st(r)==="doing"?t.doing:t.done;
 const cols:Col<R>[]=[{t:t.task,f:r=><b>{r.task}{r.n?` (${r.n})`:""}</b>,sort:r=>r.task},{t:t.due,f:r=>dueWord(dueOf(r),ctx,t),sort:r=>facilityDay(tkStr(dueOf(r)),ctx.timeZone)},
  {t:t.priority,f:r=><Pill tone={isHigh(r)?"urg":"ok"}>{isHigh(r)?t.high:t.normal}</Pill>,sort:r=>isHigh(r)?t.high:t.normal},
  {t:t.state,f:r=>st(r)==="notRead"?<span className="g">{t.failed}</span>:<Pill tone={st(r)==="done"?"ok":"warn"}>{stWord(r)}</Pill>},
  {t:t.action,f:r=>r.own?desk.action(r.own):st(r)==="todo"?<Go href={r.href} icon={Play} primary>{t.start}</Go>:"—"}];
 return <>
  <Head icon={ListChecks} title={t.tasks} sub={t.tasksSub} acts={<><PrintRowsButton lang={ctx.lang} disabled={!rows.length} make={()=>({title:t.tasks,warnings:[desk.failed&&t.deptTasks+": "+t.failed],cols:[t.task,t.due,t.priority,t.state],
    rows:rows.map(r=>[{text:r.task+(r.n?` (${r.n})`:""),strong:true},dueWord(dueOf(r),ctx,t),isHigh(r)?{text:t.high,tone:"urgent" as const}:t.normal,st(r)==="notRead"?t.failed:stWord(r)])})}/>
   <button type="button" className="button-primary" aria-expanded={addOpen} onClick={()=>{setAddOpen(v=>!v);setSaid("");}} data-reception-add-task><Plus aria-hidden="true"/><span>{t.addTask}</span></button></>}/>
  <Said text={said}/>
   {addOpen&&<TaskAddForm ctx={ctx} t={t} ward={wardId} onWard={setWardId} onClose={()=>setAddOpen(false)} onDone={(m,id)=>{setAddOpen(false);setSaid(m);setAdded(l=>[id,...l]);setDeptTick(n=>n+1);}}/>}
  {desk.error&&<p className="cx-note urg" role="alert">{desk.error}</p>}
  {desk.failed&&<p className="g" role="status">{t.deptTasks}: {t.failed}</p>}
  <List rows={rows} cols={cols} rowKey={r=>r.id} lang={ctx.lang} empty={t.nothing} data="tasks" search={r=>r.task}
   chips={[["todo",t.todo],["doing",t.doing],["done",t.done]]} chipOf={st}/>
   {consentReminders&&ctx.params.get("view")==="consents"&&follow&&<ConsentFollowups follow={follow} lang={ctx.lang} timeZone={ctx.timeZone} t={t} onClosed={()=>setFollowTick(n=>n+1)}/>}
  {grid(<Chart key="t" title={t.tasks} sub={t.byState}><Donut rows={countBy(rows.filter(r=>st(r)!=="notRead"),stWord)} label={t.tasks} t={t}/></Chart>)}
 </>;
}

/* ---------------- Handover, Incidents (no reception service yet: the drawn list, empty, saying so) ---------------- */
/**
 * Handover, as drawn (Time, Note, By, State, "I have read it"): the handover NOTES addressed to a role or
 * person (M10 V515), read in the two scopes the service offers: inbox (open notes for this desk) and mine
 * (notes this desk sent). A note the desk sent is "To hand over" while open; an open note from someone else
 * is "To read" and its action acknowledges it with the service's own command. "Add note" leaves a note for
 * the next reception shift (the RECEPTION role). The service decides visibility and who may acknowledge;
 * a refusal is shown in its words.
 */
/** The longest note the service keeps, in one line. */
const NOTE_MAX=1000;
/** The service keeps a note as one line: each new line becomes "; ", or ";" when the note would then be too long, so nothing typed is lost. */
export function oneLineNote(text:string):string{
 const lines=text.split(/[\r\n]+/).map(x=>x.replace(/[\x00-\x1f\x7f]/g," ").trim()).filter(Boolean),note=lines.join("; ");
 return note.length>NOTE_MAX?lines.join(";"):note;
}
type HoNote={noteId:string;toRole:string;senderId:string;body:string;status:string;createdAt:string|null};
/** Handover notes of reception: read them, acknowledge them, leave one for the next shift. */
function HandoverPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const staff=useStaffDirectory(),self=useDrawnReception();
 const [read,setRead]=useState<{rows:HoNote[];mine:Set<string>}|null>(null),[failed,setFailed]=useState<""|"failed"|"denied"|"signedout">("");
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),{said,setSaid,failSaid}=useSaid();
 const [showForm,setShowForm]=useState(false),[noteText,setNoteText]=useState("");
 const ackKeys=useRef(new Map<string,string>()),addKey=useRef<{key:string;id:string}|null>(null);
 const load=useCallback(async()=>{
  const [inbox,mine]=await Promise.all([
   nursingCall("GET","handover-notes",undefined,"scope=inbox&limit=100"),
   nursingCall("GET","handover-notes",undefined,"scope=mine&limit=100")]);
  const parse=(r:typeof inbox):HoNote[]|null=>r.ok&&Array.isArray(r.data.notes)?(r.data.notes as Record<string,unknown>[])
   .filter(x=>typeof x.noteId==="string").map(x=>({noteId:String(x.noteId),toRole:tkStr(x.toRole),senderId:tkStr(x.senderId),body:tkStr(x.body),status:tkStr(x.status),createdAt:typeof x.createdAt==="string"?x.createdAt:null})):null;
  const a=parse(inbox),b=parse(mine);
  if(!a&&!b){setFailed([inbox,mine].every(r=>r.status===401)?"signedout":[inbox,mine].every(r=>[401,403,404].includes(r.status))?"denied":"failed");setRead(null);return;}
  const byId=new Map<string,HoNote>();for(const n of [...(b??[]),...(a??[])])byId.set(n.noteId,n);
  // Oldest first, as drawn: a new note is added at the end.
  setRead({rows:[...byId.values()].sort((x,y)=>String(x.createdAt??"").localeCompare(String(y.createdAt??""))),mine:new Set((b??[]).map(n=>n.noteId))});
  setFailed("");
 },[]);
 useEffect(()=>{void load();},[load]);
 const stateOf=(n:HoNote)=>n.status==="ACKNOWLEDGED"?"read":read?.mine.has(n.noteId)?"toHand":"toRead";
 const wordOf=(n:HoNote,tt:T)=>tt[stateOf(n)];
 // RA11: a note the service lists as sent by this person (scope "mine") is signed with the signed-in name when the staff directory does not know the sender.
 const nameOf=(n:HoNote)=>staff.find(n.senderId)?.displayName||(read?.mine.has(n.noteId)?self?.name:"")||"—";
 /** Acknowledges a handover note; the command id is kept until the service confirms. */
 async function haveRead(n:HoNote){
  const key=ackKeys.current.get(n.noteId)??uuidV4();ackKeys.current.set(n.noteId,key);
  setBusy(n.noteId);setError("");
  const r=await nursingCall("POST","handover-notes/"+n.noteId+"/acknowledge",{commandId:key});
  setBusy("");
  if(!r.ok){setError(refusedWith(t.refused,r.error,nursingRefusal(r.error,ctx.lang,serverMessage)));return;}
  ackKeys.current.delete(n.noteId);await load();
 }
 /** Leaves a handover note for reception; the same text keeps its command id until it is saved. */
 async function addNote(){
  const bodyText=oneLineNote(noteText);
  if(!bodyText){failSaid(t.fillIn+t.note);return;}
  if(!addKey.current||addKey.current.key!==bodyText)addKey.current={key:bodyText,id:uuidV4()};
  setBusy("new");setError("");
  const r=await nursingCall("POST","handover-notes",{commandId:addKey.current.id,toRole:"RECEPTION",body:bodyText});
  setBusy("");
  if(!r.ok){setError(refusedWith(t.refused,r.error,nursingRefusal(r.error,ctx.lang,serverMessage)));return;}
  addKey.current=null;setNoteText("");setShowForm(false);setSaid(t.noteWritten);await load();
 }
 // The drawn foot of the sheet: how many wait at the desk (identity or cashier) and in the queue now; a dash when the day was not read.
 const nowAt=(...s:Step[])=>ctx.day.kind==="ready"?String(arrivalsOf(ctx.day).filter(a=>s.includes(stepOf(a))).length):"—";
 const rows=read?.rows??[];
 const cols:Col<HoNote>[]=[{t:t.time,f:n=>time(n.createdAt),sort:n=>n.createdAt??""},
  {t:t.note,f:n=>n.body},{t:t.byCol,f:n=>nameOf(n),sort:n=>nameOf(n)},
  {t:t.state,f:n=><Pill tone="warn">{wordOf(n,t)}</Pill>},
  {t:t.action,f:n=>stateOf(n)==="toRead"?<button type="button" className="button-primary" disabled={busy===n.noteId} aria-busy={busy===n.noteId||undefined} onClick={()=>void haveRead(n)} data-reception-handover-read><Check aria-hidden="true"/><span>{t.haveRead}</span></button>:"—"}];
 return <>
  <Head icon={ArrowRightLeft} title={t.handover} sub={t.handoverSub} acts={<>
   <button type="button" className="button-primary" aria-expanded={showForm} onClick={()=>{setShowForm(v=>!v);setSaid("");setError("");}} data-reception-handover-add><Plus aria-hidden="true"/><span>{t.addNote}</span></button>
   <SheetButton label={t.printHandover} lang={ctx.lang} disabled={!read} make={(l):DeskSheet=>{const x=PL(l),head=[x.time,x.noteSheet,x.byCol,x.state],lines=rows.map(n=>[time(n.createdAt),n.body,nameOf(n),wordOf(n,x)]);
    return {title:x.handoverSheet,file:slug("handover"),period:dmy(facilityToday()),head,rows:lines,signs:["Sortant · Outgoing","Entrant · Incoming"],
     // The drawn sheet prints the table and, under it, the two figures of the desk.
     facts:[[x.waitingDesk,nowAt("toConfirm","atCashier")],[x.inQueue,nowAt("waiting")]]};}}/></>}/>
  <Said text={said}/>
  {showForm&&<div data-reception-card="handover-add"><FormCard title={t.addNoteTitle} data="handover-add" error={error&&<p className="cx-note urg" role="alert" data-reception-form-error="">{error}</p>}
   actions={<><button type="button" className="button-secondary" onClick={()=>setShowForm(false)}><X aria-hidden="true"/><span>{t.cancel}</span></button>
    <button type="button" className="button-primary" disabled={busy==="new"} onClick={()=>void addNote()} data-reception-handover-save><Check aria-hidden="true"/><span>{t.save}</span></button></>}>
   <Field label={t.note} wide><textarea className="in" maxLength={NOTE_MAX} value={noteText} onChange={e=>{setNoteText(e.target.value);setError("");}} data-reception-handover-note/></Field>
  </FormCard></div>}
  {!showForm&&error&&<p className="cx-note urg" role="alert">{error}</p>}
  {failed||!read?<StateCard phase={failed||"loading"} t={t} offline={t.stReadFailed} retry={()=>void load()}/>
   :<List rows={rows} cols={cols} rowKey={n=>n.noteId} lang={ctx.lang} empty={t.noHandover} data="handover" search={n=>[n.body,nameOf(n)].join(" ")}
     chips={[["toRead",t.toRead],["read",t.read],["toHand",t.toHand]]} chipOf={stateOf}/>}
  {grid(<StateChart key="s" ctx={ctx} t={t}/>,<div key="p">{ctx.charts.byPoint}</div>)}
 </>;
}
/**
 * Incidents, as drawn (Kind, Severity, What happened; Number, Kind, Severity, State, Open; the panel's
 * Print report) through the incidents service (/api/incidents/proxy, the nurse client in
 * lib/nursing/incidents). The drawn kinds and severities map to the service's closed codes; a privacy
 * breach has no service category, so it is reported as Other with the drawn kind written first in the
 * description. The list is this desk's own reports (scope=mine); a failed read says so, never "none".
 */
type IncKindKey="kindWrongRecord"|"kindFall"|"kindAggression"|"kindEquipment"|"kindPrivacy"|"kindOther";
type IncSevKey="sevLow"|"sevMedium"|"sevHigh";
const INC_KINDS:[IncKindKey,string][]=[["kindWrongRecord","WRONG_PATIENT_OR_RECORD"],["kindFall","PATIENT_FALL"],["kindAggression","VIOLENCE_OR_ABUSE"],["kindEquipment","EQUIPMENT_FAILURE"],["kindPrivacy","PRIVACY_BREACH"],["kindOther","OTHER"]];
const INC_SEVS:[IncSevKey,string][]=[["sevLow","MINOR"],["sevMedium","MODERATE"],["sevHigh","SEVERE"]];
/** Incidents reported at reception, with the form for a new one. */
function IncidentsPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const lang=ctx.lang,staff=useStaffDirectory();
 const [read,setRead]=useState<{rows:IncidentRow[]|null;failed:boolean;status?:number}>({rows:null,failed:false});
 const [tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setRead(r=>({rows:r.rows,failed:false}));
  void listIncidents("mine").then(r=>{if(live)setRead(r);});return()=>{live=false;};},[tick]);
 const [showForm,setShowForm]=useState(false),[kind,setKind]=useState(""),[sev,setSev]=useState(""),[what,setWhat]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),{said,setSaid,failSaid}=useSaid();
 const intent=useRef<{key:string;id:string}|null>(null);
 const kindWord=(code:string,tt:T)=>{const drawn=INC_KINDS.find(([,c])=>c===code&&code!=="OTHER")??INC_KINDS.find(([k,c])=>c===code);
  if(drawn)return tt[drawn[0]];
  const lib=INCIDENT_CATEGORIES.find(c=>c.code===code);return lib?lib[lang]:code;};
 const sevWord=(code:string,tt:T)=>code==="MODERATE"?tt.sevMedium:code==="SEVERE"||code==="DEATH"?tt.sevHigh:tt.sevLow;
 const stateOf=(r:IncidentRow)=>r.status==="UNDER_REVIEW"?"underReview":r.status==="REPORTED"||r.status===""?"sent":"closed";
 const stateWord=(r:IncidentRow,tt:T)=>tt[stateOf(r)];
 const stateTone=(r:IncidentRow)=>stateOf(r)==="closed"?"off":"info";
 const reporter=(r:IncidentRow,tt:T)=>r.hideReporter?tt.reporterHidden:staff.find(r.reportedById)?.displayName||"—";
 const whenOf=(r:IncidentRow)=>r.createdAt?showTime(r.createdAt):"—";
 /** The drawn incident report: five label and value lines, the description as text, two signatures. The CSV keeps the same facts. */
 const reportSheet=(r:IncidentRow)=>(l:Lang):DeskSheet=>{const x=PL(l),facts=[[x.kindSheet,kindWord(r.category,x)],[x.when,whenOf(r)],[x.severity,sevWord(r.severity,x)],[x.reporterSheet,reporter(r,x)],[x.state,stateWord(r,x)]];
  return {title:x.incidentSheet,file:slug("incident-"+(r.number??r.id.slice(0,8))),number:incidentNo(r),head:[],rows:facts,note:r.description,signs:["Déclarant · Reporter","Responsable · Manager"]};};
 // Row whose panel is open; shared by the row click and the Open button.
 const [picked,setPicked]=useState<string|null>(null);
 async function submit(){
  const drawnKind=INC_KINDS.find(([k])=>k===kind);
  const empty=!drawnKind?t.kind:!sev?t.severity:!what.trim()?t.whatHappened:"";
  if(empty||!drawnKind){failSaid(t.fillIn+empty);return;}
  const description=what.trim().replace(/\s*[\r\n]+\s*/g,"; ");   // the service refuses line breaks: sent as one line
  const key=JSON.stringify([drawnKind[1],sev,description]);
  if(!intent.current||intent.current.key!==key)intent.current={key,id:uuidV4()};
  const built=incidentBody({category:drawnKind[1],severity:sev,description},intent.current.id,1);   // any text is accepted, as drawn and as the service does
  if(!built.ok){setError(tooLong(lang,t.whatHappened,description,INCIDENT_DESCRIPTION_MAX)||t.refused+t.unknown);return;}
  setBusy(true);setError("");
  const r=await incidentsCall("POST","reports",built.body);
  setBusy(false);
  if(!r.ok){setError(LOST_CODE.test(r.error)?t.lost:t.refused+(r.status===403?t.forbidden:t.unknown));return;}
  intent.current=null;setKind("");setSev("");setWhat("");setShowForm(false);setSaid(t.incSentMsg);setTick(n=>n+1);
 }
 const rows=read.rows??[];
 const cols:Col<IncidentRow>[]=[{t:t.number,f:r=><b>{incidentNo(r)}</b>,sort:r=>String(r.number??0).padStart(12,"0")},
  {t:t.kind,f:r=>kindWord(r.category,t),sort:r=>kindWord(r.category,t)},
  {t:t.severity,f:r=><Pill tone={r.severity==="SEVERE"||r.severity==="DEATH"?"urg":"warn"}>{sevWord(r.severity,t)}</Pill>},
  {t:t.state,f:r=><Pill tone={stateTone(r)}>{stateWord(r,t)}</Pill>},
  // Open shows the chosen report in the side panel (was a button with no action).
  {t:t.action,f:r=><button type="button" className="button-secondary" onClick={()=>setPicked(r.id)} data-reception-incident-open><Eye aria-hidden="true"/><span>{t.open}</span></button>}];
 return <>
  <Head icon={AlertOctagon} title={t.incidents} sub={t.incidentsSub} acts={<><PrintRowsButton lang={lang} disabled={!rows.length} make={()=>({title:t.incidents,cols:[t.number,t.kind,t.when,t.severity,t.state],
    rows:rows.map(r=>[{text:incidentNo(r),strong:true},kindWord(r.category,t),whenOf(r),r.severity==="SEVERE"||r.severity==="DEATH"?{text:sevWord(r.severity,t),tone:"urgent" as const}:sevWord(r.severity,t),stateWord(r,t)])})}/><RegisterComplaint lang={lang}/><button type="button" className="button-primary" aria-expanded={showForm} onClick={()=>{setShowForm(v=>!v);setSaid("");setError("");}} data-reception-report-incident><AlertOctagon aria-hidden="true"/><span>{t.report}</span></button></>}/>
  <Said text={said}/>
  {showForm&&<div data-reception-card="incident-add"><FormCard title={t.reportTitle} data="incident-add" error={error&&<p className="cx-note urg" role="alert" data-reception-form-error="">{error}</p>}
   actions={<><button type="button" className="button-secondary" onClick={()=>setShowForm(false)}><X aria-hidden="true"/><span>{t.cancel}</span></button>
    <button type="button" className="button-primary" disabled={busy} aria-busy={busy||undefined} onClick={()=>void submit()} data-reception-incident-send><Check aria-hidden="true"/><span>{t.sendReport}</span></button></>}>
   <Field label={t.kind}><select className="in" value={kind} onChange={e=>{setKind(e.target.value);setError("");}} data-reception-incident-kind><option value="">{t.choose}</option>{INC_KINDS.map(([k])=><option key={k} value={k}>{t[k]}</option>)}</select></Field>
   <Field label={t.severity}><select className="in" value={sev} onChange={e=>{setSev(e.target.value);setError("");}} data-reception-incident-sev><option value="">{t.choose}</option>{INC_SEVS.map(([k,c])=><option key={c} value={c}>{t[k]}</option>)}</select></Field>
   <Field label={t.whatHappened} wide><textarea className="in" value={what} onChange={e=>{setWhat(e.target.value);setError("");}} data-reception-incident-what/></Field>
  </FormCard></div>}
  {!showForm&&error&&<p className="cx-note urg" role="alert">{error}</p>}
  {read.failed||read.rows===null?<StateCard signedOut={read.failed&&read.status===401} phase={!read.failed?"loading":[401,403,404].includes(read.status??0)?"denied":"failed"} t={t} offline={t.stReadFailed} retry={()=>setTick(n=>n+1)}/>
   :<List rows={rows} cols={cols} rowKey={r=>r.id} lang={lang} empty={t.incNone} data="incidents" sel={picked} onSel={setPicked} search={r=>[incidentNo(r),kindWord(r.category,t),r.description].join(" ")}
     chips={[["sent",t.sent],["underReview",t.underReview],["closed",t.closed]]} chipOf={stateOf}
     panel={r=><><h2>{incidentNo(r)} · {kindWord(r.category,t)}</h2><Pill tone={stateTone(r)}>{stateWord(r,t)}</Pill>
      <Kv rows={[[t.when,whenOf(r)],[t.severity,sevWord(r.severity,t)],[t.reportedBy,reporter(r,t)]]}/>
      <p>{r.description}</p>
      <Row><SheetButton label={t.printReport} lang={lang} make={reportSheet(r)}/></Row></>}/>}
  {grid(<Chart key="k" title={t.byKind} sub={t.reportedHere}>{read.rows?<HBars rows={countBy(rows,r=>kindWord(r.category,t))} t={t}/>:<Problem text={t.incFailed} t={t}/>}</Chart>)}
 </>;
}

/* ---------------- Team & roster (M24: who works on a day in the caller's own department) ---------------- */
type TeamShift={staffId:string;staffNumber:string|null;displayName:string|null;role:string|null;shiftId:string;shiftCode:string|null;startsAt:string;endsAt:string;
 state:"ON_LEAVE"|"CLOCKED_IN"|"FINISHED"|"UPCOMING"|"DUE"};
type TeamDay={date:string;timeZone:string|null;unit:{code:string;name:string|null}|null;items:TeamShift[]};
/* Vacancies keep coming from the published rosters (M24): a shift on the chosen day with no staff assigned is shown as Vacant. */
type Roster={id:string;status:string;departmentCode:string;periodStart:string;periodEnd:string};
type RosterShift={id:string;startsAt:string;endsAt:string;staffId?:string|null};
const isRosters=(v:unknown):v is {items:Roster[]}=>!!v&&Array.isArray((v as {items?:unknown}).items);
/** on: this session holds an M24 grant beyond its own self-service ones; without it the roster list is refused, so it is not asked for. */
function useVacancies(date:string,timeZone:string|null|undefined,on:boolean){
 const {state}=useRead<{items:Roster[]}>(on?"/api/hr/proxy/rosters?page=0&size=25":null,0,isRosters);
 const [rows,setRows]=useState<null|(RosterShift&{dept:string})[]>(null);
 const ids=state.phase==="ready"?state.data.items.filter(r=>r.status!=="DRAFT"&&r.status!=="CANCELLED"&&r.periodStart.slice(0,10)<=date&&date<=r.periodEnd.slice(0,10)).slice(0,4):[];
 const key=ids.map(r=>r.id).join(",");
 useEffect(()=>{let live=true;
  if(state.phase!=="ready"){setRows(null);return;}
  void Promise.all(ids.map(async r=>{const d=await getJson<{shifts?:RosterShift[]}>("/api/hr/proxy/rosters/"+encodeURIComponent(r.id));
   return (d.ok?d.data.shifts??[]:[]).filter(s=>!s.staffId&&typeof s.startsAt==="string"&&facilityDay(new Date(s.startsAt),timeZone)===date).map(s=>({...s,dept:r.departmentCode}));}))
   .then(l=>{if(live)setRows(l.flat().sort((a,b)=>a.startsAt.localeCompare(b.startsAt)));});
  return()=>{live=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[state.phase,key,date]);
 return rows;
}
const isTeamDay=(v:unknown):v is TeamDay=>!!v&&Array.isArray((v as {items?:unknown}).items);
/** Drawn as On duty / Off duty: a shift running now is on duty, whether or not the person has clocked in. The exact HR state stays in the badge's hint and in the search. */
const onDutyNow=(s:string)=>s==="CLOCKED_IN"||s==="DUE";
/**
 * GET /api/hr/proxy/rosters/shifts?date=YYYY-MM-DD. No unit is sent: the HR service answers for the caller's own department.
 * The date picker defaults to today in the facility time zone. Refusals and failures are shown in words (why()).
 */
function TeamPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const today=facilityDay(ctx.now,ctx.timeZone)??"";
 // m01.reception.teamView: as drawn the list is today's; EXTENDED adds the date field and the vacant shifts.
 const {teamExtended}=useReceptionSettings(),[picked,setDate]=useState(today),date=teamExtended?picked:today;
 const {state,read}=useRead<TeamDay>(date?"/api/hr/proxy/rosters/shifts?date="+encodeURIComponent(date):null,0,isTeamDay);
 const rows=state.phase==="ready"?state.data.items:[];
 const word=(s:string)=>({CLOCKED_IN:t.stClockedIn,DUE:t.stDue,UPCOMING:t.stUpcoming,FINISHED:t.stFinished,ON_LEAVE:t.stOnLeave} as Record<string,string>)[s]??s;
 const staff=useStaffDirectory();
 // The signed-in person's own staff number (their own workday): their row says "You" instead of offering a message to themselves.
 const mine=useRead<{staffNumber?:string|null}>(today?"/api/hr/proxy/me/workday?date="+today:null,0,(v):v is {staffNumber?:string|null}=>!!v&&typeof v==="object");
 const me=mine.state.phase==="ready"?mine.state.data.staffNumber??null:null;
 const unit=state.phase==="ready"?state.data.unit:null;
 const cols:Col<TeamShift>[]=[{t:t.name,f:s=><Who name={s.displayName||"—"} sub={jobTitle(s.role,ctx.lang)||""}/>,sort:s=>s.displayName??""},
  // Place is where the person works: the unit this list was read for. The shift code stays as a hint and in the search.
  {t:t.place,f:s=><span title={s.shiftCode??undefined}>{departmentName(unit?.name,ctx.lang)||unit?.code||"—"}</span>,sort:()=>unit?.name??""},
  {t:t.hours,f:s=>`${time(s.startsAt)} – ${time(s.endsAt)}`,sort:s=>s.startsAt},{t:t.state,f:s=><Pill tone={onDutyNow(s.state)?"ok":"warn"}><span title={word(s.state)}>{onDutyNow(s.state)?t.onDutyS:t.offDuty}</span></Pill>},
  {t:t.action,f:s=>{if(me&&s.staffNumber===me)return t.you;
   const ref=staff.find(s.staffId)?.userRef??null;
   // As drawn, the message is written on the Messages page, with this person already chosen (?to=).
   return ref?<button type="button" className="button-secondary" onClick={()=>ctx.go(deskHref("messages","to="+encodeURIComponent(ref)))} data-reception-team-message><Send aria-hidden="true"/><span>{t.sendMessage}</span></button>
    :<button type="button" className="button-secondary" disabled title={t.noAccount} data-reception-team-message><Send aria-hidden="true"/><span>{t.sendMessage}</span><span className="visually-hidden"> ({t.noAccount})</span></button>;}}];
 const vacant=useVacancies(date,ctx.timeZone,teamExtended&&(ctx.can?.("M24")??false));
 return <>
  <Head icon={UsersRound} title={t.team} sub={t.teamSub} acts={<PrintRowsButton lang={ctx.lang} disabled={!rows.length} make={()=>({title:t.team,filters:[dmy(date),departmentName(unit?.name,ctx.lang)||unit?.code],cols:[t.name,ctx.lang==="fr"?"Fonction":"Job",t.hours,t.state],
   rows:rows.map(s=>[{text:s.displayName||null,strong:true},jobTitle(s.role,ctx.lang)||null,`${time(s.startsAt)} – ${time(s.endsAt)}`,word(s.state)||null])})}/>}/>
  {teamExtended&&<Row><Field label={t.date}><DateInput className="in" type="date" value={date} onChange={e=>setDate(e.target.value||today)} data-reception-team-date/></Field></Row>}
  {state.phase!=="ready"?<StateCard phase={state.phase} signedOut={state.signedOut} t={t} offline={t.stReadFailed} retry={()=>void read()}/>
   :<List rows={rows} cols={cols} rowKey={s=>s.shiftId+":"+s.staffId} lang={ctx.lang} empty={t.noTeam} data="team" search={s=>[s.displayName,s.staffNumber,s.role,jobTitle(s.role,ctx.lang),s.shiftCode,word(s.state)].join(" ")}
     chips={[["on",t.onDutyS],["off",t.offDuty]]} chipOf={s=>onDutyNow(s.state)?"on":"off"}/>}
  {teamExtended&&vacant&&vacant.length>0&&<Card data="team-vacant"><table className="list-rows"><caption className="visually-hidden">{t.vacant}</caption>
   <thead><tr><th scope="col">{t.name}</th><th scope="col">{t.place}</th><th scope="col">{t.hours}</th></tr></thead>
   <tbody>{vacant.map(v=><tr key={v.id}><td data-label={t.name}><Pill tone="warn">{t.vacant}</Pill></td><td data-label={t.place}>{v.dept}</td><td data-label={t.hours}>{time(v.startsAt)} – {time(v.endsAt)}</td></tr>)}</tbody></table></Card>}
  {grid(<Chart key="j" title={t.teamToday} sub={t.byJob}>{state.phase!=="ready"?<Problem text={why(t,state.phase)} t={t}/>
   :<Donut rows={countBy(rows,s=>jobTitle(s.role,ctx.lang)||"—")} label={t.teamToday} t={t}/>}</Chart>)}
 </>;
}

/* ---------------- Reports ---------------- */
const NEW_TODAY:Record<Lang,string>={en:"New patients registered today",fr:"Nouveaux patients enregistrés aujourd’hui"};
const isRecentPage=(v:unknown):v is {items:{registeredAt?:string}[];nextCursor?:string|null}=>!!v&&typeof v==="object"&&Array.isArray((v as {items?:unknown}).items);
/** How many of the newest records were registered on that hospital day: a number, or "N+" when the page read is full of that day and more follow. */
export function registeredOn(page:{items:{registeredAt?:string}[];nextCursor?:string|null},day:string,timeZone?:string|null):number|string{
 const n=page.items.filter(i=>!!i.registeredAt&&facilityDay(new Date(i.registeredAt),timeZone)===day).length;
 return n>0&&n===page.items.length&&page.nextCursor?n+"+":n;
}
function ReportsPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const lang=ctx.lang,list=todaysArrivals(ctx.day),ready=ctx.day.kind==="ready";
 const [tab,setTab]=useState<"a"|"q"|"p"|"r">("a");
 const day=ctx.loaded?.day;const counts=(day?.phase==="ready"?(day.body as {statusCounts?:Record<string,number>})?.statusCounts:undefined)??null;
 const total=day?.phase==="ready"?(day.body as {total?:number})?.total??null:null;
 // To verify: the worklist's server total (uncapped) when present, else its list length ("N+" when the list was cut).
 const prov=ctx.loaded?.provisional,provBody=prov?.phase==="ready"?prov.body as {items?:unknown[];total?:number;truncated?:boolean}:null;
 const provN:number|string|null=!provBody||!Array.isArray(provBody.items)?null:typeof provBody.total==="number"?provBody.total:provBody.truncated?provBody.items.length+"+":provBody.items.length;
 // Arrival figures: server counts when the arrivals reply carries them; else the list ("N+" when cut at 500).
 const dc=ctx.day.kind==="ready"?ctx.day.day.counts:undefined;
 const fig=(server:number|undefined,listCount:number)=>ctx.day.kind==="ready"?shownCount(ctx.day.day,server,listCount):null;
 // "of N today" leaves cancelled appointments out.
 const liveTotal=total===null?null:total-(counts?.CANCELLED??0);
 const kpi=(n:number,icon:LucideIcon,label:string,v:number|string|null,sub:string,href:string,tone?:"ok"|"warn"|"urg")=>{const I=icon;return <Link key={n} href={href} className={"cx-kpi"+(tone?" "+tone:"")} data-tone={tone} onClick={e=>workspaceNavigationIntent(e,href)}>
  <span aria-hidden="true"><I/></span><div><small>{label}</small><b>{v===null?"—":v}</b><small>{sub}</small></div></Link>;};
 const bookedBody=day?.phase==="ready"?day.body as {bookedByService?:Record<string,number>;bookedByServiceNames?:Record<string,{en?:string|null;fr?:string|null}>}|null:undefined;
 const bookedRaw=bookedBody?.bookedByService;
 // The service by name in the page language; its code while it has none (V567).
 const booked=bookedRaw&&typeof bookedRaw==="object"?Object.entries(bookedRaw).filter(([,v])=>typeof v==="number"&&v>0).map(([k,v])=>[bookedBody?.bookedByServiceNames?.[k]?.[lang]||/* a service without a name reads as words, as in the list, never as its code */serviceName({resource_code:k},lang)||k,v] as [string,number]):null;
 const apptChart=<Chart key="ap" title={t.apptsToday} sub={t.byState}>{counts?<Donut rows={Object.entries(counts).filter(([,v])=>typeof v==="number"&&v>0).map(([k,v])=>[apptWords(t)[k]??k,v] as [string,number])} label={t.apptsToday} t={t}/>:<Problem text={t.failed} t={t}/>}</Chart>;
 const tabs:["a"|"q"|"p"|"r",string][]=[["a",t.arrivals],["q",t.tQueue],["p",t.appointments],["r",t.tReg]];
 // New patients registered today: counted in the newest records of the patient list (the read of the Patients page, 100 at most), on the hospital's
 // own day. With more than 100 in one day the figure says "100+". The registry has no count by day; nothing is guessed.
 const canRecords=ctx.can?.("M01")??false,recent=useRead<{items:{registeredAt?:string}[];nextCursor?:string|null}>(canRecords?"/api/registry/proxy/page?order=recent&limit=100":null,0,isRecentPage);
 const newToday=recent.state.phase==="ready"?registeredOn(recent.state.data,facilityToday(),ctx.timeZone):null;
 const [pick,setPick]=useState<DocPick|null>(null),{toast,say}=useToast();   // the open print preview; the drawing's toast
 const docTable=(ids:string[])=><DocTable docs={docRows(ids)} t={t} lang={lang} onPreview={id=>setPick({id})}/>;
 /** Export: today's arrivals as a spreadsheet file, as drawn. The daily figures are exported from the daily report's own preview. */
 const arrivalsFile=():Sheet=>({title:t.arrivals,file:"reception-"+facilityToday(),head:[t.number,t.name,t.cameBy,t.arrived,lang==="fr"?"Étape":"Step"],
  rows:[...list].sort((a,b)=>a.queueNumber-b.queueNumber).map(a=>[ticketNo(a.queueNumber),a.declaredName||"—",t[a.channel]??a.channel,time(a.recordedAt),t[stepOf(a)]])});
 const daily=(l:Lang):Sheet=>{const x=PL(l),fr=l==="fr",sheet:Sheet={title:docTitle("daily",l),file:slug("daily-report"),period:dmy(facilityToday()),report:true,head:fr?["Mesure","Nombre"]:["Measure","Number"],
  signs:["Réception · Reception","Chef de service · Head of department"],
  rows:[[x.kArrivals,String(fig(dc?.total,list.filter(a=>a.state!=="CANCELLED").length)??"—")],...(["toConfirm","atCashier","waiting","called","seen","removed"] as const).map(k=>[x[k],String(fig(dc?.byStage[STAGE_KEY[k]],list.filter(a=>stepOf(a)===k).length)??"—")]),
   [x.apptsToday,liveTotal===null?"—":String(liveTotal)],[x.kMissed,counts?String(counts.NO_SHOW??0):"—"],[fr?"Dossiers à vérifier":"Records to verify",provN===null?"—":String(provN)],
   // Only for a job that reads the patient list; a dash when the list could not be read (never taken for "none").
   ...(canRecords?[[NEW_TODAY[l],newToday===null?"—":String(newToday)]]:[])]};
  // On paper: the figures of the day first, then where each arrival stands, as a table and as bars. The file keeps every row.
  const figures=[0,7,8,9,...(canRecords?[10]:[])].map(i=>({label:sheet.rows[i][0],value:sheet.rows[i][1]})),stages=sheet.rows.slice(1,7);
  return {...sheet,sections:[{type:"figures",items:figures},{type:"table",title:x.byStateTitle,columns:sheet.head,rows:stages},
   {type:"chart",title:x.byStateTitle,points:stages.map(([label,n])=>({label,value:n==="—"?null:Number(n)}))}]};};
 // The desk service answers today and the arrivals of the last seven days, nothing older: that is said, and no other period is offered.
 const week=ctx.day.kind==="ready"?ctx.day.day.lastSevenDays??null:null,arrived=dc?.total??null,yesterday=week&&week.length>1?week[week.length-2].arrivals:null;
 const say2=(en:string,fr:string)=>lang==="fr"?fr:en;
 const weekRows=(week??[]).map(d=>[dayWord(d.serviceDay,lang,{weekday:"long",day:"numeric",month:"long"}),String(d.arrivals)]);
 const report:ReportDoc={title:say2("Reception report","Rapport de la réception"),period:dayWord(facilityToday(),lang),before:week&&week.length>1?dayWord(week[week.length-2].serviceDay,lang):undefined,file:"reception-report",
  figures:[{key:"a",label:t.kArrivals,value:fig(dc?.total,list.filter(a=>a.state!=="CANCELLED").length),before:yesterday},{key:"s",label:t.seen,value:fig(dc?.byStage.SEEN,list.filter(a=>stepOf(a)==="seen").length)},
   {key:"p",label:t.apptsToday,value:liveTotal},{key:"m",label:t.kMissed,value:counts?counts.NO_SHOW??0:null},{key:"v",label:t.kVerify,value:provN},...(canRecords?[{key:"n",label:NEW_TODAY[lang],value:newToday}]:[])],
  charts:[{key:"state",title:t.byStateTitle,rows:stateRows(ctx.day,t)},...(counts?[{key:"appt",title:t.apptsToday,rows:Object.entries(counts).filter(([,v])=>typeof v==="number"&&v>0).map(([k,v])=>[apptWords(t)[k]??k,v] as [string,number])}]:[]),...(booked?[{key:"booked",title:t.bookings+" ("+t.allDates+")",rows:booked}]:[])],
  detail:{title:say2("Arrivals, last 7 days","Arrivées, 7 derniers jours"),head:[t.date,t.arrivals],numeric:[1],rows:weekRows,total:weekRows.length?totalRow(weekRows,[1],lang):undefined,unread:ready?week?undefined:t.failed:ctx.why},
  notes:[say2("The desk service gives today and the arrivals of the last 7 days. Older days are not available on this page.","Le service d’accueil donne le jour présent et les arrivées des 7 derniers jours. Les jours plus anciens ne sont pas disponibles sur cette page.")]};
 return <>
  <Head icon={ChartColumn} title={t.reports} sub={t.reportsSub+ctx.dayWords} acts={<><SheetButton label={t.printDaily} make={daily} lang={lang} primary disabled={!ready}/><button type="button" className="button-secondary" disabled={!ready} onClick={()=>{downloadCsv(arrivalsFile());say(workflowText(lang).exported);}} data-reception-report-export><Download aria-hidden="true"/><span>{t.export}</span></button></>}/>
  <div className="cx-kpis" data-reception-report-counts>
   {kpi(1,UserCheck,t.kArrivals,fig(dc?.total,list.filter(a=>a.state!=="CANCELLED").length),yesterday!==null&&arrived!==null?say2(`${yesterday} yesterday`,`${yesterday} hier`):t.today.toLowerCase(),deskHref("arrivals"))}
   {kpi(2,CheckCheck,t.seen,fig(dc?.byStage.SEEN,list.filter(a=>stepOf(a)==="seen").length),t.goneInS,deskHref("queue"),"ok")}
   {kpi(3,UserX,t.kMissed,counts?counts.NO_SHOW??0:null,counts===null?(day?.phase==="loading"?t.loading:day?.phase==="denied"?t.denied:t.failed):liveTotal!==null?`${t.of} ${liveTotal} ${t.today.toLowerCase()}`:t.today.toLowerCase(),deskHref("appointments"),"urg")}
   {kpi(4,ShieldCheck,t.kVerify,provN,t.records,deskHref("patients"),"warn")}
  </div>
  <Tabs tabs={tabs} value={tab} onChange={setTab}/>
  <div role="tabpanel">
   {tab==="a"&&<>{grid(<div key="w">{ctx.charts.byWeek}</div>,<div key="h">{ctx.charts.byHour}</div>,<div key="c">{ctx.charts.byHow}</div>,<StateChart key="s" ctx={ctx} t={t}/>)}{docTable(["register","daily"])}</>}
   {tab==="q"&&<>{grid(<div key="p">{ctx.charts.byPoint}</div>,<StateChart key="s" ctx={ctx} t={t}/>)}{docTable(["queuelist","ticket","poster","doorcard"])}</>}
   {tab==="p"&&<>{grid(apptChart,<Chart key="b" title={t.bookings} sub={t.allDates}>{booked?<HBars rows={booked} t={t}/>:<Problem text={t.failed} t={t}/>}</Chart>)}{docTable(["apptlist","slip"])}</>}
   {tab==="r"&&<>{grid(<RecordCharts key="r" t={t} canRegistry={ctx.can?.("M01")??false} canOhn={ctx.can?.("programmes")??false}/>)}{docTable(["regform","card"])}</>}
  </div>
  {/* The numbers of the charts as a table, and the whole report on paper or in a file. */}
  {tab==="a"&&<ReportTable lang={lang} detail={report.detail!}/>}
  <Row><ReportActions lang={lang} doc={report} off={!ready}/></Row>
  <p className="cx-note">{report.notes![0]}</p>
  {pick&&<DocPreview key={pick.id} pick={pick} ctx={ctx} t={t} daily={daily} onClose={()=>setPick(null)}/>}
  {toast}
 </>;
}

/* ---------------- Help (the drawn steps) ---------------- */
const HELP:{en:[string,string];fr:[string,string];page:string}[]=[
 {en:["A patient scanned the QR code","Arrivals, Confirm identity, then Send to triage queue"],fr:["Un patient a scanné le QR code","Arrivées, confirmer l’identité, puis envoyer au triage"],page:"arrivals"},
 {en:["No phone","Arrivals, Add walk-in"],fr:["Pas de téléphone","Arrivées, ajouter sans rendez-vous"],page:"arrivals"},
 {en:["New patient","Register patient. Search first; never register the same person twice"],fr:["Nouveau patient","Enregistrer un patient. Cherchez d’abord ; jamais deux fois la même personne"],page:"register"},
 {en:["Emergency","Alert the emergency nurse at once. Register and pay afterwards"],fr:["Urgence","Alerter aussitôt l’infirmier des urgences. Enregistrer et payer après"],page:""},
 {en:["No connection","Print the queue list, note numbers on paper and enter them when the connection returns"],fr:["Pas de connexion","Imprimez la file, notez sur papier et saisissez au retour de la connexion"],page:"queue"},
 {en:["Two records for one person","Patients, open the record, Ask to merge. The records office decides"],fr:["Deux dossiers pour une personne","Patients, ouvrir le dossier, demander la fusion. Le bureau des dossiers décide"],page:"patients"}];
function HelpPage({ctx,t}:{ctx:DeskCtx;t:T}){
 const lang=ctx.lang;
 return <>
  <Head icon={CircleHelp} title={t.help} sub={t.helpSub}/>
  <List rows={HELP} rowKey={h=>h.en[0]} lang={lang} empty={t.nothing} data="help" urgent={h=>!h.page} search={h=>h[lang].join(" ")}
   cols={[{t:t.task,f:h=><b>{h[lang][0]}</b>},{t:t.steps,f:h=>h[lang][1]},{t:t.action,f:h=><Go href={h.page?deskHref(h.page):"/workforce"} icon={ArrowRight}>{t.open}</Go>}]}/>
 </>;
}

/** One drawn reception page. */

export function ReceptionPage({page,ctx}:{page:ReceptionPageId;ctx:DeskCtx}){
 // French wording is a hospital setting (m01.reception.frenchWording): corrected French, or the drawing's literal words.
 const rs=useReceptionSettings();
 SHEET_WORDING=rs.frenchWording;
 const t=withFrenchWording(P[ctx.lang] as T,ctx.lang,rs.frenchWording);
 // Resume on My work returns to a half-done identity confirmation or registration: "<page>|<arrival id>" only, never a patient's data.
 const halfDoneArrival=ctx.params.get("arrival")??"";
 useEffect(()=>{if(page!=="register"&&(page!=="identify"||!halfDoneArrival))return;
  try{sessionStorage.setItem(HALF_DONE,page+"|"+halfDoneArrival);}catch{/* storage refused */}},[page,halfDoneArrival]);
 const body=page==="arrivals"?<ArrivalsPage ctx={ctx} t={t}/>:page==="identify"?<IdentifyPage ctx={ctx} t={t}/>:page==="register"?<RegisterPage ctx={ctx} t={t}/>
  :page==="appointments"?<AppointmentsPage ctx={ctx} t={t}/>:page==="queue"?<QueuePage ctx={ctx} t={t}/>
  :page==="patients"?<PatientsPage ctx={ctx} t={t}/>:page==="documents"?<DocumentsPage ctx={ctx} t={t}/>:page==="messages"?<MessagesPage ctx={ctx} t={t}/>
  :page==="workday"?<WorkdayPage ctx={ctx} t={t}/>:page==="tasks"?<TasksPage ctx={ctx} t={t}/>:page==="handover"?<HandoverPage ctx={ctx} t={t}/>
  :page==="incidents"?<IncidentsPage ctx={ctx} t={t}/>:page==="team"?<TeamPage ctx={ctx} t={t}/>:page==="reports"?<ReportsPage ctx={ctx} t={t}/>
  :page==="help"?<HelpPage ctx={ctx} t={t}/>:<StockPage lang={ctx.lang} known={!!rs.loaded} hidden={rs.stockRequestsScreen==="HIDDEN"} on={!!rs.loaded&&rs.stockRequestsScreen!=="HIDDEN"&&!!ctx.href("M22-S03")}/>;
 // HIDDEN (m01.reception.stockRequestsScreen): no stock page and no stock reads; the page waits for the setting so the default never flashes.
 return <>{body}</>;
}
