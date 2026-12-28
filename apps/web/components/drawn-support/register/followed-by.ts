/**
 * What came after a record of drawing 17: the answer to a request, the payment of a claim, the trip of an assignment. The services join them
 * by source_case. A list with nothing in it is not shown, so a record that nothing follows yet keeps its page as drawn.
 */
import {short,str} from "./connect-util";
import {facilityDayText,answerWords,stateWords} from "./record-words";
import {specOf} from "./spec-lookup";
import {R} from "./text";
import type {CaseAnswer,CaseIO} from "./connect-cases";
import type {Bi,Connector,RelatedList} from "./types";

const HISTORY_UNREAD:Bi={en:R.en.historyUnread,fr:R.fr.historyUnread};
const DATE:Bi={en:"Date",fr:"Date"},STATE:Bi={en:"State",fr:"État"},NONE:Bi={en:"Nothing recorded.",fr:"Rien d’enregistré."};
/** The two fields of each register that say what happened; amounts are left to the record itself. */
const SAYS:Record<string,readonly string[]>={tracking:["f1","f3"],submissions:["f2"],appeals:["f1"],raccept:["f1","f2"],rfollow:["f1","f2"],assign:["f1","f2"],trips:["f1","f2"]};
const FULL=100;

export async function followedBy(key:string,screens:readonly string[],list:(screen:string)=>Promise<CaseAnswer>):Promise<RelatedList[]>{
 const found=await Promise.all(screens.map(async(id):Promise<RelatedList|null>=>{
  const spec=specOf(id)?.screen;
  if(!spec)return null;
  const says=spec.f.filter(f=>SAYS[id]?.includes(f.k)),head={id,screen:id,title:spec.n,columns:[DATE,...says.map(f=>f.l),STATE],none:NONE};
  const r=await list(id).catch(():CaseAnswer=>({ok:false,error:"unavailable",status:0}));
  // A register this person may not read is no fault; one that failed is said.
  if(!r.ok||!Array.isArray(r.data))return !r.ok&&(r.status===403||r.status===401)?null:{...head,rows:null};
  const all=r.data as Record<string,unknown>[],mine=all.filter(x=>str(x.source_case)===key);
  if(!mine.length)return null;
  return {...head,cut:all.length>=FULL,rows:mine.map(x=>{const v=(x.fields??{}) as Record<string,unknown>;
   return {ref:short(x.id),cells:[facilityDayText(str(x.created_at)||str(x.updated_at)),...says.map(f=>f.t==="date"&&str(v[f.k])?facilityDayText(str(v[f.k])):answerWords(id,f.k,str(v[f.k]))),stateWords(id,str(x.status))]};})};
 }));
 return found.filter((x):x is RelatedList=>!!x);
}
/** A register whose record page also shows what followed it. */
export const withFollowers=(conn:Connector,screens:readonly string[],io:CaseIO):Connector=>({...conn,detail:async row=>{
 if((row.raw as {source?:unknown}|undefined)?.source!=="REGISTER")return conn.detail?conn.detail(row):{};
 const [d,related]=await Promise.all([conn.detail?conn.detail(row):{},followedBy(row.key,screens,io.list)]);
 return {...(d??{unread:HISTORY_UNREAD}),related};
}});
