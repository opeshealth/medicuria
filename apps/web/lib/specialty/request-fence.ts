/** Abort plus a generation check: transports may finish after cancellation. */
export class RequestFence {
 private generation=0;
 private controller:AbortController|null=null;
 begin(){
  this.cancel();const generation=this.generation,controller=new AbortController();this.controller=controller;
  return {signal:controller.signal,current:()=>!controller.signal.aborted&&this.generation===generation};
 }
 cancel(){this.generation++;this.controller?.abort();this.controller=null;}
}
