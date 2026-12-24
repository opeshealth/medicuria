/**
 * Joins the first page, read again by the timer, with the pages a person added with "Show more". Such a list used to stop reading itself, so new
 * arrivals never appeared on it.
 */
/**
 * @template T
 * @param {T[]} fresh the first page as it is now
 * @param {T[]} shown every row on the screen, in the same order
 * @param {number} size rows of a full page
 * @param {(row:T)=>string} id
 * @returns {{rows:T[],joined:boolean}} joined: older pages were kept, so the place where "Show more" goes on stays as it was
 */
export function joinFirstPage(fresh,shown,size,id){
 // A page that is not full is the whole list.
 if(shown.length<=size||fresh.length<size)return {rows:fresh,joined:false};
 const now=new Set(fresh.map(id));
 let last=-1;
 shown.forEach((row,i)=>{if(now.has(id(row)))last=i;});
 // Rows above the last one that is still on the first page have left the list; those below it belong to the older pages. Nothing in common: the
 // list moved by more than a page, and joining would hide a gap.
 return last<0?{rows:fresh,joined:false}:{rows:[...fresh,...shown.slice(last+1)],joined:true};
}
