// SYNTHETIC test stack only (compose.e2e.yaml service m37-seed). Seeds M37 role routing through the real APIs, never with SQL:
//  1. M02 (scheduling-core): one SYNTHETIC provider resource, the staff-resource map of the on-duty demo staff, and roster shifts that cover now
//     (consecutive shifts of at most 24 hours from one hour ago, for the life of the throw-away stack);
//  2. M37 (operations-core): template M06_CRITICAL_OBSERVATION (en, fr) and route role:M06_ON_DUTY_TEAM, each registered by the routeproposer persona
//     and activated by the routeactivator persona, so the server's two-person rule is met by two different people.
// Every identifier comes from /run/medicuria/seed.json, written by init/secrets.sh. No real person, patient or clinical value appears here.
import {existsSync,readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";

export const ROLE="M06_ON_DUTY_TEAM";
export const TEMPLATE="M06_CRITICAL_OBSERVATION";
export const RESOURCE_CODE="SYN_M06_ON_DUTY_TEAM";
export const TEMPLATES={
 en:"Critical observation alert {{reference}} awaits acknowledgement. Open the M06 alert worklist.",
 fr:"Alerte d observation critique {{reference}} en attente d accuse de reception. Ouvrez la liste des alertes M06."
};
const HOUR=3600_000;

/** Shifts of at most 24 hours (the M02 limit) from one hour before now, covering `days` days. */
export function shiftWindows(now,days){
 const out=[];let start=now-HOUR;
 for(let i=0;i<days;i++){const end=start+24*HOUR-60_000;out.push({startsAt:new Date(start).toISOString(),endsAt:new Date(end).toISOString()});start=end;}
 return out;
}

async function token(cfg,who,audience){
 const body=new URLSearchParams({grant_type:"client_credentials",client_id:who.client,client_secret:who.secret,audience,medicuria_facility:cfg.facility});
 const r=await fetch(cfg.issuer+"/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body});
 if(!r.ok)throw new Error("token refused for "+who.client+": "+r.status);
 return (await r.json()).access_token;
}

function client(base,bearer){
 return async(method,path,body)=>{
  const headers={Authorization:"Bearer "+bearer,Accept:"application/json"};
  if(body!==undefined){headers["Content-Type"]="application/json";headers["Idempotency-Key"]=randomUUID();}
  const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const text=await r.text();let data=null;try{data=text?JSON.parse(text):null;}catch{data=text;}
  return {status:r.status,data};
 };
}
function expect(res,ok,what){if(!ok.includes(res.status))throw new Error(what+" answered "+res.status+" "+JSON.stringify(res.data));return res.data;}

export async function seed(cfg,{schedulingBase,operationsBase,now=Date.now(),days=45,log=console.log}){
 const m02=client(schedulingBase+"/api/v1/scheduling",await token(cfg,cfg.scheduler,"medicuria-synthetic-scheduling"));
 const proposer=client(operationsBase,await token(cfg,cfg.proposer,"medicuria-synthetic-operations"));
 const activator=client(operationsBase,await token(cfg,cfg.activator,"medicuria-synthetic-operations"));

 // M02 resource and staff map: reuse the mapping of a previous run.
 const mapped=expect(await m02("GET","/staff-resources"),[200],"staff map read").items??[];
 let resourceId=mapped.find(m=>cfg.onDuty.includes(m.staffRef)&&m.active)?.resourceId;
 if(!resourceId){
  resourceId=expect(await m02("POST","/resources",{resourceCode:RESOURCE_CODE,resourceType:"PROVIDER",rosterRequired:true,requiredQualification:null}),[201],"resource").id;
  log("M02 SYNTHETIC resource "+RESOURCE_CODE+" "+resourceId);
 }
 for(const staffRef of cfg.onDuty){
  const known=mapped.find(m=>m.staffRef===staffRef);
  if(known&&known.active&&known.resourceId===resourceId)continue;
  expect(await m02("POST","/staff-resources",{staffRef,resourceId,active:true,expectedVersion:known?known.version:0}),[200,201],"staff map");
 }
 // Roster shifts that cover now, unless a previous run's still do.
 const at=new Date(now).toISOString(),soon=new Date(now+1000).toISOString();
 const current=expect(await m02("GET","/roster/shifts?resourceId="+resourceId+"&from="+encodeURIComponent(at)+"&to="+encodeURIComponent(soon)+"&limit=100"),[200],"roster read").shifts??[];
 let shifts=0;
 for(const staffRef of cfg.onDuty){
  if(current.some(s=>s.staffRef===staffRef))continue;
  for(const w of shiftWindows(now,days)){
   expect(await m02("POST","/roster/shifts",{resourceId,staffRef,...w,qualifications:[],source:"synthetic-seed",sourceEventId:randomUUID()}),[200,201],"roster shift");shifts++;
  }
 }
 log("M02 SYNTHETIC roster shifts ingested: "+shifts);

 // M37 template, both languages: one person registers, another activates.
 for(const [locale,body] of Object.entries(TEMPLATES)){
  const {version}=expect(await proposer("POST","/api/v1/operations/connectors/M37/templates",{templateRef:TEMPLATE,locale,body}),[200],"template "+locale);
  expect(await activator("POST","/api/v1/operations/connectors/M37/templates/activate",{templateRef:TEMPLATE,locale,version}),[204],"template activation "+locale);
 }
 log("M37 SYNTHETIC template "+TEMPLATE+" active (en, fr)");

 // M37 role route: propose, then activate by the other person. A route already active is left alone.
 const routes=expect(await proposer("GET","/api/v1/operations/connectors/M37/role-routes"),[200],"role routes read");
 if(routes.some(r=>r.roleKey===ROLE&&r.status==="ACTIVE"&&r.resourceIds.includes(resourceId))){log("M37 role:"+ROLE+" already active");return {resourceId,shifts};}
 const {version}=expect(await proposer("POST","/api/v1/operations/connectors/M37/role-routes",
  {roleKey:ROLE,resourceIds:[resourceId],escalationRef:"staff:"+cfg.escalation,reason:"SYNTHETIC demo on-duty team for M06 critical alerts"}),[200],"role route proposal");
 // The proposer cannot activate its own proposal: prove the server refuses, then let the second person activate.
 const self=await proposer("POST","/api/v1/operations/connectors/M37/role-routes/activate",{roleKey:ROLE,version});
 if(self.status<400)throw new Error("the proposer activated its own role route");
 expect(await activator("POST","/api/v1/operations/connectors/M37/role-routes/activate",{roleKey:ROLE,version}),[204],"role route activation");
 log("M37 SYNTHETIC role:"+ROLE+" version "+version+" active: proposed by "+cfg.proposer.actor+", activated by "+cfg.activator.actor);
 return {resourceId,shifts,version};
}

// OHN client certificate notices (programmes-core CertificateAlerts): the role they are addressed to, routed to the demo administrator, and their template.
export const ADMIN_ROLE="OHN_CONNECTION_ADMIN";
export const ADMIN_TEMPLATE="OHN_CERTIFICATE_EXPIRY";
export const ADMIN_RESOURCE_CODE="SYN_OHN_CONNECTION_ADMIN";
export const ADMIN_TEMPLATES={
 en:"The OHN connection certificate needs attention ({{reference}}). Open the OHN connection screen.",
 fr:"Le certificat de la connexion OHN demande votre attention ({{reference}}). Ouvrez l ecran de la connexion OHN."
};
/** Every message template the administrator role receives: OHN certificate notices and M40 backup failures. */
export const ADMIN_TEMPLATE_SETS={
 [ADMIN_TEMPLATE]:ADMIN_TEMPLATES,
 // Laboratory messages to the ordering doctor. M37 refuses a message whose template is not active, so each needs one.
 M11_ORDER_RETURNED:{en:"The laboratory returned a request to you ({{reference}}). Open Orders.",fr:"Le laboratoire vous a renvoyé une demande ({{reference}}). Ouvrez les demandes."},
 M11_SPECIMEN_REJECTED:{en:"The laboratory rejected a sample; a new one is needed ({{reference}}). Open Orders.",fr:"Le laboratoire a rejeté un échantillon ; il en faut un nouveau ({{reference}}). Ouvrez les demandes."},
 M11_OUTSIDE_RESULT:{en:"An outside laboratory result is attached to an order ({{reference}}). Open the order.",fr:"Un résultat de laboratoire extérieur est joint à une demande ({{reference}}). Ouvrez la demande."},
 M40_BACKUP_FAILED:{
  en:"A backup needs attention ({{reference}}). Open the Backups screen.",
  fr:"Une sauvegarde demande votre attention ({{reference}}). Ouvrez l'écran des sauvegardes."
 }
};
/** Same steps as seed(), for the administrator role. Skipped when seed.json names no administrator. */
export async function seedAdmins(cfg,{schedulingBase,operationsBase,now=Date.now(),days=45,log=console.log}){
 if(!cfg.admins?.length)return null;
 const m02=client(schedulingBase+"/api/v1/scheduling",await token(cfg,cfg.scheduler,"medicuria-synthetic-scheduling"));
 const proposer=client(operationsBase,await token(cfg,cfg.proposer,"medicuria-synthetic-operations"));
 const activator=client(operationsBase,await token(cfg,cfg.activator,"medicuria-synthetic-operations"));
 const mapped=expect(await m02("GET","/staff-resources"),[200],"staff map read").items??[];
 let resourceId=mapped.find(m=>cfg.admins.includes(m.staffRef)&&m.active)?.resourceId;
 if(!resourceId)resourceId=expect(await m02("POST","/resources",{resourceCode:ADMIN_RESOURCE_CODE,resourceType:"PROVIDER",rosterRequired:true,requiredQualification:null}),[201],"administrator resource").id;
 for(const staffRef of cfg.admins){
  const known=mapped.find(m=>m.staffRef===staffRef);
  if(known&&known.active&&known.resourceId===resourceId)continue;
  expect(await m02("POST","/staff-resources",{staffRef,resourceId,active:true,expectedVersion:known?known.version:0}),[200,201],"administrator staff map");
 }
 const at=new Date(now).toISOString(),soon=new Date(now+1000).toISOString();
 const current=expect(await m02("GET","/roster/shifts?resourceId="+resourceId+"&from="+encodeURIComponent(at)+"&to="+encodeURIComponent(soon)+"&limit=100"),[200],"administrator roster read").shifts??[];
 for(const staffRef of cfg.admins){
  if(current.some(s=>s.staffRef===staffRef))continue;
  for(const w of shiftWindows(now,days))expect(await m02("POST","/roster/shifts",{resourceId,staffRef,...w,qualifications:[],source:"synthetic-seed",sourceEventId:randomUUID()}),[200,201],"administrator roster shift");
 }
 for(const [templateRef,bodies] of Object.entries(ADMIN_TEMPLATE_SETS))for(const [locale,body] of Object.entries(bodies)){
  const {version}=expect(await proposer("POST","/api/v1/operations/connectors/M37/templates",{templateRef,locale,body}),[200],"administrator template "+templateRef+" "+locale);
  expect(await activator("POST","/api/v1/operations/connectors/M37/templates/activate",{templateRef,locale,version}),[204],"administrator template activation "+templateRef+" "+locale);
 }
 const routes=expect(await proposer("GET","/api/v1/operations/connectors/M37/role-routes"),[200],"role routes read");
 if(!routes.some(r=>r.roleKey===ADMIN_ROLE&&r.status==="ACTIVE"&&r.resourceIds.includes(resourceId))){
  const {version}=expect(await proposer("POST","/api/v1/operations/connectors/M37/role-routes",
   {roleKey:ADMIN_ROLE,resourceIds:[resourceId],escalationRef:"staff:"+cfg.escalation,reason:"SYNTHETIC demo administrator for OHN certificate notices"}),[200],"administrator role route proposal");
  expect(await activator("POST","/api/v1/operations/connectors/M37/role-routes/activate",{roleKey:ADMIN_ROLE,version}),[204],"administrator role route activation");
 }
 log("M37 SYNTHETIC role:"+ADMIN_ROLE+" routed to the demo administrator; template "+ADMIN_TEMPLATE+" active (en, fr)");
 return {resourceId};
}

/** Role routes of the register reminders (init/round3-links.sh writes role-routes.json): role:INSURANCE_OFFICER (M20 payer chase) and
 * role:REFERRAL_COORDINATOR (M16 urgent referral answer), each to its demo job accounts, with its template in both languages. Same steps as seedAdmins. */
export async function seedRoleRoutes(cfg,routes,{schedulingBase,operationsBase,now=Date.now(),days=45,log=console.log}){
 const todo=(routes??[]).filter(r=>r.staff?.length);
 if(!todo.length)return null;
 const m02=client(schedulingBase+"/api/v1/scheduling",await token(cfg,cfg.scheduler,"medicuria-synthetic-scheduling"));
 const proposer=client(operationsBase,await token(cfg,cfg.proposer,"medicuria-synthetic-operations"));
 const activator=client(operationsBase,await token(cfg,cfg.activator,"medicuria-synthetic-operations"));
 for(const r of todo){
  const mapped=expect(await m02("GET","/staff-resources"),[200],"staff map read").items??[];
  let resourceId=mapped.find(m=>r.staff.includes(m.staffRef)&&m.active)?.resourceId;
  if(!resourceId)resourceId=expect(await m02("POST","/resources",{resourceCode:r.resourceCode,resourceType:"PROVIDER",rosterRequired:true,requiredQualification:null}),[201],r.role+" resource").id;
  for(const staffRef of r.staff){
   const known=mapped.find(m=>m.staffRef===staffRef);
   if(known&&known.active&&known.resourceId===resourceId)continue;
   expect(await m02("POST","/staff-resources",{staffRef,resourceId,active:true,expectedVersion:known?known.version:0}),[200,201],r.role+" staff map");
  }
  const at=new Date(now).toISOString(),soon=new Date(now+1000).toISOString();
  const current=expect(await m02("GET","/roster/shifts?resourceId="+resourceId+"&from="+encodeURIComponent(at)+"&to="+encodeURIComponent(soon)+"&limit=100"),[200],r.role+" roster read").shifts??[];
  for(const staffRef of r.staff){
   if(current.some(s=>s.staffRef===staffRef))continue;
   for(const w of shiftWindows(now,days))expect(await m02("POST","/roster/shifts",{resourceId,staffRef,...w,qualifications:[],source:"synthetic-seed",sourceEventId:randomUUID()}),[200,201],r.role+" roster shift");
  }
  for(const [locale,body] of Object.entries(r.bodies)){
   const {version}=expect(await proposer("POST","/api/v1/operations/connectors/M37/templates",{templateRef:r.template,locale,body}),[200],r.template+" "+locale);
   expect(await activator("POST","/api/v1/operations/connectors/M37/templates/activate",{templateRef:r.template,locale,version}),[204],r.template+" activation "+locale);
  }
  const active=expect(await proposer("GET","/api/v1/operations/connectors/M37/role-routes"),[200],"role routes read");
  if(!active.some(x=>x.roleKey===r.role&&x.status==="ACTIVE"&&x.resourceIds.includes(resourceId))){
   const {version}=expect(await proposer("POST","/api/v1/operations/connectors/M37/role-routes",
    {roleKey:r.role,resourceIds:[resourceId],escalationRef:"staff:"+cfg.escalation,reason:"SYNTHETIC demo route for register reminders"}),[200],r.role+" role route proposal");
   expect(await activator("POST","/api/v1/operations/connectors/M37/role-routes/activate",{roleKey:r.role,version}),[204],r.role+" role route activation");
  }
  log("M37 SYNTHETIC role:"+r.role+" routed to "+r.staff.length+" demo account(s); template "+r.template+" active (en, fr)");
 }
 return todo.length;
}
function readRoutes(){
 const f=process.env.MEDICURIA_M37_ROLE_ROUTES_FILE??"/run/medicuria/role-routes.json";
 return existsSync(f)?JSON.parse(readFileSync(f,"utf8")):[];
}

if(import.meta.url===`file://${process.argv[1]}`||process.argv[1]?.endsWith("seed-m37-routing.mjs")){
 const cfg=JSON.parse(readFileSync(process.env.MEDICURIA_M37_SEED_FILE??"/run/medicuria/seed.json","utf8"));
 seed(cfg,{schedulingBase:process.env.MEDICURIA_SCHEDULING_API_ORIGIN??"http://scheduling-core:8102",operationsBase:process.env.MEDICURIA_OPS_API_ORIGIN??"http://operations-core:8094"})
  .then(()=>seedAdmins(cfg,{schedulingBase:process.env.MEDICURIA_SCHEDULING_API_ORIGIN??"http://scheduling-core:8102",operationsBase:process.env.MEDICURIA_OPS_API_ORIGIN??"http://operations-core:8094"}))
  .then(()=>seedRoleRoutes(cfg,readRoutes(),{schedulingBase:process.env.MEDICURIA_SCHEDULING_API_ORIGIN??"http://scheduling-core:8102",operationsBase:process.env.MEDICURIA_OPS_API_ORIGIN??"http://operations-core:8094"}))
  .then(()=>console.log("seeded SYNTHETIC M37 role routing"),e=>{console.error("M37 seed failed: "+e.message);process.exit(1);});
}
