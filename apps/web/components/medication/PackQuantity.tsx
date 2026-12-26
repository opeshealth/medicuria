"use client";
/**
 * Under the quantity of a prescription: what the number means in packs, in full-size letters, and one button for a doctor who counted tablets.
 * The number changes only when the button is pressed. Shown for a medicine sold in a pack of several, while the unit is the one the pharmacy counts.
 */
import {useState} from "react";
import {PencilLine} from "lucide-react";
import {otherUnitAsked,quantityInPacks,singlesAsPacks} from "../../lib/pharmacy/selling-unit.mjs";
export function PackQuantity({id,quantity,unit,formulation,lang,onChange}:{id:string;quantity:string;unit:string;formulation:string;lang:"en"|"fr";onChange:(quantity:string)=>void}){
 // The number the button wrote is already in packs: it is not proposed to be divided a second time.
 const [written,setWritten]=useState("");
 const other=otherUnitAsked(unit,formulation,lang),words=other?"":quantityInPacks(quantity,formulation,lang);
 const mine=written===formulation+"|"+quantity.trim(),singles=other||mine?null:singlesAsPacks(quantity,formulation,lang);
 return <div data-pack-quantity="" style={{gridColumn:"1 / -1",minWidth:0,display:"grid",gap:"var(--space-2)",justifyItems:"start"}}>
  <p id={id} role="status" style={{margin:0,color:"var(--text)",fontSize:"var(--type-body)",fontWeight:"var(--weight-title)",overflowWrap:"anywhere"}}>{other||words}</p>
  {singles&&<button type="button" className="button-secondary" style={{whiteSpace:"normal",textAlign:"start"}} onClick={()=>{setWritten(formulation+"|"+singles.packs);onChange(singles.packs);}}><PencilLine size={18} aria-hidden="true"/>{singles.words}</button>}
 </div>;
}
