export type AgainForm={entry:string;version:string;formulation:string;priority:string;dose:string;unitSystem:string;unitCode:string;routeSystem:string;routeCode:string;freqSystem:string;freqCode:string;asNeeded:boolean;
 duration:string;durationSystem:string;durationUnit:string;qty:string;qtySystem:string;qtyUnit:string;indication:string;notes:string;takeHome:boolean};
export function prescribeAgain(order:unknown,approved:unknown):{found:boolean;form:AgainForm};
