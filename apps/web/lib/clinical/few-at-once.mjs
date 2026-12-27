/**
 * Runs jobs a few at a time, in the order they were asked. A list of thirty patients that reads seven measures for each asked the service two hundred
 * questions in the same second, and the page's other reads failed. A job that fails gives its place to the next one.
 */
export function fewAtOnce(most){
 let running=0;const waiting=[];
 return async job=>{
  if(running>=most)await new Promise(go=>waiting.push(go));else running++;
  try{return await job();}
  finally{const next=waiting.shift();if(next)next();else running--;}
 };
}
