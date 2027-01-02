/** M34 staff proxy is strictly read/review-only. Never route producer ingestion or issuer provisioning from browsers. */
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const detail=new RegExp("^events/"+uuid+"$");
const timeline=new RegExp("^streams/"+uuid+"/(timeline|verify)$");
const manifest=new RegExp("^exports/"+uuid+"/manifest$");
const reviewExport=new RegExp("^exports/"+uuid+"/review$");
const provenance=new RegExp("^subjects/"+uuid+"/provenance$");
const rescindHold=new RegExp("^retention/holds/"+uuid+"/rescind$");
const reviewRetention=new RegExp("^retention/reviews/"+uuid+"/review$");
const getters=["events","exports","retention/holds","retention/reviews","provenance","record-openings","activity","activity/export","health/sources","settings","review-settings"];
/** activity/people writes nothing: it is a POST so that the list of people stays out of the address. */
const writers=["activity/people","exports","retention/reviews","retention/holds","settings","review-settings"];
export function safeSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=4&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&
   /^[A-Za-z0-9_-]+$/.test(x));
}
export function allowed(method:"GET"|"POST",route:string):boolean{
 if(method==="GET")return getters.includes(route)||detail.test(route)||
  timeline.test(route)||manifest.test(route)||provenance.test(route);
 return writers.includes(route)||reviewExport.test(route)||reviewRetention.test(route)||rescindHold.test(route);
}
/** The questions the activity log may be asked, each with the only form the service accepts. */
const activityFilters:Record<string,RegExp>={
 from:/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/,to:/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/,
 staff:new RegExp("^"+uuid+"$"),patient:new RegExp("^"+uuid+"$"),department:/^[A-Z0-9][A-Z0-9_-]{0,63}$/,action:/^[A-Z][A-Z0-9_]{1,63}$/,
 outcome:/^(SUCCESS|DENIED|ERROR)$/,source:/^[a-z0-9][a-z0-9.-]{1,79}$/,
 /** Only the changes of settings and modules. */settings:/^true$/};
const pageFilters:Record<string,RegExp>={cursor:/^[A-Za-z0-9_-]{1,200}$/,limit:/^([1-9]\d?|100)$/};
function strict(source:URLSearchParams,rules:Record<string,RegExp>):URLSearchParams|null{
 const out=new URLSearchParams();
 for(const [k,v] of source){
  if(!Object.hasOwn(rules,k)||out.has(k)||!rules[k].test(v))return null;
  out.set(k,k==="staff"||k==="patient"?v.toLowerCase():v);
 }
 return out;
}
/** A year of a busy hospital's log is long: only the printed and exported copy may be larger and slower than an ordinary answer. */
export const limitsOf=(route:string):{bytes:number;ms:number}=>route==="activity/export"?{bytes:6291456,ms:30000}:{bytes:1048576,ms:9000};
/**
 * The question a browser may ask of one audit list, or null to refuse it. An unknown, repeated or out-of-range value refuses the whole
 * request.
 */
export function query(route:string,source:URLSearchParams):URLSearchParams|null{
 if(route==="activity")return strict(source,{...activityFilters,...pageFilters});
 if(route==="activity/export")return strict(source,activityFilters);
 if(route==="health/sources"||route==="settings"||route==="review-settings")return strict(source,{});
 const keys=[...source.keys()];
 if(new Set(keys).size!==keys.length||keys.some(k=>k!=="limit"&&k!=="offset"&&!(route==="record-openings"&&(k==="patient"||k==="staff"))))return null;
 const out=new URLSearchParams();
 for(const k of ["patient","staff"])if(source.has(k)){
  const value=source.get(k)!;
  if(!new RegExp("^"+uuid+"$").test(value))return null;
  out.set(k,value.toLowerCase());
 }
 if(keys.length){
  if(!(getters.includes(route)||/\/timeline$/.test(route)||provenance.test(route)))return null;
  if(source.has("limit")){
   const value=source.get("limit")!;
   if(!/^\d{1,3}$/.test(value)||Number(value)<1||Number(value)>100)return null;
   out.set("limit",value);
  }
  if(source.has("offset")){
   const value=source.get("offset")!;
   if(!/^\d{1,6}$/.test(value)||Number(value)>100000||/\/timeline$/.test(route))return null;
   out.set("offset",value);
  }
 }
 return out;
}
