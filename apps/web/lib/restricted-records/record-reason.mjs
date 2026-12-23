/**
 * Restricted records (clinical-core V1332): the one place where the web app answers "reason_required". Every page reads through the browser's fetch, so every page
 * that opens a part of a marked record asks the same short question, writes the reason down and reads again. A record without a mark never gets here.
 * - Only a reading of this site's /api/ is looked at; a write is never repeated.
 * - Several parts of one record ask once. "Not now" gives the page its refusal, and the question comes back when the person acts again or on another page.
 */
/** Set by the web server on its own request to the clinical service: this route can hand the question to the page. Never copied from a browser. */
export const ASK_HEADER=Object.freeze({"X-Record-Reason":"ask"});
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
/** So long after "Not now" the click that said so no longer counts as opening the record again. */
export const QUIET_MS=5000;
/** The patient of the 409 answer, or null when it is another answer. */
export function reasonPatient(status,body){
 const id=status===409&&body&&typeof body==="object"&&body.code==="reason_required"?body.patientId:null;
 return typeof id==="string"&&UUID.test(id)?id:null;
}
/**
 * ask(patient) shows the question and resolves true once the reason is recorded, false for "Not now".
 * onRecorded(gone): gone is true when a part of the page had stopped waiting meanwhile, so it still shows a failure.
 */
export function createReasonReads({fetch:read,origin,ask,place=()=>"",pressed=()=>false,now=Date.now,fresh=()=>AbortSignal.timeout(15_000),onRecorded=()=>{}}){
 const open=new Map(),declined=new Map(); // patient -> question on screen; patient -> where and when it was put off
 function ours(input,init){
  const request=typeof input==="object"&&input!==null&&"url" in input?input:null;
  if(String(init?.method??request?.method??"GET").toUpperCase()!=="GET")return false;
  try{const u=new URL(request?request.url:String(input),origin);return u.origin===origin&&u.pathname.startsWith("/api/");}catch{return false;}
 }
 function question(patient){
  let q=open.get(patient);
  if(!q){
   q={gone:false,at:place(),answer:null};open.set(patient,q);
   q.answer=Promise.resolve().then(()=>ask(patient)).then(given=>{
    open.delete(patient);
    if(given===true){declined.delete(patient);onRecorded(q.gone&&q.at===place());return true;}
    declined.set(patient,{at:place(),when:now()});return false;
   },()=>{open.delete(patient);return false;});
  }
  return q;
 }
 const late=signal=>signal?.aborted===true&&signal.reason?.name==="TimeoutError";
 /** The answer, or the caller's own reason when it stops waiting. A time limit does not count: a person is reading the question. */
 function wait(q,signal){
  if(!signal)return q.answer;
  return new Promise((resolve,reject)=>{
   const stop=()=>{if(late(signal))return;q.gone=true;reject(signal.reason);};
   if(signal.aborted&&!late(signal)){stop();return;}
   signal.addEventListener("abort",stop,{once:true});
   q.answer.then(v=>{signal.removeEventListener("abort",stop);resolve(v);});
  });
 }
 async function reads(input,init){
  const res=await read(input,init);
  if(res.status!==409||!ours(input,init))return res;
  let patient=null;try{patient=reasonPatient(409,await res.clone().json());}catch{/* another answer */}
  if(!patient)return res;
  const off=declined.get(patient);
  if(!open.has(patient)&&off&&off.at===place()&&!(pressed()&&now()-off.when>QUIET_MS))return res;
  const signal=init?.signal??(typeof input==="object"&&input!==null&&"signal" in input?input.signal:undefined);
  if(!await wait(question(patient),signal))return res;
  return read(typeof input==="object"&&input!==null&&"url" in input?input.url:input,
   {...(typeof input==="object"&&input!==null&&"url" in input?{headers:input.headers,credentials:input.credentials,cache:input.cache}:{}),...init,signal:late(signal)?fresh():signal});
 }
 return {fetch:reads};
}
