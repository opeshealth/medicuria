/**
 * Register: sessions (Sessions and devices signed in). Ending a session, and blocking or unblocking the device it was opened on.
 */
import {stateWord as word} from "../../../../components/reliability/state-words";
import {SCREENS} from "../../client";
import {s,row,when,UUID,type Binding,type Ctx,type R} from "./shared";
import {screensList,post,wfPost,workforceList} from "./identity-calls";
import {opsOnce} from "./operations-calls";

const sessionOwner=new Map<string,string>();
/** A sign-in with a staff ID. A person has one line per kind of device, so the key names both; it never reaches the screen. */
const signInRow=(r:R,ctx:Ctx)=>{
 const key="signin."+s(r.person_id)+"."+s(r.device).replace(/[^A-Za-z0-9]+/g,"-").slice(0,24);sessionOwner.set(key,s(r.person_id));
 const name=s(r.name)||ctx.who(r.person_id),out=when(r.signed_out_at,ctx.lang);
 return row(key,r.device_blocked?"HELD":"ACTIVE",{who:name,device:s(r.device),how:ctx.lang==="fr"?"Matricule":"Staff ID",last:when(r.signed_in_at,ctx.lang)},
  {title:name,at:s(r.signed_in_at),extra:out?[[ctx.lang==="fr"?"Déconnexion":"Signed out",ctx.lang==="fr"?"Le "+out+", sur l’un de ses appareils":"At "+out+", on one of their devices"]]:undefined});
};
const isSignIn=(key:string)=>key.startsWith("signin.");

export const SESSIONS:Binding={
 /* Two sources: the sessions of the identity sign-in, and the last sign-in with a staff ID on each kind of device (staff-signin). */
 read:async()=>{const [list,signIns]=await Promise.all([screensList("sessions"),workforceList("sign-ins","sign_ins")]);
  return list.ok?{ok:true,items:[...(signIns??[]).map(x=>({...x,_signIn:true})),...list.items]}:signIns?{ok:true,items:signIns.map(x=>({...x,_signIn:true}))}:list;},
 none:["No session is recorded in this list. Sign-ins with a staff ID and password or PIN, and one-click job sign-ins, are not recorded here, so people may be signed in now.",
  "Aucune session n’est enregistrée dans cette liste. Les connexions par matricule et mot de passe ou code PIN, et les connexions en un clic par poste, n’y sont pas enregistrées : des personnes peuvent donc être connectées en ce moment."],
 map:(r,ctx)=>r._signIn?signInRow(r,ctx):(sessionOwner.set(s(r.session_ref),s(r.actor_id)),
  row(s(r.session_ref),r.revoked_at?"CLOSED":r.active?"ACTIVE":"CLOSED",
   {who:ctx.who(r.actor_id),device:"",how:word(ctx.lang,r.authenticator),last:when(r.last_activity_at,ctx.lang)},
  {title:ctx.who(r.actor_id),at:s(r.last_activity_at),
   log:r.revoked_at?[{at:when(r.revoked_at,ctx.lang),by:ctx.who(r.revoked_by),what:ctx.lang==="fr"?"Session retirée":"Session ended",
     note:s(r.revoke_reason)||undefined}]:[]})),
 why:["The service ends a session. Device lost blocks the device the person last signed in from (sign-in service) and ends their sessions; Unblock lifts it. Nobody blocks their own device.",
  "Le service met fin à une session. Appareil perdu bloque l’appareil de la dernière connexion de la personne (service de connexion) et met fin à ses sessions ; Débloquer lève le blocage. Personne ne bloque son propre appareil."],
 acts:{end:{about:["For a sign-in with a staff ID, this signs the person out on every device.","Pour une connexion par matricule, ceci déconnecte la personne sur tous ses appareils."],
  check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>isSignIn(row.key)?wfPost("signout|"+row.key,"sign-ins/"+sessionOwner.get(row.key)+"/end",{reason:s(v.why).trim().slice(0,300)}):post("sessions/"+row.key+"/revoke",{reason:s(v.why).trim()},SCREENS)},
  /* Device lost: block it (V431): the sign-in service blocks the device this person last signed in from and ends their sessions; the session
     is also ended here. The step is kept on the session's history so the row shows Held and offers Unblock. */
  lost:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{
   const owner=sessionOwner.get(row.key);if(!owner||!UUID.test(owner))return {ok:false,code:"not_found"};
   const b=await wfPost("block|"+row.key,"devices/block",{kind:"BLOCK",ownerRef:owner,reason:s(v.why).trim().slice(0,300)});if(!b.ok)return b;
   // The sign-in service itself says that the device is blocked, so nothing is noted beside it.
   if(isSignIn(row.key))return b;
   await post("sessions/"+row.key+"/revoke",{reason:s(v.why).trim()},SCREENS);
   const ref=/^[A-Za-z0-9._:-]{1,80}$/.test(row.key)?row.key:"";
   return ref?opsOnce("step|sessions|"+ref+"|lost","admin-registers/sessions/"+ref+"/steps",
    {step:"lost",currentState:"ACTIVE",values:{},reason:s(v.why).trim(),subjectActorId:null}):b;}},
  /* Unblock (V431): the sign-in service lifts the block, by someone other than the device's owner. */
  free:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{
   const owner=sessionOwner.get(row.key);if(!owner||!UUID.test(owner))return {ok:false,code:"not_found"};
   const b=await wfPost("unblock|"+row.key,"devices/block",{kind:"UNBLOCK",ownerRef:owner,reason:s(v.why).trim().slice(0,300)});if(!b.ok||isSignIn(row.key))return b;
   const ref=/^[A-Za-z0-9._:-]{1,80}$/.test(row.key)?row.key:"";
   return ref?opsOnce("step|sessions|"+ref+"|free","admin-registers/sessions/"+ref+"/steps",
    {step:"free",currentState:"HELD",values:{},reason:s(v.why).trim(),subjectActorId:null}):b;}}}
};
