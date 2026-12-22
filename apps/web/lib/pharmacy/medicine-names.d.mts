export type MedicineListState="reading"|"ready"|"failed"|"refused";
export function medicineLabel(names:Record<string,string>|null|undefined,code:unknown,state:MedicineListState,lang:"en"|"fr"):string;
