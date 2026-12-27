// Wards whose figures come from a paper register (facility setting `stat_paper_register_wards` of the analytics service).
// The electronic record of such a ward is incomplete, so its figure is the total the statistician entered from the register, or it is missing:
// it is never the number counted from records. Pure functions, no browser or framework imports (tests/statistics_paper_registers.test.mjs).

/**
 * @typedef {import("./types").StatResponse} StatResponse
 * @typedef {import("./types").StatRow} StatRow
 * @typedef {import("./types").Outstanding} Outstanding
 * @typedef {{indicatorKey?:unknown,breakdown?:unknown,periodStart?:unknown,periodEnd?:unknown,value?:unknown,status?:unknown,enteredAt?:unknown}} PaperEntry
 */

/** The key of the facility setting that lists the paper-register wards. */
export const PAPER_WARDS_SETTING="stat_paper_register_wards";
const WARD=/^[A-Za-z0-9._-]{1,40}$/;
const MAX_WARDS=100;

/**
 * The ward codes of the setting, from the answer of `GET facility-settings` or of `GET facility-settings/counting` (paperWards). A list that is absent or unreadable gives no ward.
 * @param {unknown} view @returns {string[]}
 */
export function paperWardCodes(view){
 const settings=/** @type {any} */(view)?.settings;
 const setting=Array.isArray(settings)?settings.find(s=>s&&s.key===PAPER_WARDS_SETTING):{value:/** @type {any} */(view)?.paperWards};
 /** @type {string[]} */
 const out=[];
 for(const item of Array.isArray(setting?.value)?setting.value:[]){
  const code=typeof item==="string"?item:item&&typeof item==="object"?item.code:null;
  if(typeof code==="string"&&WARD.test(code)&&!out.includes(code)&&out.length<MAX_WARDS)out.push(code);
 }
 return out;
}

const day=v=>typeof v==="string"?v.slice(0,10):"";
/** A breakdown as stable text, so that two breakdowns with the same keys and values are the same whatever their order. */
function breakdownKey(b){
 if(!b||typeof b!=="object"||Array.isArray(b))return null;
 return JSON.stringify(Object.keys(b).sort().map(k=>[k,String(b[k])]));
}

/**
 * Lays the totals entered from paper registers over the figures of the services.
 * For every row whose breakdown names a ward of `paperWards`: the latest entry with the same indicator, the same breakdown (so the same ward) and the same
 * period that is ENTERED or REVIEWED becomes the figure, marked `source:"PAPER_REGISTER"` and `reviewed`; without one the row is MISSING with no value,
 * and the ward is listed as outstanding. The facility total (breakdown {}) of an indicator with a missing paper ward keeps its value and is marked
 * `partial` with `notSubmitted`, the number of wards that have not sent their total. Every other row is returned as it was. Nothing given is changed.
 * @param {StatResponse[]|null|undefined} responses
 * @param {readonly string[]|null|undefined} paperWards
 * @param {readonly PaperEntry[]|null|undefined} manualEntries
 * @returns {{responses:StatResponse[],outstanding:Outstanding[]}}
 */
export function applyPaperRegisters(responses,paperWards,manualEntries){
 const wards=new Set((paperWards??[]).filter(w=>typeof w==="string"&&w!==""));
 /** @type {Map<string,PaperEntry>} the latest usable entry per indicator, breakdown and period */
 const latest=new Map();
 for(const e of wards.size>0?manualEntries??[]:[]){
  if(!e||typeof e!=="object"||(e.status!=="ENTERED"&&e.status!=="REVIEWED")||typeof e.indicatorKey!=="string"||e.value===null||e.value===undefined||e.value==="")continue;
  const b=breakdownKey(e.breakdown);
  if(b===null)continue;
  const key=JSON.stringify([e.indicatorKey,b,day(e.periodStart),day(e.periodEnd)]);
  const held=latest.get(key);
  // The service lists the newest first, so an entry without a later time than the one held does not replace it.
  if(!held||String(e.enteredAt??"")>String(held.enteredAt??""))latest.set(key,e);
 }
 /** @type {Outstanding[]} */
 const outstanding=[];
 const listed=new Set();
 const out=(responses??[]).filter(r=>r&&typeof r==="object").map(r=>{
  if(wards.size===0)return r;
  const labels=new Map((r.indicators??[]).map(i=>[i.key,i]));
  /** @type {Map<string,Set<string>>} wards without a total, per indicator */
  const absent=new Map();
  const rows=(r.rows??[]).map(row=>{
   const ward=row?.breakdown?.ward;
   if(typeof ward!=="string"||!wards.has(ward))return row;
   const e=latest.get(JSON.stringify([row.indicator,breakdownKey(row.breakdown),day(r.from),day(r.to)]));
   if(e)return {...row,status:"OBSERVED",value:String(e.value),numerator:null,denominator:null,source:"PAPER_REGISTER",reviewed:e.status==="REVIEWED"};
   const set=absent.get(row.indicator)??new Set();
   absent.set(row.indicator,set);set.add(ward);
   const id=JSON.stringify([r.area,row.indicator,ward]);
   if(!listed.has(id)){
    listed.add(id);
    const label=labels.get(row.indicator);
    outstanding.push({area:r.area,indicatorKey:row.indicator,indicatorLabel:{en:String(label?.en??row.indicator),fr:String(label?.fr??row.indicator)},ward});
   }
   return {...row,status:"MISSING",value:null,numerator:null,denominator:null};
  });
  return {...r,rows:rows.map(row=>{
   const n=absent.get(row?.indicator)?.size;
   return n&&Object.keys(row.breakdown??{}).length===0?{...row,partial:true,notSubmitted:n}:row;
  })};
 });
 return {responses:/** @type {StatResponse[]} */(out),outstanding};
}
