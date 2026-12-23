/** Which approved notifiable condition an ICD-10 code belongs to: the code starts with one of the condition's codes (V106). The hospital approves the list; nothing is matched before that. */
export function conditionFor(code,conditions){
 const c=String(code??"").trim().toUpperCase();
 if(!c)return null;
 return conditions.find(x=>x.status==="ACTIVE"&&(x.icdPrefixes??[]).some(p=>c===p||c.startsWith(p+".")||(c.startsWith(p)&&!p.includes(".")&&/^[0-9]*$/.test(c.slice(p.length)))))??null;
}
/** The reference of the report made from one recorded diagnosis: the same diagnosis is reported once. */
export const diagnosisSource=id=>"diagnosis:"+String(id).toLowerCase();
/** The reference of the report made from one verified laboratory result: a corrected result is a new one. */
export const resultSource=id=>"lab-result:"+String(id).toLowerCase();
/**
 * How laboratories write the agent of each disease on the shipped list, by its ICD-10 code (WHO AFRO, Integrated Disease Surveillance and Response,
 * 3rd edition, 2019, and the ICD-10 titles). Used only to propose the report to a person: it decides nothing and nothing is sent by it.
 */
const AGENTS=[[["A00"],["vibrio cholerae","v cholerae","cholera"]],[["B05"],["measles","rougeole","morbillivirus"]],
 [["A39"],["neisseria meningitidis","n meningitidis","meningococcus","meningococcal","meningocoque"]],[["A95"],["yellow fever","fievre jaune"]],[["A80"],["poliovirus","polio","poliomyelitis","poliomyelite"]],
 [["A20"],["yersinia pestis","y pestis","plague","peste"]],[["A22"],["bacillus anthracis","b anthracis","anthrax"]],[["A82"],["rabies","lyssavirus","virus de la rage"]],[["A90","A91","A97"],["dengue"]],
 [["A96","A98","A99"],["ebola","marburg","lassa","crimean congo","crimee congo"]],[["B04"],["mpox","monkeypox","variole du singe"]],[["B03"],["smallpox","variola"]]];
const plain=x=>" "+String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()+" ";
const NEGATIVE=/ (no|not|non|negative|negatif|absent|absente|absence|aucun|aucune|pas|without|sans|undetected) /,POSITIVE=/ (positive|positif|detected|detecte|detectee|reactive|reactif|present|presence|isolated|isole|seen|vu|pos) /;
const clauses=value=>String(value??"").split(/[,;.\n]+/).map(plain).filter(c=>c.trim()&&!NEGATIVE.test(c));
/** A result in words with at least one part that is not negative: only such a result can name a disease. */
export const maySuggest=r=>!!r&&/\p{L}{2}/u.test(String(r.value??""))&&clauses(r.value).length>0;
/**
 * The approved condition a verified result points to: the value names the agent ("Vibrio cholerae O1 isolated"), or the test names it and the value is
 * positive. A negative part never counts, nor does an antibody of a past infection or a vaccine (IgG without IgM). Null when the result says nothing of the kind.
 */
export function conditionForResult(r,conditions){
 if(!maySuggest(r))return null;
 const test=plain(r.testCode+" "+r.analyteCode),said=clauses(r.value);
 if(/ igg /.test(test)&&!/ igm /.test(test))return null;
 const positive=said.some(c=>POSITIVE.test(c));
 return conditions.find(c=>{
  if(c.status!=="ACTIVE")return false;
  const names=AGENTS.filter(([codes])=>(c.icdPrefixes??[]).some(p=>codes.some(k=>p===k||p.startsWith(k+".")))).flatMap(([,n])=>n).concat([c.labelEn,c.labelFr].map(x=>plain(x).trim()).filter(x=>x.length>4)).map(n=>" "+n+" ");
  return names.some(n=>said.some(x=>x.includes(n))||positive&&test.includes(n));
 })??null;
}
