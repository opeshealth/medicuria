/**
 * Drawn steps that no service carries out: they are recorded on the record by the operations service, and withSteps adds them to a register. A
 * register file never needs to name them; giving a step an entry in its own `acts` is what takes it out of here. A register with `forms` records
 * nothing here: its buttons open the page's working forms.
 */
import type {Bi} from "../spec-types.ts";
import {SPEC} from "../spec.ts";
import {uuidV4} from "../../../uuid";
import {mayRead} from "../../../app-shell/viewer-access";
import {call as operations,OperationsError} from "../../../facility-configuration/api";
import {optionCode,savedWords} from "../model.ts";
import {row,s,UUID,when,type Binding,type CreateWire,type R,type Wire,type Values} from "./shared";
import {opsOnce} from "./operations-calls";

/* ---- Drawn steps with no module service (operations V1241, AdminStepStore): the step is recorded in the history of the record, and a started
   review is a new record of the register. The state shown stays the one the record's own service reports; only a record that lives here, or a
   decision kept only here (DECIDED_HERE), takes the state of its recorded steps. The server holds the drawing's catalogue. ---- */
type StepRow={stepId:string;recordRef:string;step:string;fromState:string|null;toState:string;values:Record<string,string>;reason:string|null;actorId:string;
 recordedAt:string};
const stepRef=(key:string)=>/^[A-Za-z0-9._:-]{1,80}$/.test(key)?key:"";
const startRefs=new Map<string,string>();
export const stepped=new WeakSet<Binding>();

/* Drawn steps whose whole meaning is the record itself (a review decision, a plan, what was done or found): recording them is the step.
   Every other step recorded here is a note: its button reads "Write a note", and its form says that nothing else happens. */
const RECORD_ONLY_WHY:Record<string,Bi>={
 "sync.send":["The server cannot push a queue that is still on a device: the device sends its own changes when it is back online. This records that someone asked for it.",
  "Le serveur ne peut pas envoyer une file restée sur un appareil : l’appareil envoie ses changements quand il revient en ligne. Ceci enregistre la demande."],
 "sync.drop":["The change stays on the device: only the person who made it can withdraw it there. This records why someone wants it dropped.",
  "Le changement reste sur l’appareil : seule la personne qui l’a fait peut l’y retirer. Ceci enregistre pourquoi on veut l’abandonner."],
 "health.ok":["A service reads healthy again by itself when its measures are good. Its incident is closed under IT incidents.",
  "Un service redevient normal de lui-même quand ses mesures sont bonnes. Son incident se clôt dans Incidents informatiques."],
 "partners.no":["A partner cannot be refused in the system. One that nobody approves stays switched off and exchanges nothing.",
  "Un partenaire ne peut pas être refusé dans le système. Celui que personne n’approuve reste désactivé et n’échange rien."],
 "apps.no":["An application cannot be refused in the system. One that nobody approves has no access.",
  "Une application ne peut pas être refusée dans le système. Celle que personne n’approuve n’a aucun accès."],
 "services.no":["The draft stays in the list and is not in force until somebody approves it.","Le brouillon reste dans la liste et n’est pas en vigueur tant que personne ne l’approuve."],
 "publications.no":["The change stays in the list and is not in force until somebody approves it.","Le changement reste dans la liste et n’est pas en vigueur tant que personne ne l’approuve."],
 "integration.hold":["The message keeps its state in the message service.","Le message garde son état dans le service des messages."],
 "locations.use":["The room is shown as In use in this list from now on, with who did it and when. This does not create a reception counter, a ward or a bed: those are set up on their own pages.",
  "La salle est affichée En service dans cette liste dès maintenant, avec qui l’a fait et quand. Ceci ne crée pas de guichet d’accueil, de service d’hospitalisation ni de lit : ils se règlent sur leurs propres pages."],
 "locations.retire":["The room is shown as no longer used in this list, with the last day and the reason. Reception counters, wards and beds are closed on their own pages.",
  "La salle est affichée comme retirée dans cette liste, avec le dernier jour et le motif. Les guichets d’accueil, les services et les lits se ferment sur leurs propres pages."],
 "locations.back":["The room is shown as In use again in this list. Reception counters, wards and beds are reopened on their own pages.",
  "La salle est de nouveau affichée En service dans cette liste. Les guichets d’accueil, les services et les lits se rouvrent sur leurs propres pages."],
 "services.send":["The hospital director is the one who approves it. The draft waits on their side from now on.",
  "C’est le directeur de l’hôpital qui l’approuve. Le brouillon l’attend dès maintenant."],
 "publications.send":["The hospital director is the one who approves it. The draft waits on their side from now on.",
  "C’est le directeur de l’hôpital qui l’approuve. Le brouillon l’attend dès maintenant."],
 "publications.rollback":["Nothing goes back by this note. The earlier version is put in force again on the page that shows what a change touches.",
  "Cette note ne remet rien en arrière. La version précédente se remet en vigueur sur la page qui montre ce qu’un changement touche."],
 "rollout.start":["Starting a rollout needs an approved release manifest and the cell stages, which this form does not carry: start it from the hospital sites screens.",
  "Démarrer un déploiement demande un manifeste de version approuvé et les étapes des cellules, que ce formulaire ne porte pas : démarrez-le depuis les écrans des sites."],
 "conflicts.solve":["The conflict stays open until it is decided on the conflict review screen, which changes the hospital record. This records what was chosen, with the reason.",
  "Le conflit reste ouvert tant qu’il n’est pas décidé sur l’écran de revue des conflits, qui change le dossier de l’hôpital. Ceci enregistre le choix et le motif."]
};
/* The same for a drawn form that creates a record: it is a note, unless the record itself is what the form makes (a started access review). */
const START_IS_THE_RECORD=new Set(["reviews"]);
const START_WHY:Record<string,Bi>={
 messages:["The people a message reaches are proposed in the notification settings; its wording is in the message catalogue.",
  "Les destinataires d’un message se proposent dans les paramètres de notification ; son texte est dans le catalogue des messages."]
};
const RECORD_IS_THE_STEP=new Set(["reviews.keep","emergency.close","devices.fix","devices.diag","fleet.qual","fleet.move","fleet.done","incidents.log",
 /* The list of rooms is this register: the step changes the room's state in it. */"locations.use","locations.retire","locations.back","services.send","publications.send"]);
/* Decisions that no other service keeps: without them the record could not go on to its next drawn step. Any other recorded step leaves the state
   alone, or an access would read Closed while the person still holds it. */
const DECIDED_HERE=new Set(["services.send","publications.send","reviews.keep","emergency.close","fleet.move","fleet.done"]);
/* Written only after the sign-in service blocked or freed the device. The session itself has ended by then, so its own state cannot show the block. */
const DEVICE_BLOCK=new Set(["sessions.lost","sessions.free"]);

/** Was the step only a note? Then its line in the history says so, or "Refuse" would read as if something had been refused. */
const isNote=(register:string,step:string)=>{const id=register+"."+step;return step!=="start"&&!RECORD_IS_THE_STEP.has(id)&&!DECIDED_HERE.has(id)&&!DEVICE_BLOCK.has(id);};

/** The state to show for a record of another service: its true state, taken on only by decisions kept here that started from that very state. */
function shownState(register:string,trueState:string,newestFirst:StepRow[]):string{
 if(DEVICE_BLOCK.has(register+"."+newestFirst[0].step))return newestFirst[0].toState;
 return [...newestFirst].reverse().reduce((st,x)=>DECIDED_HERE.has(register+"."+x.step)&&x.fromState===st?x.toState:st,trueState);
}

export function withSteps(register:string,b:Binding,o:{steps?:Record<string,{values?:string[]}>;subject?:(raw:R)=>unknown;start?:boolean;load?:CreateWire["load"];why?:Bi}={}):Binding{
 const sc=SPEC.screens[register];
 /* Every drawn step the module service does not take is recorded here (the server holds the same catalogue, built from the drawing). */
 const auto:Record<string,{values?:string[]}>=Object.fromEntries((b.forms?[]:sc?.acts??[]).filter(a=>!b.acts?.[a.id]).map(a=>[a.id,{values:(a.fields??[]).map(f=>f.k)}]));
 const start=o.start??Boolean(sc?.create&&!b.create&&!b.makeAt);
 const latest=new Map<string,StepRow[]>();
 const subject=new Map<string,string>();
 const wire=(step:string,values:string[]=[]):Wire=>({recordOnly:!RECORD_IS_THE_STEP.has(register+"."+step),recordOnlyWhy:RECORD_ONLY_WHY[register+"."+step],
   run:async (row,v)=>{
  const ref=stepRef(row.key);if(!ref)return {ok:false,code:"not_supported"};
  const vals:Record<string,string>={};for(const k of values){const x=s(v[k]).trim();if(x)vals[k]=x;}
  return opsOnce("step|"+register+"|"+ref+"|"+step+"|"+row.st,"admin-registers/"+register+"/"+ref+"/steps",
   {step,currentState:row.st,values:vals,/* The service refuses a line break in a reason. */reason:s(v.why).replace(/\s+/g," ").trim()||null,subjectActorId:UUID.test(subject.get(row.key)??"")?subject.get(row.key):null});}});
 const acts:Record<string,Wire>={...(b.acts??{})};
 for(const [k,x] of Object.entries({...auto,...(o.steps??{})}))if(!b.acts?.[k])acts[k]=wire(k,x.values);
 // A record kept only here is unknown to the service: a step that is its record (a noted room) is recorded, any other step is not offered on it.
 const unknownThere=Object.keys(b.acts??{}).filter(k=>!RECORD_IS_THE_STEP.has(register+"."+k));
 for(const k of Object.keys(b.acts??{}))if(!unknownThere.includes(k)){
  const real=b.acts![k],noted=wire(k,(sc?.acts.find(a=>a.id===k)?.fields??[]).map(f=>f.k));
  acts[k]={...real,run:(row,v,ctx)=>(row.note?noted:real).run(row,v,ctx)};
 }
 const create:CreateWire|undefined=start&&!b.forms?{load:o.load,recordOnly:!START_IS_THE_RECORD.has(register),recordOnlyWhy:START_WHY[register],run:async(v:Values)=>{
  const vals:Record<string,string>={};for(const f of sc?.f??[]){const x=s(v[f.k]).trim();
   // A person chosen from the list is kept by name; a drawn choice keeps both languages.
   if(x)vals[f.k]=(o.load&&f.type!=="select"?optionCode(x):x).slice(0,1000);}
  const intent="start|"+register+"|"+JSON.stringify(vals);
  let ref=startRefs.get(intent);if(!ref){ref=uuidV4();startRefs.set(intent,ref);}
  const r=await opsOnce(intent,"admin-registers/"+register+"/"+ref+"/steps",{step:"start",currentState:null,values:vals,reason:null,subjectActorId:null});
  if(r.ok||!/unavailable|answer_lost|^5/.test(r.code))startRefs.delete(intent);return r;}}:b.create;
 const out:Binding={...b,why:o.why??b.why,acts,create,
  read:async()=>{
   // Recorded steps are read with m31:read; those of the access reviews also with m33:read, the right that shows who has access. Not asked without it, and never passed over in silence: the page says they are missing.
   let stepsUnread:"forbidden"|"error"|undefined=mayRead(register==="reviews"?"accessReviewSteps":"adminSteps")?undefined:"forbidden";
   const [base,st]=await Promise.all([b.read(),stepsUnread?[] as StepRow[]:operations<StepRow[]>("admin-registers/"+register+"/steps")
    .catch(e=>{stepsUnread=e instanceof OperationsError&&e.status===403?"forbidden":"error";return [] as StepRow[];})]);
   latest.clear();
   for(const x of st){const l=latest.get(x.recordRef)??[];l.push(x);latest.set(x.recordRef,l);}
   if(!base.ok)return base;
   // Records noted with an older form stay in the list, also where the form now makes a real one.
   const started=sc?.create?[...latest.values()].map(l=>l[l.length-1]).filter(x=>x.step==="start").map(x=>({_started:x})):[];
   // Noted records make the list longer than the page that was read: whether it was cut is judged before they are added.
   return {ok:true,items:[...base.items,...started],stepsUnread,missing:base.missing,cut:base.cut??[50,100,200].includes(base.items.length)};
  },
  map:(raw,ctx)=>{
   const st=raw._started as StepRow|undefined;
   const r=st?row(st.recordRef,sc?.start??"OPEN",savedWords(sc?.f??[],st.values,ctx.lang),
    {title:s(st.values[sc?.f[0]?.k??"who"])||(ctx.lang==="fr"?"Sans nom":"No name"),at:st.recordedAt,by:ctx.who(st.actorId),note:true,without:unknownThere,
     extra:START_IS_THE_RECORD.has(register)?undefined:[ctx.lang==="fr"?["Ce que c’est","Une note : aucun service de l’hôpital ne connaît cette fiche"]:["What this is","A note: no service of the hospital knows this record"]]}):b.map(raw,ctx);
   if(o.subject&&!st)subject.set(r.key,s(o.subject(raw)));
   const l=latest.get(r.key);
   if(!l)return r;
   const words=(x:StepRow)=>({at:when(x.recordedAt,ctx.lang),by:ctx.who(x.actorId),
     what:(()=>{const d=sc?.acts.find(y=>y.id===x.step);
       if(d&&isNote(register,x.step))return "Note ("+(ctx.lang==="fr"?d.fr:d.en)+")";
       return d?(ctx.lang==="fr"?d.fr:d.en):x.step==="start"&&sc?.create?(ctx.lang==="fr"?sc.create.fr:sc.create.en):x.step;})(),
     note:[x.reason,...Object.values(savedWords([...(sc?.f??[]),...(sc?.acts.find(y=>y.id===x.step)?.fields??[])],x.values??{},
        ctx.lang))].filter(Boolean).join(" · ")||undefined});
   const log=[...l.map(words),...r.log];
   // A record that exists only in this register has no other state or values than those of its steps.
   if(st)return {...r,st:l[0].toState,v:{...r.v,...Object.fromEntries(Object.entries(savedWords(sc?.f??[],l[0].values??{},ctx.lang)).filter(([k])=>k in r.v||k==="to"))},log};
   // The qualification of a site is kept nowhere else, so it fills the column its service leaves empty.
   const evidence=r.v.qual===""?l.find(x=>x.values?.ev)?.values.ev:undefined;
   return {...r,st:shownState(register,r.st,l),v:evidence?{...r.v,qual:evidence}:r.v,log};
  }};
 stepped.add(out);return out;
}
