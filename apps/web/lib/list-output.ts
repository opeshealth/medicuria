/** What every printed or exported list shares: the page of rows on the screen, the file and its name. Pure, so it is unit tested. */
export type ListTable={head:string[];rows:string[][]};

/** One page of a list, with the numbers that say which rows of how many it shows. */
export function pageOf<T>(all:T[],asked:number,size:number):{rows:T[];page:number;pages:number;from:number;to:number}{
 const pages=Math.max(1,Math.ceil(all.length/size)),page=Math.min(Math.max(0,asked),pages-1),rows=all.slice(page*size,(page+1)*size);
 return {rows,page,pages,from:rows.length?page*size+1:0,to:page*size+rows.length};
}

/** A file Excel opens with its accents. A cell that would run as a formula is kept as text; a plain negative number stays a number. */
export function csvOf(head:string[],rows:string[][],separator:","|";"):string{
 const cell=(v:string)=>'"'+(/^\s*[=+\-@\t\r]/.test(v)&&!/^-\d+(?:[.,]\d+)?$/.test(v)?"'"+v:v).replace(/"/g,'""')+'"';
 return "\uFEFF"+[head,...rows].map(r=>r.map(cell).join(separator)).join("\r\n");
}
/** Excel splits a French file at the semicolon and an English one at the comma. */
export const separatorFor=(lang:"en"|"fr"):","|";"=>lang==="fr"?";":",";

/** An amount in the currency's smallest unit: in words for paper, a plain number for the file. */
export function amountOf(minor:number,currency:string,lang:"en"|"fr"="en"):{text:string;amount:string;currency:string}{
 let dp=0;try{dp=new Intl.NumberFormat("en",{style:"currency",currency}).resolvedOptions().maximumFractionDigits??0;}catch{dp=0;}
 const n=minor/10**dp;
 return {text:n.toLocaleString(lang==="fr"?"fr-FR":"en-GB",{minimumFractionDigits:dp,maximumFractionDigits:dp})+(currency?" "+currency:""),amount:n.toFixed(dp),currency};
}
