// What one unit of a dispensed quantity is: a tablet, a bottle, a box.
// Types only: the code and the reasons are in selling-unit.mjs; a change there is made here too.
export function sellingUnit(formulation:unknown):{container:string;size:number;perBox:boolean}|null;
export function sellingUnitLabel(formulation:unknown,lang:string):string;
export function quantityInPacks(quantity:unknown,formulation:unknown,lang:string):string;
export function packFieldLabel(formulation:unknown,lang:string):string;
export function singlesAsPacks(quantity:unknown,formulation:unknown,lang:string):{packs:string;words:string}|null;
export const PACK_UNIT:string;
export function otherUnitAsked(unit:unknown,formulation:unknown,lang:string):string;
export function withSellingUnit(name:unknown,formulation:unknown,lang:string):string;
