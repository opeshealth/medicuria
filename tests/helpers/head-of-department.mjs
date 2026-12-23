// SYNTHETIC stacks only. Makes one sign-in the head of a department the way a hospital does, through the web app's own routes: HR files the person, a second
// person activates them, the person asks to be linked to their file, HR links them, and the director names them head. Adds only what is missing; safe to run again.
// DEMO_WEB_ORIGIN must be set before this file is loaded (deploy/synthetic/e2e/demo-session.mjs reads it at once and refuses every other host).
import {signIn} from "../../deploy/synthetic/e2e/demo-session.mjs";
import {jobOf} from "../../deploy/synthetic/e2e/demo-jobs.mjs";
const hr="/api/hr/proxy/",must=(r,what)=>{if(!r.ok)throw new Error(what+": HTTP "+r.status+" "+JSON.stringify(r.data).slice(0,200));return r.data;};
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Douala"}).format(new Date());
/** @returns the code of the department the person now heads */
export async function makeHead(persona,staffNumber){
 const job=jobOf(persona),officer=await signIn("hrofficer"),approver=await signIn("hrapprover"),me=await signIn(persona);
 const org=async()=>must(await officer.get(hr+"organisation"),"organisation");
 if(!(await org()).departments.some(d=>d.code===job.dept.code))must(await officer.post(hr+"departments",{...job.dept}),"create department");
 const dept=(await org()).departments.find(d=>d.code===job.dept.code);
 if(!(await org()).positions.some(p=>p.code===job.position.code))must(await officer.post(hr+"positions",{...job.position,departmentId:dept.id}),"create position");
 const position=(await org()).positions.find(p=>p.code===job.position.code);
 const file=async()=>must(await officer.get(hr+"staff?size=100"),"staff list").items.find(s=>s.staffNumber===staffNumber);
 if(!await file())must(await officer.post(hr+"staff",{staffNumber,givenName:"Head",familyName:job.dept.name,departmentId:dept.id,positionId:position.id,hireDate:today(),classification:"STANDARD"}),"file the person");
 const person=await file();
 if(person.status!=="ACTIVE"){
  const change=must(await officer.post(hr+`staff/${person.id}/changes`,{expectedVersion:person.version,kind:"ACTIVATE",effectiveDate:today(),reason:"Set-up: head of department"}),"ask to activate");
  must(await approver.post(hr+`changes/${change.id}/decision`,{expectedVersion:change.version,approve:true,note:"Set-up approval"}),"activate");
 }
 if(!must(await me.get(hr+"me/profile"),"own profile").linked){
  must(await me.post(hr+"me/account-link",{staffNumber}),"ask for the link");
  const link=must(await approver.get(hr+"profile-reviews"),"link requests").links.find(l=>l.staffNumber===staffNumber);
  if(!link)throw new Error("the link request is not in the approver's list");
  must(await approver.post(hr+`account-links/${link.id}/decision`,{expectedVersion:link.version,approve:true,note:"Set-up link"}),"link");
 }
 const director=await signIn("hospitaldirector"),named=await director.post(hr+`departments/${dept.id}/head`,{headStaffId:person.id,reason:"Set-up: head of department"});
 if(!named.ok&&!JSON.stringify(named.data).includes("ALREADY_HEAD"))must(named,"name the head");
 if(named.data?.status==="PROPOSED")must(await (await signIn("actingdirector")).post(hr+`department-head-changes/${named.data.id}/decision`,{expectedVersion:named.data.version,approve:true,note:"Set-up approval"}),"approve the head");
 return dept.code;
}
