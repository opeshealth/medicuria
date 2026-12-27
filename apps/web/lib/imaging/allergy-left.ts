/**
 * PATIENT SAFETY: the allergies told at a scan that did NOT reach the allergy record. They are kept for this tab and not by one page, so a person who
 * opens another page before the save answers still reads the warning. Held in memory only, and forgotten when another person signs in.
 */
export type AllergyLeft={patientId:string;what:string[]};
type Page={addEventListener:(type:string,on:(event:Event)=>void)=>void};
export function allergiesLeft(page?:Page,resetEvent="medicuria:session-reset",samePerson:(event:Event)=>boolean=()=>false){
 let left:readonly AllergyLeft[]=[],waiting=0,turn=0;const readers=new Set<()=>void>();
 const set=(next:readonly AllergyLeft[])=>{left=next;for(const f of readers)f();};
 // Closing or reloading the tab would lose a save without an answer, or a warning nobody has dealt with: the browser asks first.
 page?.addEventListener("beforeunload",event=>{if(waiting||left.length)event.preventDefault();});
 page?.addEventListener(resetEvent,event=>{if(samePerson(event))return;turn++;waiting=0;set([]);});
 return {
  /** `missing` answers with the substances that are not on the record; `ask` are those only a person can add. */
  async follow(patientId:string,missing:Promise<string[]>,ask:readonly string[],all:readonly string[]){
   const mine=turn;let what:string[];waiting++;
   // A save that ends without an answer is not known to be on the record.
   try{what=[...await missing,...ask];}catch{what=[...all,...ask];}
   if(mine!==turn)return;
   waiting--;if(what.length)set([...left,{patientId,what}]);
  },
  close(one:AllergyLeft){set(left.filter(x=>x!==one));},
  read:()=>left,
  watch(f:()=>void){readers.add(f);return()=>{readers.delete(f);};},
 };
}
