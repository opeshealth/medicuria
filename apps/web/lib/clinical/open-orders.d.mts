// Orders still open when a discharge is signed. A read that failed is never "nothing open".
// Types only: the code and the reasons are in open-orders.mjs; a change there is made here too.
export type OpenOrder={kind:"lab"|"imaging"|"medication";orderId:string;state:string;display:string;orderedAt?:string;thisVisit?:boolean};
export type OpenOrdersRead={items:OpenOrder[];truncated:boolean;unavailable:{kind:string;reason:string}[]};
export function parseOpenOrders(body:unknown,patient:string,encounter:string):OpenOrdersRead|null;
export function openOrderLines(open:OpenOrdersRead,lang:"en"|"fr"):{lines:{key:string;text:string}[];gaps:string[];none:boolean};
