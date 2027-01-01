/**
 * M10 nursing browser BFF policy (GATED BUILD, Issue #71, disabled by default). Documented routes only (the same allow-list as
 * NursingHttpHandler), canonical lower-case ids, only limit/after on the paged task lists, and NO scope from the browser: tenant, facility and
 * actor are derived from the bearer by the clinical cell.
 */
const U="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const GET_ROUTES=[
 "policies","care-plans-to-review",
 // 19 Dec: care plans of the facility counted by status (nurse Reports > Ward)
 "care-plan-counts",
 "encounters/"+U+"/care-plans","care-plans/"+U,
 "wards/"+U+"/tasks","encounters/"+U+"/tasks","my-tasks","tasks-to-verify","tasks/"+U,"tasks/"+U+"/comments",
 // V496: the tasks the caller assigned (head of department / administrator status view)
 "tasks-assigned-by-me",
 // V1158: the tasks the caller created, also those given to a department and not to a person
 "tasks-created-by-me",
 // V1209: the tasks of a department (its head or assistant) and the ones the caller holds
 "departments/"+U+"/tasks","my-department-tasks",
 // V1159: reception's own department tasks that nobody has started
 "desk-tasks",
 // V1175: the signed-in person's own handover draft
 "handover-draft",
 "encounters/"+U+"/handovers","my-handovers","handovers/"+U,
 // V515/V519: scoped handover lists and the tasks the caller completed (my-completed-tasks)
 "my-completed-tasks","handovers","handover-notes","handover-settings",
 // V507 shared ward round: the checks of a stay, and the hospital's ward-round settings
 "encounters/"+U+"/ward-check-entries","encounters/"+U+"/ward-checks","ward-round-settings",
 // The Inpatients page: ward checks and open care plans of every stay it lists, one read each (?encounters=a,b)
 "ward-checks","care-plans",
 // V600 every round of a repeating task; V601 the effect checks after a dose
 "tasks/"+U+"/rounds","doses/"+U+"/effect-checks",
 // V610-V612: a handover's to-do items, questions and stability marks; the caller's unstable patients
 "handovers/"+U+"/(?:todos|questions|stability)","unstable-patients",
 // V613 the task reminder lead-time setting; V614 the caller's own recent actions
 "task-reminder-settings","my-activity",
 // 19 Dec: the caller's own work totals for a period (My reports)
 "my-work-totals",
 // 22 Dec: how many tasks one named person was given and finished in a period (staff file; the service asks for its own right)
 "staff-task-totals",
 // 28 Dec: the open work one named person still holds (the Leaving page; the service asks for its own right)
 "staff-open-work",
 // V1153: who may reopen a task marked done (read by staff; changed by an administrator with clinical:workflow_rules on the hospital settings screen)
 "task-reopen-settings",
 // V1240: whether a care plan waits for another person
 "care-plan-settings",
 // V1165/V1166: a report to the doctor and whether it arrived, the report behind a notification, and who receives them
 "doctor-reports/"+U,"doctor-reports/by-message/"+U,"doctor-report-settings",
 // V1177: the review target and the "By when" words of the doctor's own report (hospital settings screen)
 "doctor-own-report-settings"
];
const POST_ROUTES=[
 "policies","policies/"+U+"/review","policies/"+U+"/retire",
 "encounters/"+U+"/care-plans","care-plans/"+U+"/draft-revision","care-plans/"+U+"/publish","care-plans/"+U+"/revisions","care-plans/"+U+"/revisions/[1-9][0-9]{0,5}/decision","care-plans/"+U+"/close",
 "encounters/"+U+"/tasks","tasks/escalation-sweep","tasks/"+U+"/(?:assign|accept|perform|reopen|not-done|verify|cancel|comments|stop-repeating|skip-round)",
 // V601 effect check after a dose; V602 a nurse reports a death to the doctor
 "doses/"+U+"/effect-checks","death-reports",
 // V496: a ward-level task directed by the head of department or an administrator
 "wards/"+U+"/tasks",
 // V1209: department tasks, directed by the head or assistant and done by the person who holds them
 "departments/"+U+"/tasks","department-tasks/"+U+"/(?:assign|start|complete|cancel|stop-repeating)",
 // V1175: keep or empty the signed-in person's own handover draft
 "handover-draft","handover-draft/clear",
 "encounters/"+U+"/handovers","handovers/"+U+"/(?:acknowledge|reject|withdraw)",
 // V515: whole-ward handover submission and batch acknowledgement, notes and settings
 "handovers/ward","handovers/ward/"+U+"/acknowledge","handover-notes","handover-notes/"+U+"/acknowledge","handover-settings",
 // V507 shared ward round: add a check with its reason, record a wound/drip/falls-skin/incident entry, change the ward-round settings
 "encounters/"+U+"/ward-checks","encounters/"+U+"/ward-check-entries","ward-round-settings",
 // V610-V612: add/tick a handover to-do, ask/answer a handover question, record the patient's stability for the shift
 "handovers/"+U+"/(?:todos|questions|stability)","handovers/"+U+"/todos/"+U+"/done","handovers/"+U+"/questions/"+U+"/answer",
 // V613: change the reminder lead time (administrator), run the reminder sweep (service identity)
 "task-reminder-settings","tasks/reminder-sweep",
 // V1153: change who may reopen a task marked done (hospital settings screen)
 "task-reopen-settings",
 // V1240: whether a care plan waits for another person
 "care-plan-settings",
 // V1165: the nurse tells the doctor; V1166: change who receives it (hospital settings screen)
 "doctor-reports","doctor-report-settings",
 // V1177: change the review target and the "By when" words of the doctor's own report
 "doctor-own-report-settings"
];
const compile=(list:string[])=>list.map(x=>new RegExp("^"+x+"$","i"));
const GET_RE=compile(GET_ROUTES),POST_RE=compile(POST_ROUTES);
const PAGED=[/^wards\/[^/]+\/tasks$/i,/^encounters\/[^/]+\/tasks$/i,/^my-tasks$/i,/^tasks-to-verify$/i,/^tasks-assigned-by-me$/i,/^tasks-created-by-me$/i,/^desk-tasks$/i,/^my-completed-tasks$/i];
/** V515 scoped handover lists and notes: only scope/wardId/from/to/limit, each validated (the handler re-checks). */
const SCOPED=[/^handovers$/i,/^handover-notes$/i,/^unstable-patients$/i];

/** The module gate, evaluated by the BFF before anything else. Both the flag and a well-formed authorization reference are required. */
export function moduleAuthorized(env:Record<string,string|undefined>):boolean{
 return env.MEDICURIA_M10_ENABLED==="true"&&/^[A-Za-z0-9][A-Za-z0-9._:/#-]{2,127}$/.test((env.MEDICURIA_M10_AUTHORIZATION_REF||"").trim());
}
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=5&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
export function policy(method:"GET"|"POST",route:string){return (method==="GET"?GET_RE:POST_RE).some(r=>r.test(route));}
export function upstreamRoute(route:string){return "/api/v1/clinical/nursing/"+route.toLowerCase();}
/** Only the keyset paging parameters are allowed, and only on the paged task lists. */
/** The stays of one list: exactly one key, 1 to 50 different canonical ids. */
const TOGETHER=/^(?:ward-checks|care-plans)$/i;
function staysQuery(search:URLSearchParams){
 const ids=search.get("encounters")?.toLowerCase().split(",")??[];
 return search.size===1&&ids.length>=1&&ids.length<=50&&new Set(ids).size===ids.length&&ids.every(id=>new RegExp("^"+U+"$").test(id))?new URLSearchParams({encounters:ids.join(",")}):null;
}
/** The question a browser may send with a nursing route, or null to refuse it. The person is never named by the browser in "my" lists. */
export function scopedQuery(method:"GET"|"POST",route:string,search:URLSearchParams){
 if(method==="GET"&&TOGETHER.test(route))return staysQuery(search);
 if(search.size===0)return new URLSearchParams();
 // V614 own activity: only limit and an instant to page back from (UTC, the handler parses it strictly)
 if(method==="GET"&&/^my-activity$/i.test(route)){
  const out=new URLSearchParams();
  for(const [k,v] of search.entries()){
   if(out.has(k))return null;
   if(k==="limit"&&/^[1-9][0-9]{0,2}$/.test(v)&&Number(v)<=100)out.set(k,v);
   else if(k==="before"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v))out.set(k,v);
   else return null;
  }
  return out;
 }
 // 19 Dec own work totals: exactly from and to (UTC instants) and the hospital zone; nothing that could name another person
 if(method==="GET"&&/^my-work-totals$/i.test(route)){
  const out=new URLSearchParams();
  for(const [k,v] of search.entries()){
   if(out.has(k))return null;
   if((k==="from"||k==="to")&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v))out.set(k,v);
   else if(k==="zone"&&/^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(v))out.set(k,v);
   else return null;
  }
  return out;
 }
 if(method==="GET"&&/^staff-open-work$/i.test(route)){
  const out=new URLSearchParams();
  for(const [k,v] of search.entries()){
   if(out.has(k))return null;
   if((k==="staffId"||k==="accountRef")&&new RegExp("^"+U+"$","i").test(v))out.set(k,v.toLowerCase());
   else return null;
  }
  return out;
 }
 if(method==="GET"&&/^staff-task-totals$/i.test(route)){
  const out=new URLSearchParams();
  for(const [k,v] of search.entries()){
   if(out.has(k))return null;
   if((k==="from"||k==="to")&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v))out.set(k,v);
   else if((k==="staffId"||k==="accountRef")&&new RegExp("^"+U+"$","i").test(v))out.set(k,v.toLowerCase());
   else return null;
  }
  return out;
 }
 if(method==="GET"&&SCOPED.some(r=>r.test(route))){
  const out=new URLSearchParams();
  for(const [k,v] of search.entries()){
   if(out.has(k))return null;
   if(k==="limit"&&/^[1-9][0-9]{0,2}$/.test(v)&&Number(v)<=100)out.set(k,v);
   else if(k==="scope"&&/^(mine|history|myHistory|unit|inbox|toWard)$/.test(v))out.set(k,v);
   else if(k==="wardId"&&new RegExp("^"+U+"$","i").test(v))out.set(k,v.toLowerCase());
   else if((k==="from"||k==="to")&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.test(v))out.set(k,v);
   else return null;
  }
  return out;
 }
 // V1209 department tasks: the paging parameters and open or finished
 const department=method==="GET"&&/^(?:departments\/[^/]+\/tasks|my-department-tasks)$/i.test(route);
 if(!department&&(method!=="GET"||!PAGED.some(r=>r.test(route))))return null;
 const out=new URLSearchParams();
 for(const [k,v] of search.entries()){
  if(out.has(k))return null;
  if(k==="limit"&&/^[1-9][0-9]{0,2}$/.test(v)&&Number(v)<=100)out.set(k,v);
  else if(k==="after"&&new RegExp("^"+U+"$","i").test(v))out.set(k,v.toLowerCase());
  else if(department&&k==="scope"&&/^(open|finished)$/.test(v))out.set(k,v);
  else return null;
 }
 return out;
}
