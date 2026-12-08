/** One selection per navigation, retained only in the current page. The receiver reads the record under its own permissions. */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Selection={kind:"order"|"dispense";id:string;expires:number};
let pending:Selection|null=null;
function put(kind:Selection["kind"],value:unknown){
 pending=typeof value==="string"&&UUID.test(value)?{kind,id:value.toLowerCase(),expires:Date.now()+120000}:null;
}
function take(kind:Selection["kind"]){
 const selection=pending;
 if(!selection||selection.kind!==kind)return "";
 pending=null;
 return selection.expires>=Date.now()?selection.id:"";
}
export function clearPharmacySelection(){pending=null;}
export function stashOrder(row:{orderRef?:unknown}){put("order",row.orderRef);}
export function takeOrder(){return take("order");}
export function stashDispense(id:unknown){put("dispense",id);}
export function takeDispense(){return take("dispense");}
