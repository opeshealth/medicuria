/** One-use task context; UUIDs only, held in this page runtime, never clinical text or browser storage. */
export type LabTask="M11-S01"|"M11-S02"|"M11-S03"|"M11-S04"|"M11-S05"|"M11-S06"|"M11-S07"|"M11-S08"|"M11-S09";
export type LabContext={order:string;specimen?:string};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
let pending:{target:LabTask;context:LabContext;expires:number}|null=null;
export function handoffLabTask(target:LabTask,context:LabContext,now=Date.now()):boolean{
 if(!UUID.test(context.order)||context.specimen!==undefined&&!UUID.test(context.specimen)){pending=null;return false;}
 pending={target,context:{order:context.order.toLowerCase(),...(context.specimen?{specimen:context.specimen.toLowerCase()}:{})},expires:now+120000};return true;
}
export function takeLabTask(target:LabTask,now=Date.now()):LabContext|null{
 if(!pending)return null;
 if(pending.expires<now){pending=null;return null;}
 if(pending.target!==target)return null;
 const context=pending.context;pending=null;return {...context};
}
export function clearLabTask():void{pending=null;}
