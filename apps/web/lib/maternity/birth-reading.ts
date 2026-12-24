/** What a birth and its newborn record say now: the details after a correction, and whether the mother still needs a look. */
type Sex="F"|"M";
type Details={bornAt:string;sex:Sex;weightGrams:number};
/** The details that stand: as corrected or confirmed, else as first written. */
export function newbornDetails(n:Details&{confirmedBornAt?:string|null;confirmedSex?:Sex|null;confirmedWeightGrams?:number|null}):Details{
 return {bornAt:n.confirmedBornAt??n.bornAt,sex:n.confirmedSex??n.sex,weightGrams:n.confirmedWeightGrams??n.weightGrams};
}
/** The weeks after a birth in which a mother is followed: six, the usual definition of the postnatal period. */
const POSTNATAL_MS=42*86_400_000;
/** The last measured check decides, because an alert at the birth is over once a later check is normal; without a check, the birth itself does. */
export function motherNeedsLook(b:{bornAt:string;motherAlert?:boolean|null;lastCheckAt?:string|null;lastCheckAlert?:boolean|null},now:number):boolean{
 if(now-Date.parse(b.bornAt)>POSTNATAL_MS)return false;
 return Boolean(b.lastCheckAt?b.lastCheckAlert:b.motherAlert);
}
