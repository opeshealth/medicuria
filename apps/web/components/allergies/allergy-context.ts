/** Patient or allergy chosen on one M07 screen, handed to the next M07 screen in memory only: never in a URL or browser storage, and read once. */
export type AllergyContext={patient?:string;allergy?:string};
let pending:AllergyContext|null=null;
export function setAllergyContext(value:AllergyContext){pending=value;}
export function takeAllergyContext():AllergyContext|null{const value=pending;pending=null;return value;}
