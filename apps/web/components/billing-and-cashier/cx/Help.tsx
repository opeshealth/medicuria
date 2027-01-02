"use client";
/** Help, as drawn (PAGES["Help"]): the page head and one card of the six common tasks and how to do them, the same for the three jobs. */
import {CircleHelp} from "lucide-react";
import {Card,Head,Line,Page} from "./Kit";
import {useW} from "./words";

const ROWS:[string,string][]=[["Take a payment","Cashier desk → choose the patient → Take payment"],["Wrong receipt","Receipts & refunds → choose it → Ask for a refund"],
 ["Refund","Ask → supervisor approves → Pay back"],["End of day","My shift → Count and close"],["Emergency","Treatment first. Collect or record credit afterwards."],
 ["No connection","Cash only, on numbered paper receipts. When the connection returns, take each payment again here and keep the paper receipt with the shift papers."]];
export function Help(){
 const w=useW();
 return <Page><Head icon={<CircleHelp/>} title={w("Help")} sub={w("How to do the common tasks")}/><Card>{ROWS.map(([a,b])=><Line key={a} a={w(a)} b={w(b)}/>)}</Card></Page>;
}
