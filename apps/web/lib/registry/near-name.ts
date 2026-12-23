/** A name as its words in one order, without case or accents: "MBARGA Éric" and "Eric Mbarga" are the same name. */
export const nameWords=(s:string):string=>s.normalize("NFKD").replace(/\p{M}+/gu,"").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(" ");
/** Two names that differ by one letter in a word ("Mbarga" and "Mbargo"), or where one leaves out a middle name (two words at least agree): shown as a possible match, never decided by the screen. */
export function nearName(a:string,b:string):boolean{
 const x=nameWords(a).split(" "),y=nameWords(b).split(" ");
 const [few,many]=x.length<=y.length?[x,y]:[y,x];
 if(few.length<2&&many.length>1)return false;
 const one=(p:string,q:string)=>{if(p===q)return true;if(Math.min(p.length,q.length)<4||Math.abs(p.length-q.length)>1)return false;
  let i=0;while(i<p.length&&p[i]===q[i])i++;return p.slice(i+1)===q.slice(i+1)||p.slice(i+1)===q.slice(i)||p.slice(i)===q.slice(i+1);};
 const left=[...many];
 return few.every(w=>{const i=left.findIndex(z=>one(w,z));if(i<0)return false;left.splice(i,1);return true;});
}
