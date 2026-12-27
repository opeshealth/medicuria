/**
 * Drawn "Change rules" (settings page) mapped to the hospital's facility settings. Each drawn field writes one existing setting;
 * drawn fields with no setting yet (minimum quotations, costing method) are listed in the dialog and not saved.
 */
export type RuleSetting={module:"M21"|"M22";key:string;value?:unknown;version?:number;type?:string};
type Rule={field:string;module:"M21"|"M22";key:string;toField:(v:unknown)=>string;toValue:(f:string)=>number|string|null};
const n=(f:string)=>/^\d+$/.test(f.trim())?Number(f.trim()):null;
const on=(f:string)=>f==="1"||f==="true"||f==="on";
const num=(v:unknown)=>v===null||v===undefined?"":String(v);
const yes=(v:unknown)=>Number(v)===1?"1":"";
export const RULE_SETTINGS:Rule[]=[
 {field:"expiryDays",module:"M22",key:"expiry_warning_days",toField:num,toValue:n},
 {field:"tolerance",module:"M21",key:"match_tolerance_percent",toField:num,toValue:n},
 {field:"poApproval",module:"M21",key:"two_signatures_above_minor",toField:num,toValue:n},
 {field:"minShelfDays",module:"M22",key:"receipt_min_shelf_life_days",toField:num,toValue:n},
 {field:"requestApproval",module:"M22",key:"request_office_approval_required",toField:yes,toValue:f=>on(f)?1:0},
 {field:"inspection",module:"M22",key:"receipt_quarantine_on_receipt",toField:yes,toValue:f=>on(f)?1:0},
 {field:"hodApproval",module:"M22",key:"request_head_approval_required",toField:yes,toValue:f=>on(f)?1:0},
 /** The correction after a count: the same setting as on the control panel (V1662). Who signs the stock forms is another setting. */
 {field:"secondCount",module:"M22",key:"adjustment_needs_second_person",toField:yes,toValue:f=>on(f)?1:0},
];
/** Settings whose value the form changed, with the version read when the dialog opened; a bad number refuses the whole form. */
export function ruleChanges(v:Record<string,string>,current:Record<string,RuleSetting>):{module:"M21"|"M22";key:string;value:number|string;version:number}[]|string{
 const out:{module:"M21"|"M22";key:string;value:number|string;version:number}[]=[];
 for(const r of RULE_SETTINGS){
  const cur=current[r.module+":"+r.key];if(!cur||!(r.field in v))continue;
  const raw=v[r.field]??"";if(raw.trim()===""&&r.toField===num)continue;
  const value=r.toValue(raw);if(value===null)return "fields_required";
  if(String(value)===String(cur.value))continue;
  out.push({module:r.module,key:r.key,value,version:cur.version??0});
 }
 return out;
}
