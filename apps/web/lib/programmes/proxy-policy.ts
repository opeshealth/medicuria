/** Routes of /api/v1/programmes that a signed-in browser may call. Events of owner modules are posted by their relay, never by the browser. */
const id="[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}",code="[A-Za-z0-9_.:-]{1,80}",whole="\\d{1,5}",instant="\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(?:\\.\\d{1,3})?Z";
const reads:Record<string,Record<string,string>>={
 "facility-settings":{},"second-jobs":{},"facility-settings/proposals":{},"facility-settings/history":{from:instant,to:instant,staff:id,offset:whole,limit:"\\d{1,3}"},connection:{},policies:{},mappings:{},["mappings/"+id]:{},
 outbox:{from:instant,to:instant,dataset:code,state:code,correlation:id,page:whole,size:whole},["outbox/"+id]:{},
 exceptions:{status:code,page:whole,size:whole},inbox:{state:code,dataset:code,page:whole,size:whole},["inbox/"+id]:{},
 reconciliations:{dataset:code},"report-routes":{},"identity-links":{patient:id},
 "sur/conditions":{},"sur/signals":{status:code,page:whole,size:whole},"sur/cases":{condition:code,state:code,programme:code,page:whole,size:whole},["sur/cases/"+id]:{},"sur/reports":{programme:code},"health-ids/requests":{patient:id},
 "code-lists":{programme:"MAL|UHC|FIN"},"mal/overview":{},"mal/links":{case:id,patient:id,page:"MAL-F-P[0-9]{2}"},["mal/cases/"+id+"/outcomes"]:{},"mal/interventions":{kind:code,patient:id},"mal/commodities":{},
 "uhc/overview":{},"uhc/applications":{kind:code,patient:id,status:code},"uhc/adapters":{},"uhc/answers":{kind:code,subject:id},"uhc/tariffs":{source:code},"uhc/consumption":{},"fin/remittances":{status:code},"fin/cost-centres":{},"fin/receivables":{},"fin/closes":{},
 indicators:{page:"MAL-F-P01|UHC-F-P12|FIN-F-P13"},"fin/expenditure-feeds":{}
};
reads["identity-links/counts"]={}; // counts only: reception "Health ID link" chart
reads["identity/health-id-links"]={patientRef:id+"(?:,"+id+"){0,99}"}; // issued OHN Health IDs for reception lists (comma list, 1..100)
reads["mal/outcomes"]={status:"PROPOSED|REVIEWED|REJECTED|SUPERSEDED"}; // drawn outcome registers (programmes part B)
reads["mal/overview/breakdown"]={months:"[1-9]|1[0-9]|2[0-4]"};reads["sur/weekly"]={};reads["uhc/preauthorisations"]={}; // programmes part B
const writes=["facility-settings/[a-z][a-z0-9_]{2,59}","second-jobs","facility-settings/proposals/"+id+"/decision","connection","connection/"+id+"/(?:handshake|decision|stop)","datasets/[a-z][a-z0-9_.]{2,79}/switch","policies","policies/"+id+"/(?:decision|stop|resume)",
 "mappings","mappings/"+id+"/(?:test|decision|revision)","exceptions/"+id+"/resolution","inbox/"+id+"/decision","reconciliations","report-routes","report-routes/"+id+"/decision","identity-links","identity-links/"+id+"/decision",
 "sur/conditions","sur/conditions/shipped-list","sur/conditions/"+id+"/decision","sur/signals","sur/signals/"+id+"/review","sur/cases/"+id+"/(?:revision|notification)","sur/reports/(?:roster|drafts)","sur/reports/"+id+"/decision",
 "health-ids/(?:lookup|match|links|requests)","code-lists","code-lists/"+id+"/decision","mal/links","mal/links/"+id+"/withdraw","mal/cases/"+id+"/outcomes","mal/outcomes/"+id+"/review",
 "mal/interventions","mal/interventions/"+id+"/void","uhc/adapters","uhc/adapters/"+id+"/(?:decision|stop)","uhc/(?:eligibility/check|registry/search|authority/check|tariffs/lookup)",
 "uhc/tariffs","uhc/tariffs/"+id+"/(?:decision|retire)","uhc/applications","uhc/applications/"+id+"/(?:review|decision|withdraw|owner-record)","fin/remittances","fin/remittance-lines/"+id+"/(?:proposal|decision)",
 "fin/cost-centres","fin/cost-snapshots","fin/cost-snapshots/"+id+"/decision","fin/closes","fin/closes/"+id+"/decision","indicators","indicators/"+id+"/(?:decision|retire)","fin/expenditure-feeds"];
// Drawn programme registers, part A (programmes-core Registers, V040) and the computed use and access report.
const register="checkin|fever|community|events|investig|contacts|feedback|estimate|consume"+
 // V104 form registers (RegistersForms)
 "|mtest|mcase|classify|plan|severe|outcome|pregnancy|vaccine|delivery|mreport|signals|notify|caselist|outcomes|idsr|lookup|check|reserve|support|complaint|access|remit|credit|claims2|tariffs|expend|maps|linkage";
reads["registers/(?:"+register+")"]={status:"[A-Z]{2,10}",page:whole,size:whole};reads["registers/(?:"+register+")/"+id]={};
reads["uhc/access-report"]={months:"[1-9]|[12][0-9]|3[0-6]",zone:"[A-Za-z]{2,20}/[A-Za-z_]{2,30}"};
writes.push("registers/(?:"+register+")","registers/(?:"+register+")/"+id+"/a[0-9]");
// Drawn sign-off steps and corrections (programmes-core DrawnSteps, V100; V102 adds lookup to expend).
const signoff="pregnancy|vaccine|delivery|plan|severe|mtest|labreview|classify|mcase|caselist|renew|check|lookup|enrol|support|recon|decisions|idsr|mreport|notify|expend",correctable="fever|events|plan|outcome|outcomes|pregnancy|vaccine|caselist";
reads["drawn/(?:"+signoff+")"]={page:whole,size:whole};reads["drawn/(?:"+signoff+"|"+correctable+")/"+id]={};
writes.push("drawn/(?:"+signoff+")/"+id+"/a[0-9]","drawn/(?:"+correctable+")/"+id+"/corrections");
// HIV and tuberculosis follow-up and its missed-visit list (programmes-core FollowUps, V107).
reads["follow-up"]={programme:"HIV|TB|HIV_EXPOSED_INFANT",state:"ACTIVE|ENDED|MISSED",patient:id,page:whole,size:whole};reads["follow-up/"+id]={};
writes.push("follow-up","follow-up/"+id+"/(?:entries|end)");
const full=(pattern:string,value:string)=>new RegExp("^(?:"+pattern+")$").test(value);
export function safeSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=4&&parts.every(x=>typeof x==="string"&&/^[A-Za-z0-9_.-]{1,80}$/.test(x)&&!/^\.+$/.test(x));
}
export function allowed(method:"GET"|"POST",path:string):boolean{
 return (method==="GET"?Object.keys(reads):writes).some(p=>full(p,path));
}
export function query(method:"GET"|"POST",path:string,q:URLSearchParams):URLSearchParams|null{
 const rules=method==="GET"?reads[Object.keys(reads).find(p=>full(p,path))??""]??{}:{};
 const out=new URLSearchParams();
 for(const [k,v] of q){if(!Object.hasOwn(rules,k)||out.has(k)||!full(rules[k],v))return null;out.set(k,v);}
 return out;
}
// Drawn steps on computed or owner-module rows (programmes-core KeyedSteps, V103).
const keyed="mover|commodity|receivables|sdash|reserve|access|remit|costs|outbox";
reads["keyed/(?:"+keyed+")"]={};writes.push("keyed/(?:"+keyed+")/a[0-9]");
