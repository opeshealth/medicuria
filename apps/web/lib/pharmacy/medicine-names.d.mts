// The name a pharmacy row shows for its medicine.
// Types only: the code and the reasons are in medicine-names.mjs; a change there is made here too.
export type MedicineListState="reading"|"ready"|"failed"|"refused";
export function medicineLabel(names:Record<string,string>|null|undefined,code:unknown,state:MedicineListState,lang:"en"|"fr"):string;
