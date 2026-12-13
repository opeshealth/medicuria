/** Amount in French words for receipts ("Arrêté à la somme de ..."), copied from the drawing's words() (1-cashier-billing-finance.html). */
export function frenchWords(n:number):string{
 n=Math.floor(Math.abs(n));
 const u=["zéro","un","deux","trois","quatre","cinq","six","sept","huit","neuf","dix","onze","douze","treize","quatorze","quinze","seize","dix-sept","dix-huit","dix-neuf"],t=["","","vingt","trente","quarante","cinquante","soixante"];
 const h=(n:number,end:boolean):string=>{if(n<20)return u[n];if(n<70){const d=n/10|0,r=n%10;return t[d]+(r?(r===1?" et un":"-"+u[r]):"");}
  if(n<80)return "soixante"+(n===71?" et onze":"-"+u[n-60]);if(n<100)return "quatre-vingt"+(n===80?(end?"s":""):"-"+u[n-80]);
  const c=n/100|0,r=n%100;return (c>1?u[c]+" ":"")+"cent"+(c>1&&!r&&end?"s":"")+(r?" "+h(r,end):"");};
 if(n>=1e6){const m=n/1e6|0;return h(m,true)+" million"+(m>1?"s":"")+(n%1e6?" "+frenchWords(n%1e6):"");}
 if(n>=1000){const k=n/1000|0;return (k>1?h(k,false)+" ":"")+"mille"+(n%1000?" "+h(n%1000,true):"");}
 return h(n,true);
}
