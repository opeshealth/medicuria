/**
 * Commands on one stay, sent one after the other, that can be pressed again after a lost answer. The service knows a repeated command by its id AND
 * the revision it was first sent with; the same id with another revision is refused. So what was sent is remembered for as long as the form is open.
 */
export type SentCommands=Record<string,{revision:number;next?:number}>;
/** post: sends one command; status 0 when nothing answered, next the new revision of the stay when it was saved. */
export async function sendCommands<C extends {commandId:string}>(commands:readonly C[],revision:number,sent:SentCommands,
 post:(command:C,revision:number)=>Promise<{status:number;next?:number}>):Promise<number>{
 let now=revision;
 const refused=(s:number)=>s>=400&&s<500;
 for(const c of commands){
  const was=sent[c.commandId];
  if(was?.next!==undefined)continue; // saved by an earlier press
  const send=async(at:number):Promise<number>=>{
   sent[c.commandId]={revision:at};
   const r=await post(c,at);
   if(r.status===200&&Number.isSafeInteger(r.next)){sent[c.commandId]={revision:at,next:r.next};now=Math.max(now,r.next!);return 200;}
   return r.status===200?0:r.status;
  };
  // An unanswered command goes again exactly as it was; only when it had never arrived does it take the revision of now.
  let status=await send(was?was.revision:now);
  if(was&&was.revision!==now&&refused(status))status=await send(now);
  if(status!==200){if(refused(status))delete sent[c.commandId];return status;}
 }
 return 200;
}
