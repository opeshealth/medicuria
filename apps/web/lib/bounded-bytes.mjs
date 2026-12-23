/**
 * Reads a request body of any kind and stops as soon as it is larger than allowed, so a very large upload never fills the memory of the web server.
 * The declared length is only a hint: a chunked request has none. For JSON text see bounded-body.ts.
 * @returns {Promise<{ok:true,bytes:Uint8Array}|{ok:false,status:400|413}>}
 */
export async function readBoundedBytes(request,maxBytes){
 if(!request.body)return {ok:true,bytes:new Uint8Array(0)};
 const reader=request.body.getReader(),chunks=[];let size=0;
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
 const bytes=new Uint8Array(size);let offset=0;
 for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 return {ok:true,bytes};
}
/** The fields of a sent form, read with the same limit. */
export async function readBoundedForm(request,maxBytes){
 const read=await readBoundedBytes(request,maxBytes);
 if(!read.ok)return read;
 try{return {ok:true,form:await new Response(read.bytes,{headers:{"Content-Type":request.headers.get("content-type")??""}}).formData()};}catch{return {ok:false,status:400};}
}
