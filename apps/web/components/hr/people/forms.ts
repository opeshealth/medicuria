// The drawn forms of the HR workspace, built from each list's own fields. A form is always drawn in full; its Save is live only
// where the HR service takes the command, and says why it is not where it does not.
import {call,type Failure,type Result} from "../../../lib/hr/client";
import type {Action,Collection,Field,Role} from "../../../lib/hr/people/catalogue";
import {pick,type Lang} from "../../../lib/hr/people/model";
import {RECORD_KINDS,type Row} from "../../../lib/hr/people/source";
import {localiseCurrency} from "../../../lib/facility-currency";
import {facilityCurrencyCode} from "../../../lib/facility-profile";
import type {FormField,FormSpec} from "./Frame";
/** Drops empty values: the service keeps only what was filled in. */
const clean=(v:Record<string,string|undefined>)=>Object.fromEntries(Object.entries(v).filter(([,x])=>typeof x==="string"&&x.trim()!=="").map(([k,x])=>[k,(x as string).trim()]));

export type Env={lang:Lang;t:(en:string,fr:string)=>string;role:Role;openForm:(f:FormSpec)=>void;say:(m:string)=>void};
const local=(message:string):Failure=>({ok:false,kind:"invalid",status:0,code:"local",details:[message]});

export function fieldOf(f:Field,lang:Lang,req?:boolean):FormField{
 const base={k:f.k,label:pick(f.l,lang),req:req??!!f.req};
 if(f.type==="select")return {...base,type:"select",opts:(f.opts??[]).map(o=>[o[0],localiseCurrency(o[lang==="fr"?2:1],facilityCurrencyCode())] as [string,string])};
 if(f.type==="money"||f.type==="number")return {...base,type:"number"};
 if(f.type==="area"||f.type==="date"||f.type==="staff"||f.type==="dept")return {...base,type:f.type};
 return {...base,type:"text"};
}
/** The fields of a list's form: the drawing leaves out what is only known later, and the employee when it is the person themselves or the file is open. */
export function formFields(c:Collection,env:Env,o:{noStaff?:boolean;only?:string[]}={}):FormField[]{
 const own=env.role==="self"||env.role==="health"||o.noStaff;
 return c.fields.filter(f=>(o.only?o.only.includes(f.k):!f.late)&&!(f.k==="staff"&&own)).map(f=>fieldOf(f,env.lang));
}
const sendWord=(c:Collection,env:Env)=>c.statuses[0]?.tone==="w"?env.t("Save and send","Enregistrer et envoyer"):env.t("Save","Enregistrer");
export const notConnectedText=(c:Collection|undefined,env:Env)=>env.t("Not connected: ","Non connecté : ")+(c?.gap?pick(c.gap,env.lang):c?.api??env.t("the HR service does not take this yet.","le service RH ne prend pas encore cela en charge."));

type Policy={leaveTypes?:{id:string;code:string}[]};
let policy:Promise<Result<Policy>>|null=null;
const leavePolicy=()=>policy??(policy=call<Policy>("GET","leave-policy").then(r=>{if(!r.ok)policy=null;return r;}));
/** The drawn leave type to the hospital's own leave type: by its code or its English name. Never guessed. */
async function leaveTypeId(c:Collection,code:string):Promise<string|Failure>{
 const r=await leavePolicy();
 if(!r.ok)return r;
 const drawn=c.fields.find(f=>f.k==="type")?.opts?.find(o=>o[0]===code);
 const hit=r.data.leaveTypes?.find(x=>x.code.toLowerCase()===code.toLowerCase()||x.code.toLowerCase()===drawn?.[1].toLowerCase());
 return hit?.id??local("This leave type is not set up at this hospital: ask HR to add it.");
}

/** Kinds a member of staff raises for themselves (V535). */
export const SELF_RECORD_KINDS=["letters","data-requests"] as const;

export function createSpec(c:Collection,env:Env,o:{staffId?:string;onDone?:()=>void}={}):FormSpec{
 const {t,lang,role}=env;
 const self=role==="self"||role==="health";
 const fields=formFields(c,env,{noStaff:!!o.staffId});
 let run:FormSpec["run"];let note:string|undefined;
 if(c.key==="leave"){
  fields.push({k:"proof",label:t("Certificate or proof","Certificat ou justificatif"),type:"file"});
  note=t("Covered by, reason and proof are shown on the form but the HR service does not store them yet: only the type and the two dates are sent.","Remplaçant, motif et justificatif figurent sur le formulaire mais le service RH ne les enregistre pas encore : seuls le type et les deux dates sont envoyés.");
  run=async(v,key)=>{
   const id=await leaveTypeId(c,v.type);
   if(typeof id!=="string")return id;
   if((c.needsProof??[]).includes(v.type)&&!v.proof)return local(t("Attach the certificate or proof for this type of leave.","Joignez le certificat ou le justificatif pour ce type de congé."));
   if(v.to<v.from)return local(t("The last day is before the first day.","Le dernier jour précède le premier jour."));
   return self||(!o.staffId&&!v.staff)?call("POST","me/leave-requests",{key,body:{leaveTypeId:id,fromDate:v.from,toDate:v.to}})
    :call("POST","leave-requests",{key,body:{staffId:o.staffId??v.staff,leaveTypeId:id,fromDate:v.from,toDate:v.to}});
  };
 }
 if((RECORD_KINDS as readonly string[]).includes(c.key)){
  run=(v,key)=>{const {staff,...rest}=v;return call("POST","staff-records",{key,body:{kind:c.key,staffId:o.staffId??(staff||undefined),fields:clean(rest)}});};
  // a person's own letter or data request: the service takes the staff member from the signed-in account (POST /me/staff-records)
  if(self&&(SELF_RECORD_KINDS as readonly string[]).includes(c.key))
   run=(v,key)=>{const {staff:_s,...rest}=v;return call("POST","me/staff-records",{key,body:{kind:c.key,fields:clean(rest)}});};
 }
 return {title:pick(c.createLabel??["New","Nouveau"],lang),fields,ok:sendWord(c,env),run,note,notConnected:notConnectedText(c,env),onDone:o.onDone};
}

/** Edit of a record that is still open: the drawn "Edit". */
export function editSpec(c:Collection,r:Row,env:Env):FormSpec{
 const initial=Object.fromEntries(Object.entries(r.f));
 return {title:env.t("Edit","Modifier")+" "+r.ref,fields:formFields(c,env,{noStaff:true}),initial,ok:env.t("Save","Enregistrer"),notConnected:notConnectedText(c,env)};
}

/** A decision or a step on a record: its own inputs, then a note (required when the drawing asks for it). */
export function actionSpec(c:Collection,a:Action,r:Row,env:Env,done:()=>void):FormSpec{
 const {t,lang}=env;
 const inputs=(a.inputs??[]).map(k=>c.fields.find(f=>f.k===k)).filter((f):f is Field=>!!f).map(f=>fieldOf(f,lang,true));
 const extra=(STEP_INPUTS[c.key+"|"+a.k]??[]).map(x=>({k:x.k,label:t(x.en,x.fr),type:x.type,req:true} as FormField));
 const fields:FormField[]=[...inputs,...extra,{k:"note",label:t("Note","Note"),type:"area",req:!!a.note}];
 let run:FormSpec["run"];
 if(c.key==="leave"&&["head","hr","reject"].includes(a.k)&&r.version!==undefined){
  run=(v,key)=>call("POST",`leave-requests/${r.id}/decision`,{key,body:{expectedVersion:r.version,approve:a.k!=="reject",note:(v.note??"").trim()||undefined}});
 }
 if((RECORD_KINDS as readonly string[]).includes(c.key)&&r.version!==undefined){
  run=(v,key)=>{const {note,...rest}=v;return call("POST",`staff-records/${r.id}/steps`,{key,body:{expectedVersion:r.version,action:a.k,note:(note??"").trim()||undefined,fields:clean(rest)}});};
 }
 // The drawn approve / refuse steps of the lists the service already decides (all take {expectedVersion, approve, note});
 // the person who raised the record never decides it (checked by the service and PostgreSQL).
 const dec=DECISIONS[c.key];
 if(!run&&dec&&r.version!==undefined){
  const yes=dec.yes.includes(a.k),no=dec.no.includes(a.k);
  const path=typeof dec.path==="function"?dec.path(r):dec.path;
  if(yes||no)run=(v,key)=>call("POST",path.replace("{id}",encodeURIComponent(r.id)),{key,body:{expectedVersion:r.version,approve:yes,note:(v.note??"").trim()||undefined}});
 }
 const other=STEP_CALLS[c.key+"|"+a.k];
 if(!run&&((c.key==="contracts"&&a.k==="end")||(c.key==="units"&&a.k==="close"))){
  // From the row: when a second person has already proposed this step, the row decides it (approve); otherwise it proposes it.
  const kind=c.key==="contracts"?"CONTRACT_END":"UNIT_CLOSE";
  run=async(v,key)=>{const note=(v.note??"").trim();
   const open=await call<{items?:{id:string;kind:string;targetId:string;version:number}[]}>("GET","domain-steps",{query:{status:"PROPOSED"}});if(!open.ok)return open;
   const step=(open.data.items??[]).find(x=>x.kind===kind&&x.targetId===r.id);
   if(step)return call("POST",`domain-steps/${step.id}/decision`,{key,body:{expectedVersion:step.version,approve:true,note:note||undefined}});
   if(!note)return local(env.t("Give the reason.","Indiquez le motif."));
   return call("POST",c.key==="contracts"?`contracts/${r.id}/end`:`departments/${r.id}/close`,{key,body:{reason:note}});};
 }
 if(!run&&c.key==="onboarding"&&["ready","back","activate"].includes(a.k)&&r.staffId){
  // the checklist is its own record (V801): read its version, then take the drawn step on it
  run=async(_v,key)=>{const cl=await call<{version?:number}>("GET",`staff/${r.staffId}/onboarding`);if(!cl.ok)return cl;
   if(typeof cl.data.version!=="number")return local(env.t("Fill in the onboarding checklist first.","Remplissez d’abord la liste d’accueil."));
   return call("POST",`staff/${r.staffId}/onboarding/steps`,{key,body:{expectedVersion:cl.data.version,action:a.k}});};
 }
 if(!run&&other){
  run=(v,key)=>{const x=other(r,(v.note??"").trim(),v);return x?call("POST",x[0],{key,body:x[1]}):Promise.resolve(local(env.t("This record cannot take this step.","Cette fiche ne peut pas prendre cette étape.")));};
 }
 return {title:pick(a.l,lang),fields,ok:pick(a.l,lang),run,notConnected:notConnectedText(c,env),onDone:done};
}
/** Other drawn steps the service already serves, each with its own endpoint and body. null = this row cannot take it. */
/** Inputs a drawn step needs that the list has no field for (the service needs them). */
const STEP_INPUTS:Record<string,{k:string;en:string;fr:string;type:FormField["type"]}[]>={
 "contracts|renew":[{k:"until",en:"New end date",fr:"Nouvelle date de fin",type:"date"}],
 "licences|renew":[{k:"expires",en:"New expiry date",fr:"Nouvelle date d’expiration",type:"date"}],
 "suspensions|reinstate":[{k:"from",en:"From",fr:"À compter du",type:"date"}],
 "suspensions|terminate":[{k:"from",en:"From",fr:"À compter du",type:"date"}],
 "advances|pay":[{k:"ref",en:"Payment reference",fr:"Référence du paiement",type:"text"}],
};
const STEP_CALLS:Record<string,(r:Row,note:string,v:Record<string,string>)=>[string,unknown]|null>={
 "attendance|dispute":(r,note)=>r.version!==undefined?[`attendance/${r.id}/dispute`,{expectedVersion:r.version,note:note||"Disputed"}]:null,
 "advances|writeoff":(r,note)=>r.version!==undefined&&note?[`advances/${r.id}/stop`,{expectedVersion:r.version,reason:note}]:null,
 "shifts|accept":r=>r.version!==undefined?[`roster-swaps/${r.id}/accept`,{expectedVersion:r.version}]:null,
 "overtime|worked":r=>[`shifts/${r.id}/overtime-worked`,{}],
 "overtime|pay":r=>[`shifts/${r.id}/overtime-paid`,{}],
 // Reinstate or end after a suspension: a new staff change on the person (it needs the staff record version the row carries),
 // decided by a second person like every staff change.
 "suspensions|reinstate":(r,note,v)=>r.staffId&&r.f.sv&&note&&v.from?[`staff/${r.staffId}/changes`,{expectedVersion:Number(r.f.sv),kind:"REINSTATE",effectiveDate:v.from,reason:note}]:null,
 "suspensions|terminate":(r,note,v)=>r.staffId&&r.f.sv&&note&&v.from?[`staff/${r.staffId}/changes`,{expectedVersion:Number(r.f.sv),kind:"TERMINATE",effectiveDate:v.from,reason:note}]:null,
 "payment-issues|send":r=>r.f.payment&&r.version!==undefined?[`payments/${r.id}/resend`,{expectedVersion:r.version}]:null,
 "transfers|apply":r=>[`changes/${r.id}/apply`,{}],
 "advances|pay":(r,_n,v)=>r.version!==undefined&&v.ref?[`advances/${r.id}/pay-out`,{expectedVersion:r.version,reference:v.ref.trim()}]:null,
 "contracts|renew":(r,_n,v)=>v.until?[`contracts/${r.id}/renew`,{effectiveTo:v.until}]:null,
 "licences|renew":(r,_n,v)=>v.expires?[`credentials/${r.id}/renew`,{expiresOn:v.expires}]:null,
 "visitors|in":r=>r.f.code?[`visitors/passes/${encodeURIComponent(r.f.code)}/check-in`,{}]:null,
 "visitors|out":r=>r.f.code?[`visitors/passes/${encodeURIComponent(r.f.code)}/check-out`,{}]:null,
 "positions|freeze":(r,note)=>[`positions/${r.id}/freeze`,{reason:note||undefined}],
 "positions|unfreeze":(r,note)=>[`positions/${r.id}/unfreeze`,{reason:note||undefined}],
 "contracts|end":(r,note)=>note?[`contracts/${r.id}/end`,{reason:note}]:null,
 "units|close":(r,note)=>note?[`departments/${r.id}/close`,{reason:note}]:null,
 "shift-templates|retire":(r,note)=>[`shift-templates/${r.id}/retire`,{reason:note||undefined}],
 "shift-templates|activate":(r,note)=>[`shift-templates/${r.id}/activate`,{reason:note||undefined}],
 "pay-periods|lock":r=>r.version!==undefined?[`periods/${r.id}/lock`,{expectedVersion:r.version}]:null,
 "visitors|revoke":(r,note)=>note?[`visitors/passes/${r.id}/revoke`,{reason:note}]:null,
 "id-cards|issue":r=>r.staffId?[`staff/${r.staffId}/badge`,{}]:null,
 "id-cards|revoke":r=>r.staffId?[`staff/${r.staffId}/badge/revoke`,{}]:null,
};
/** List key -> decision endpoint and which drawn actions approve or refuse. */
const DECISIONS:Record<string,{path:string|((r:Row)=>string);yes:string[];no:string[]}>={
 contracts:{path:"contracts/{id}/decision",yes:["approve"],no:["reject"]},
 licences:{path:"credentials/{id}/decision",yes:["verify"],no:["reject"]},
 qualifications:{path:"credentials/{id}/decision",yes:["approve"],no:["reject"]},
 "account-links":{path:"account-links/{id}/decision",yes:["approve"],no:["reject"]},
 profile:{path:r=>r.f.field==="Sign-in link"?"account-links/{id}/decision":"credentials/{id}/decision",yes:["approve"],no:["reject"]},
 transfers:{path:"changes/{id}/decision",yes:["approve"],no:["reject"]},
 suspensions:{path:"changes/{id}/decision",yes:["suspend"],no:[]},
 assignments:{path:"changes/{id}/decision",yes:["approve"],no:["reject"]},
 rehires:{path:"changes/{id}/decision",yes:["approve"],no:["reject"]},
 exits:{path:"changes/{id}/decision",yes:["accept"],no:["reject"]},
 accounts:{path:"payment-account-changes/{id}/decision",yes:["approve"],no:["reject"]},
 adjustments:{path:"adjustments/{id}/decision",yes:["approve"],no:["reject"]},
 shifts:{path:"roster-swaps/{id}/decision",yes:["approve"],no:["reject"]},
 attendance:{path:"attendance/{id}/decision",yes:["approve"],no:["reject"]},
 advances:{path:"advances/{id}/decision",yes:["approve"],no:["reject"]},
 "salary-scales":{path:"pay-grades/{id}/decision",yes:["approve"],no:[]},
};

export function noteSpec(env:Env,ref:string,staffId?:string,onDone?:()=>void):FormSpec{
 return {title:env.t("Add note","Ajouter une note")+" · "+ref,fields:[{k:"note",label:env.t("Note","Note"),type:"area",req:true}],ok:env.t("Save","Enregistrer"),onDone,
  run:(v,key)=>call("POST","staff-records",{key,body:{kind:"note",staffId,fields:clean({note:v.note,on:ref})}}),
  notConnected:env.t("Not connected: the HR service does not keep notes on records yet.","Non connecté : le service RH ne conserve pas encore de notes sur les fiches.")};
}
export function attachSpec(env:Env,ref:string,staffId?:string,onDone?:()=>void):FormSpec{
 return {title:env.t("Attach file","Joindre un fichier")+" · "+ref,fields:[{k:"file",label:env.t("File","Fichier"),type:"file",req:true}],ok:env.t("Attach","Joindre"),onDone,
  note:env.t("The file’s name is recorded on the record; the file itself is kept in the hospital’s paper or document store.","Le nom du fichier est noté sur la fiche ; le fichier lui-même est conservé dans le dossier papier ou la GED de l’hôpital."),
  run:(v,key)=>call("POST","staff-records",{key,body:{kind:"attachment",staffId,fields:clean({file:v.file,on:ref})}}),
  notConnected:env.t("Not connected: the HR service does not store attached files yet.","Non connecté : le service RH ne stocke pas encore les fichiers joints.")};
}

/** The few forms of a staff file that are not a list: edit details and the added education, skill, job and family records. */
export type DetailsCtx={staffId:string;staffVersion?:number;identity?:Record<string,any>|null;names?:{given:string;family:string};
 /** the signed-in person's own profile (GET /me/profile "profile"), when they edit their own file */
 profile?:Record<string,any>|null;onDone?:()=>void;
 /** the grade of the latest approved promotion (GET /staff/{id} "grade"), shown read-only */
 grade?:string|null};
/** "Edit details". Your own file: contacts go to POST /me/profile (versioned, reviewed as before).
 *  Someone else's file (HR): names and the identity card go to POST /staff/{id}/details (staff_manage; never your own record). */
export function editDetailsSpec(env:Env,own:boolean,ctx?:DetailsCtx):FormSpec{
 const {t}=env;
 const f=(k:string,label:string,type:FormField["type"]="text",req=false,opts?:[string,string][]):FormField=>({k,label,type,req,...(opts?{opts}:{})});
 const pr=ctx?.profile??null,idn=ctx?.identity??null;
 const str=(v:unknown)=>v===null||v===undefined?"":String(v);
 const contactFields=[f("phone",t("Telephone","Téléphone"),"text",true),f("email","Email"),f("address",t("Address","Adresse")),f("emergency",t("Emergency contact","Personne à prévenir"))];
 if(own)return {title:t("Edit details","Modifier"),ok:t("Save","Enregistrer"),fields:contactFields,onDone:ctx?.onDone,
  initial:{phone:str(pr?.personalPhone??pr?.workPhone),email:str(pr?.personalEmail??pr?.workEmail),address:str(pr?.addressLine),emergency:str(pr?.emergencyName)},
  run:ctx?(v,key)=>call("POST","me/profile",{key,body:{expectedVersion:typeof pr?.version==="number"?pr.version:0,
   preferredName:pr?.preferredName??null,workPhone:pr?.workPhone??null,personalPhone:(v.phone??"").trim()||null,workEmail:pr?.workEmail??null,personalEmail:(v.email??"").trim()||null,
   addressLine:(v.address??"").trim()||null,city:pr?.city??null,region:pr?.region??null,country:pr?.country??null,
   emergencyName:(v.emergency??"").trim()||null,emergencyRelationship:pr?.emergencyRelationship??null,emergencyPhone:pr?.emergencyPhone??null,
   languages:pr?.languages??[],consultationPoints:pr?.consultationPoints??[]}}):undefined,
  notConnected:t("Not connected: your profile could not be read.","Non connecté : votre profil n’a pas pu être lu.")};
 const idInit={given:ctx?.names?.given??"",family:ctx?.names?.family??"",sex:str(idn?.sex),born:str(idn?.birthDate).slice(0,10),nationality:str(idn?.nationality),idcard:str(idn?.idCard),marital:str(idn?.maritalStatus)};
 const ctInit={phone:str(pr?.personalPhone??pr?.workPhone),email:str(pr?.personalEmail??pr?.workEmail),address:str(pr?.addressLine),emergency:str(pr?.emergencyName)};
 /** A second, fixed idempotency key derived from the form's key, so a retry replays both writes and makes no duplicate. */
 const second=(key:string)=>key.slice(0,-1)+((parseInt(key.slice(-1),16)^1).toString(16));
 return {title:t("Edit details","Modifier"),ok:t("Save","Enregistrer"),onDone:ctx?.onDone,
  fields:[...contactFields,f("given",t("Given name","Prénom"),"text",true),f("family",t("Family name","Nom"),"text",true),
   f("sex",t("Sex","Sexe"),"select",false,[["MALE",t("Male","Masculin")],["FEMALE",t("Female","Féminin")]]),f("born",t("Born","Né(e) le"),"date"),
   f("nationality",t("Nationality","Nationalité")),f("idcard",t("Identity card","Carte d’identité")),
   f("marital",t("Marital status","Situation familiale"),"select",false,[["SINGLE",t("Single","Célibataire")],["MARRIED",t("Married","Marié(e)")],["DIVORCED",t("Divorced","Divorcé(e)")],["WIDOWED",t("Widowed","Veuf, veuve")],["SEPARATED",t("Separated","Séparé(e)")]]),{...f("grade",t("Category","Catégorie")),readOnly:true}],
  note:t("Category is shown but not changed here: a grade and step change is proposed in Pay (grade assignment) and approved by another person.","La catégorie est affichée mais pas modifiée ici : un changement de grade et d’échelon est proposé dans la Paie (affectation de grade) et approuvé par une autre personne."),
  initial:{...ctInit,...idInit,grade:str(ctx?.grade)},
  run:ctx&&ctx.staffVersion!==undefined?async(v,key)=>{
   const contactsChanged=(Object.keys(ctInit) as (keyof typeof ctInit)[]).some(k=>(v[k]??"").trim()!==ctInit[k]);
   const identityChanged=(Object.keys(idInit) as (keyof typeof idInit)[]).some(k=>(v[k]??"").trim()!==idInit[k]);
   if(contactsChanged){
    const r=await call("POST",`staff/${ctx.staffId}/profile`,{key:identityChanged?second(key):key,body:{expectedVersion:typeof pr?.version==="number"?pr.version:0,
     preferredName:pr?.preferredName??null,workPhone:pr?.workPhone??null,personalPhone:(v.phone??"").trim()||null,workEmail:pr?.workEmail??null,personalEmail:(v.email??"").trim()||null,
     addressLine:(v.address??"").trim()||null,city:pr?.city??null,region:pr?.region??null,country:pr?.country??null,
     emergencyName:(v.emergency??"").trim()||null,emergencyRelationship:pr?.emergencyRelationship??null,emergencyPhone:pr?.emergencyPhone??null,
     languages:pr?.languages??[],consultationPoints:pr?.consultationPoints??[]}});
    if(!r.ok||!identityChanged)return r;
   }
   return call("POST",`staff/${ctx.staffId}/details`,{key,body:{expectedVersion:ctx.staffVersion,givenName:v.given||null,familyName:v.family||null,
    sex:v.sex||null,birthDate:v.born||null,nationality:v.nationality||null,idCard:v.idcard||null,maritalStatus:v.marital||null}});
  }:undefined,
  notConnected:t("Not connected: the staff record could not be read.","Non connecté : la fiche n’a pas pu être lue.")};
}
export type ExtraKind={k:string;title:[string,string];fields:{k:string;en:string;fr:string;type:FormField["type"];req?:boolean}[]};
export const EXTRA_KINDS:Record<string,ExtraKind[]>={
 personal:[{k:"fam",title:["Family member","Membre de la famille"],fields:[{k:"a",en:"Name",fr:"Nom",type:"text",req:true},{k:"b",en:"Relation",fr:"Lien",type:"text",req:true},{k:"c",en:"Born",fr:"Né(e) le",type:"date"}]}],
 education:[
  {k:"edu",title:["Qualification","Diplôme"],fields:[{k:"a",en:"Qualification",fr:"Diplôme",type:"text",req:true},{k:"b",en:"School",fr:"Établissement",type:"text",req:true},{k:"c",en:"Year",fr:"Année",type:"number",req:true}]},
  {k:"skill",title:["Skill","Compétence"],fields:[{k:"a",en:"Skill",fr:"Compétence",type:"text",req:true},{k:"b",en:"Level",fr:"Niveau",type:"text"}]},
  {k:"past",title:["Previous job","Emploi précédent"],fields:[{k:"a",en:"Job",fr:"Poste",type:"text",req:true},{k:"b",en:"Employer",fr:"Employeur",type:"text",req:true},{k:"c",en:"Years",fr:"Années",type:"text"}]}],
 training:[{k:"course",title:["Completed course","Formation suivie"],fields:[{k:"a",en:"Course",fr:"Formation",type:"text",req:true},{k:"b",en:"Result",fr:"Résultat",type:"text"},{k:"c",en:"Date",fr:"Date",type:"date",req:true}]}]
};
export function extraSpec(x:ExtraKind,env:Env,staffId?:string,onDone?:()=>void):FormSpec{
 return {title:pick(x.title,env.lang),ok:env.t("Save","Enregistrer"),fields:x.fields.map(f=>({k:f.k,label:env.lang==="fr"?f.fr:f.en,type:f.type,req:f.req})),onDone,
  run:staffId?(v,key)=>call("POST","staff-records",{key,body:{kind:x.k,staffId,fields:clean(v)}}):undefined,
  notConnected:env.t("Not connected: the HR service has no record for this yet (see contracts-needed/9-hr.yaml).","Non connecté : le service RH n’a pas encore de fiche pour cela (voir contracts-needed/9-hr.yaml).")};
}

