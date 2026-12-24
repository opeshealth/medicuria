// Whether the hospital classified a medicine as controlled.
// Types only: the code and the reasons are in medicine-control.mjs; a change there is made here too.
type Row=Record<string,unknown>;
export type ControlState="controlled"|"not"|"none";
export type Control={state:ControlState;/** A proposal waits for another person. */waiting:boolean;body:Row|null;/** The key a new proposal is saved under. */key:string};
export function controlOf(rules:Row[],medicine:{id:string;code:string},shared?:boolean):Control;
export function controlBody(f:{controlled:boolean|null;maxQty:string;unit:string;witness?:boolean}):Row|null;
