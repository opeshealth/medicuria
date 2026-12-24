/**
 * Streaming, byte-bounded request body reader for BFF proxy routes (ASVS 13.2.6 / CWE-400, CWE-176).
 * A Content-Length hint alone is not a bound: chunked requests carry none. The stream is cancelled
 * as soon as the limit is crossed, and malformed UTF-8 is refused instead of being replaced.
 */
export type BoundedBody={ok:true;text:string}|{ok:false;status:400|413};
/**
 * Reads a request body as UTF-8 text and stops as soon as it passes the limit (413), whatever length the request states. Unreadable is
 * 400.
 */
export async function readBoundedBody(request:Request,maxBytes:number):Promise<BoundedBody>{
 const stream=request.body;
 if(!stream)return {ok:true,text:""};
 const reader=stream.getReader();
 const chunks:Uint8Array[]=[];
 let size=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>maxBytes){await reader.cancel();return {ok:false,status:413};}
   chunks.push(value);
  }
 }catch{return {ok:false,status:400};}
 finally{reader.releaseLock();}
 const all=new Uint8Array(size);
 let offset=0;
 for(const c of chunks){all.set(c,offset);offset+=c.byteLength;}
 try{return {ok:true,text:new TextDecoder("utf-8",{fatal:true}).decode(all)};}
 catch{return {ok:false,status:400};}
}
