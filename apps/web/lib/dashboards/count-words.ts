/** A figure that stands in the singular: 1 in English, 0 and 1 in French. */
export const oneOnly=(n:number,lang:string)=>n===1||(lang==="fr"&&n===0);
/** "1 on-duty alert waiting", "3 on-duty alerts waiting": the figure and its words (keys u_ and u1_ of the nurse's and the triage texts). More than one is always the plural. */
export function countWords(t:Readonly<Record<string,string>>,f:{key:string;count?:number;more?:boolean}):string{
 const words=(f.count===1&&!f.more&&t["u1_"+f.key])||t["u_"+f.key]||"";
 return (f.more?t.more:"")+f.count+" "+words.charAt(0).toLocaleLowerCase()+words.slice(1);
}
/** The words of one figure that may be unread ("—"): `words` is [one, several]. */
export const unitWords=(shown:string,words:readonly [string,string],lang:string)=>shown+" "+words[oneOnly(Number(shown),lang)?0:1];
