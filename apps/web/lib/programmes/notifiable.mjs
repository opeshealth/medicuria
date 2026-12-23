/** Which approved notifiable condition an ICD-10 code belongs to: the code starts with one of the condition's codes (V106). The hospital approves the list; nothing is matched before that. */
export function conditionFor(code,conditions){
 const c=String(code??"").trim().toUpperCase();
 if(!c)return null;
 return conditions.find(x=>x.status==="ACTIVE"&&(x.icdPrefixes??[]).some(p=>c===p||c.startsWith(p+".")||(c.startsWith(p)&&!p.includes(".")&&/^[0-9]*$/.test(c.slice(p.length)))))??null;
}
/** The reference of the report made from one recorded diagnosis: the same diagnosis is reported once. */
export const diagnosisSource=id=>"diagnosis:"+String(id).toLowerCase();
