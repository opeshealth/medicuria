/**
 * Whether a base64 PNG can have a transparent background: an alpha channel (colour type 4 or 6) or a transparency table (tRNS) before the
 * picture data. Only such a seal can be shown in white on a dark panel; one with a solid background would become a white block.
 */
export function transparentPng(base64){
 if(typeof base64!=="string"||!base64)return false;
 let bytes;
 try{bytes=atob(base64);}catch{return false;}
 const at=i=>bytes.charCodeAt(i),word=i=>((at(i)<<24)|(at(i+1)<<16)|(at(i+2)<<8)|at(i+3))>>>0;
 if(bytes.length<33||bytes.slice(1,4)!=="PNG")return false;
 if(at(25)===4||at(25)===6)return true;
 for(let i=8;i+12<=bytes.length;i+=12+word(i)){
  const kind=bytes.slice(i+4,i+8);
  if(kind==="tRNS")return true;
  if(kind==="IDAT"||kind==="IEND")return false;
 }
 return false;
}
