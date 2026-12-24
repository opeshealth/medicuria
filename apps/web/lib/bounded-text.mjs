/** The request body as text, or null when it is longer than maxBytes, broken or not UTF-8. Reading stops as soon as the limit is passed; the
 * stated length alone is not a limit. The same rule as bounded-body.ts, for the .mjs handlers that node tests load without the TypeScript build. */
export async function boundedText(request,maxBytes){
 const reader=request.body?.getReader();
 if(!reader)return "";
 const chunks=[];let size=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>maxBytes){await reader.cancel();return null;}
   chunks.push(value);
  }
 }catch{return null;}
 const all=new Uint8Array(size);let at=0;
 for(const c of chunks){all.set(c,at);at+=c.byteLength;}
 try{return new TextDecoder("utf-8",{fatal:true}).decode(all);}catch{return null;}
}
