/** What a bed on a ward board can be used for. */
export type BedKind="occupied"|"out"|"reserved"|"cleaning"|"free";
/**
 * The state shown for one bed. A patient in the bed is always shown. A bed that is not in service is never free, also when it is clean:
 * the bed service refuses an admission to it.
 */
export function bedKind(b:{status:string;assignmentId:string|null;reserved:boolean;evs:string|null}):BedKind{
 if(b.assignmentId)return "occupied";
 if(b.status!=="IN_SERVICE"&&b.status!=="RESERVED")return "out";
 if(b.reserved)return "reserved";
 return b.evs==="DIRTY"||b.evs==="IN_PROGRESS"?"cleaning":"free";
}
