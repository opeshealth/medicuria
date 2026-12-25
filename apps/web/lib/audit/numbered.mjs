/** Choices of a list that read the same ("Name not available") get a number, so that they can be told apart; the others stay as they are.
 * @param {ReadonlyArray<readonly [string,string]>} choices value and words
 * @returns {Array<[string,string]>} */
export function numbered(choices){
 const all=new Map(),seen=new Map();
 for(const [,words] of choices)all.set(words,(all.get(words)??0)+1);
 return choices.map(([value,words])=>{
  if(all.get(words)===1)return [value,words];
  const n=(seen.get(words)??0)+1;seen.set(words,n);
  return [value,words+" ("+n+")"];
 });
}
