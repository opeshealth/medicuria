/**
 * The daily laboratory register: one line for each validated value of the requests whose report was released on one hospital day. Pure, so it is unit
 * tested. It is built from two reads the laboratory already holds: the validated requests (GET orders/status/VERIFIED, the newest REGISTER_ORDER_LIMIT)
 * and the results of each of them (GET orders/{id}/results). Nothing is worked out here beyond choosing the day and the values in force.
 */
type Row=Record<string,unknown>;
const s=(v:unknown)=>v==null?"":String(v);
const rows=(v:unknown):Row[]=>Array.isArray(v)?v as Row[]:[];

/** The most requests the list read returns. A read that is full may have left older requests out: the paper then says so. */
export const REGISTER_ORDER_LIMIT=500;
/** One line of the register: the request and one of its validated values. */
export type RegisterLine={order:Row;result:Row};

/** The day a register is kept by: the day the report was released, or the day the laboratory received the first sample. */
export type RegisterDay="released"|"received";
/** The moment of a request the register goes by (list read: releasedAt, firstReceivedAt). */
export const registerMoment=(order:Row,by:RegisterDay="released"):string=>s(by==="received"?order.firstReceivedAt:order.releasedAt);
/**
 * The requests of `day` (YYYY-MM-DD of the hospital): those whose first report was released that day, or, by day of reception, those whose first
 * sample the laboratory received that day. In the order of that moment. dayOf: the hospital day of a moment, null when unknown.
 */
export function ordersOfDay(orders:unknown,day:string,dayOf:(moment:string)=>string|null,by:RegisterDay="released"):Row[]{
 return rows(orders).filter(o=>registerMoment(o,by)&&dayOf(registerMoment(o,by))===day)
  .sort((a,b)=>registerMoment(a,by).localeCompare(registerMoment(b,by))||s(a.orderId).localeCompare(s(b.orderId)));
}
/**
 * The lines of the register. Only a value in force is written (status VERIFIED): a value that was replaced or withdrawn is not, and a value still
 * waiting for validation is not a result yet. unread: the requests whose results could not be read, which the paper names instead of leaving them out silently.
 */
export function registerLines(orders:Row[],resultsOf:Record<string,Row[]|null|undefined>):{lines:RegisterLine[];unread:Row[]}{
 const lines:RegisterLine[]=[],unread:Row[]=[];
 for(const order of orders){
  const results=resultsOf[s(order.orderId)];
  if(!Array.isArray(results)){unread.push(order);continue;}
  for(const result of results)if(result.status==="VERIFIED")lines.push({order,result});
 }
 return {lines,unread};
}
/** The laboratory numbers of a request, as the list read gives them. */
export const labNumbers=(order:Row):string=>(Array.isArray(order.accessionNos)?order.accessionNos.map(s).filter(Boolean):[]).join(", ");
