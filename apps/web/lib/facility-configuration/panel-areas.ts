/** The areas of the control panel that other pages link to, in plain words: an address a person can see carries no module code. */
const PANEL_AREAS:Record<string,string>={pharmacy:"M13","blood-bank":"M15"};
/** The area an address names. A code from an older saved link still opens its area. */
export const panelArea=(asked:string|null):string|null=>asked!==null&&Object.hasOwn(PANEL_AREAS,asked)?PANEL_AREAS[asked]:asked;
