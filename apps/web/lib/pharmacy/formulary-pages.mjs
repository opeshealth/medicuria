/**
 * Reads the whole medicines list. The first page gives the total, the other pages are then read four at a time: a hospital list has many pages and one
 * after another kept the medicine names away for many seconds. A page that cannot be read does not lose the names of the others; `complete` says so.
 * `readPage(page)` gives {items,total?} or null.
 */
export async function readAllPages(readPage,{size=100,maxPages=50,atOnce=4}={}){
 const first=await readPage(0);
 if(!first||!Array.isArray(first.items))return {items:[],complete:false};
 const pages=[first.items];
 if(typeof first.total!=="number"){
  // An older service without a total: page by page until a short page.
  let complete=first.items.length<size;
  for(let page=1;page<maxPages&&!complete;page++){
   const next=await readPage(page);
   if(!next||!Array.isArray(next.items))break;
   pages.push(next.items);complete=next.items.length<size;
  }
  return {items:pages.flat(),complete};
 }
 const wanted=Math.ceil(first.total/size),last=Math.min(maxPages,wanted);
 let next=1,complete=wanted<=maxPages;
 const work=async()=>{while(next<last){
  const page=next++,got=await readPage(page);
  if(got&&Array.isArray(got.items))pages[page]=got.items;else complete=false;
 }};
 await Promise.all(Array.from({length:atOnce},work));
 return {items:pages.filter(Boolean).flat(),complete};
}
