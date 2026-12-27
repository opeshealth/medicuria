// How the patients in the wards are counted (hospital setting stat_census_method), for every reader of the inpatient figures: the web pages and the phone.
// The setting lives in the analytics service and the figures in the clinical service, so the method is read here and sent with the question.
/** The two ways the clinical service can count. */
export const CENSUS_METHODS=Object.freeze(["EXACT_TIME","MIDNIGHT"]);
/** The way used when the setting cannot be read: the shipped one. The figures say in their name which way was used. */
export const DEFAULT_CENSUS_METHOD="EXACT_TIME";

/** True for the one area whose figures depend on the method. @param {unknown} area */
export const countsPatients=area=>area==="inpatient";

/**
 * The method in force, read with the token of the person who asks. Never throws: without an answer it is the shipped way.
 * @param {{bearer:()=>Promise<{ok:true;token:string}|{ok:false}|null|undefined>,origin:string|undefined,fetcher?:typeof fetch}} from
 * @returns {Promise<string>}
 */
export async function censusMethod({bearer,origin,fetcher=fetch}){
 try{
  const base=String(origin??"").replace(/\/+$/,"");
  if(!/^https?:\/\/[^/?#]+$/.test(base))return DEFAULT_CENSUS_METHOD;
  const who=await bearer();
  if(!who?.ok)return DEFAULT_CENSUS_METHOD;
  const r=await fetcher(base+"/api/v1/analytics/facility-settings/counting",{headers:{Accept:"application/json",Authorization:"Bearer "+who.token},
   cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  if(!r.ok)return DEFAULT_CENSUS_METHOD;
  const said=(await r.json())?.censusMethod;
  return CENSUS_METHODS.includes(said)?said:DEFAULT_CENSUS_METHOD;
 }catch{return DEFAULT_CENSUS_METHOD;}
}
