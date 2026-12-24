// Says over HTTP whether a token renewer still does its work: 200 while a full renewal is recent, 503 when the tokens are about to end. The health
// check of the container and the server watch (backup/server-health.yml) read it; before, only the log of the container knew.
import {createServer} from "node:http";
/** A token lives 15 minutes and its grant 10; at 9 minutes without a new one a person still has time. */
export const LIMIT_MS=9*60_000;
export function workerHealth(port=process.env.MEDICURIA_WORKER_HEALTH_PORT,now=Date.now){
 let last=now();
 const alive=()=>now()-last<=LIMIT_MS;
 const server=port===undefined||port===""?null:createServer((q,r)=>{r.writeHead(alive()?200:503).end();}).listen(Number(port));
 return {renewed(){last=now();},alive,server};
}
