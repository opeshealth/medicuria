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
 const fields:FormField[]=[...inputs,{k:"note",label:t("Note","Note"),type:"area",req:!!a.note}];
 let run:FormSpec["run"];
 if(c.key==="leave"&&["head","hr","reject"].includes(a.k)&&r.version!==undefined){
  run=(v,key)=>call("POST",`leave-requests/${r.id}/decision`,{key,body:{expectedVersion:r.version,approve:a.k!=="reject",note:(v.note??"").trim()||undefined}});
 }
 if((RECORD_KINDS as readonly string[]).includes(c.key)&&r.version!==undefined){
  run=(v,key)=>{const {note,...rest}=v;return call("POST",`staff-records/${r.id}/steps`,{key,body:{expectedVersion:r.version,action:a.k,note:(note??"").trim()||undefined,fields:clean(rest)}});};
 }
 return {title:pick(a.l,lang),fields,ok:pick(a.l,lang),run,notConnected:notConnectedText(c,env),onDone:done};
}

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
export function editDetailsSpec(env:Env,own:boolean):FormSpec{
 const {t}=env;
 const f=(k:string,label:string,type:FormField["type"]="text",req=false):FormField=>({k,label,type,req});
 return {title:t("Edit details","Modifier"),ok:t("Save","Enregistrer"),
  fields:[f("phone",t("Telephone","Téléphone"),"text",true),f("email","Email"),f("address",t("Address","Adresse")),f("emergency",t("Emergency contact","Personne à prévenir")),
   ...(own?[]:[f("given",t("Given name","Prénom"),"text",true),f("family",t("Family name","Nom"),"text",true),f("born",t("Born","Né(e) le"),"date"),f("grade",t("Category","Catégorie"))])],
  notConnected:t("Not connected: the HR service takes contact changes only as a reviewed profile change; the form is drawn but cannot be saved from here yet.","Non connecté : le service RH ne prend les changements de contact que comme changement de profil à valider ; le formulaire est dessiné mais ne peut pas encore être enregistré d’ici.")};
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

