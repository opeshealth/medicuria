/**
 * Which kind of installation this is. MEDICURIA_PROFILE=hospital: real patients; the hospital authorised it in writing (docs/spec/09-operations.md,
 * "Hospital mode"). Everything that belongs to a test installation is closed then, and a test switch beside it stops the start, so that nobody can
 * hold real records under a declaration that there are none. The same list stands in deploy/synthetic/hospital-guard.sh and the issuer (Issuer.java).
 */
export const TEST_SWITCHES=Object.freeze(["MEDICURIA_TEST_DEPLOYMENT","MEDICURIA_SYNTHETIC_DATA_ACK","MEDICURIA_DEMO_LOGIN","MEDICURIA_SYNTHETIC_IN_PROCESS",
 "MEDICURIA_SYNTHETIC_DEMO_TITLES","MEDICURIA_SYNTHETIC_DEMO_PERSONAS","MEDICURIA_SYNTHETIC_JOB_CLINICIANS","MEDICURIA_DEMO_IMPORT_V4"]);
const on=v=>v!==undefined&&!["","0","false"].includes(v.trim());
const REFERENCE=/^[A-Za-z0-9][A-Za-z0-9:/_.-]{7,127}$/,PLACEHOLDER=/SYNTHETIC|NOT-AUTHORI[SZ]ED/i;
export function hospitalMode(env){return env?.MEDICURIA_PROFILE==="hospital";}
function dateOk(text,now){
 if(!/^\d{4}-\d\d-\d\d$/.test(text))return false;
 const at=new Date(text+"T00:00:00Z");
 // One day of room: the hospital's day may begin before the day in UTC.
 return !Number.isNaN(at.getTime())&&at.toISOString().slice(0,10)===text&&at.getTime()<=now.getTime()+86_400_000;
}
/** Why this installation may not start in hospital mode, one sentence each, naming settings and never values. Empty outside hospital mode. */
export function startRefusals(env,now=new Date()){
 if(!hospitalMode(env))return [];
 const out=TEST_SWITCHES.filter(k=>on(env[k])).map(k=>`${k} belongs to a test installation`);
 if(env.MEDICURIA_ANALYTICS_BFF_MODE?.startsWith("synthetic"))out.push("MEDICURIA_ANALYTICS_BFF_MODE names the test exchange");
 for(const [k,v] of Object.entries(env))if(/^MEDICURIA_M\d\d_AUTHORIZATION_REF$/.test(k)&&v&&PLACEHOLDER.test(v))out.push(`${k} is the placeholder of the test stack`);
 const ref=env.MEDICURIA_HOSPITAL_AUTHORIZATION_REF??"";
 if(!REFERENCE.test(ref)||PLACEHOLDER.test(ref))out.push("MEDICURIA_HOSPITAL_AUTHORIZATION_REF is missing or not a reference");
 if(!dateOk(env.MEDICURIA_HOSPITAL_AUTHORIZATION_DATE??"",now))out.push("MEDICURIA_HOSPITAL_AUTHORIZATION_DATE is missing, not a date (YYYY-MM-DD) or still to come");
 if(!/\p{L}{2}/u.test(env.MEDICURIA_HOSPITAL_AUTHORIZATION_JOB??""))out.push("MEDICURIA_HOSPITAL_AUTHORIZATION_JOB is missing");
 return out;
}
/** Called once when the web server starts, before anything else. */
export function refuseMixedStart(env,{exit=code=>process.exit(code),log=line=>console.error(line)}={}){
 const why=startRefusals(env);
 if(why.length===0)return;
 for(const w of why)log("REFUSED to start in hospital mode: "+w);
 exit(1);
}
