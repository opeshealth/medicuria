/**
 * A record reference carried from one page to the next (a patient, an appointment), held in the memory of this page load only: never in browser
 * storage, never in the address. It is forgotten when the person signs out or another person signs in (medicuria:session-reset),
 * and with a reload. `oldKey` is the place in browser storage where an earlier version kept it: whatever is still there is removed unread.
 */
export function sessionMemory<T>(oldKey:string):{read:()=>T|null;keep:(value:T)=>void}{
 let kept:T|null=null;
 if(typeof window!=="undefined"){
  try{window.sessionStorage.removeItem(oldKey);}catch{/* storage unavailable: nothing was kept there */}
  window.addEventListener("medicuria:session-reset",()=>{kept=null;});
 }
 return {read:()=>kept,keep:value=>{kept=value;}};
}
