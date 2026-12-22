/**
 * A GET that got no answer (status 0: network, time limit) or an unavailable service (502, 503, 504) is asked once more after a short wait.
 * Reads only: never use it for a command. A refusal (401, 403, 404) is an answer and is not asked again. `stopped` says the page was left.
 */
export async function readTwice(read,{wait=800,stopped=()=>false}={}){
 const first=await read();
 if(![0,502,503,504].includes(first.status)||stopped())return first;
 await new Promise(resolve=>setTimeout(resolve,wait));
 return stopped()?first:read();
}
