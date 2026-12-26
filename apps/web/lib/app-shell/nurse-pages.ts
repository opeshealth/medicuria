/**
 * The registered screens a nurse opens: those of the drawn nurse menu (role-nav.json drawn.R06), Help, Not found and the profile. The page refuses
 * every other screen for her, and a button asks here first, so that it never leads to "That page is not part of your role".
 */
type Item={ids?:string[]};
type Nav={drawn?:Record<string,unknown>};
export function nurseScreens(nav:unknown):ReadonlySet<string>{
 const menu=(nav as Nav).drawn?.R06 as {sections?:{items?:Item[]}[];after?:Item[]}|undefined;
 return new Set(["G-S11","G-S12","G-S06",...(menu?.sections??[]).flatMap(x=>(x.items??[]).flatMap(i=>i.ids??[])),...(menu?.after??[]).flatMap(i=>i.ids??[])]);
}
/** The nurse's own page of the patients in a bed: it shows her ward's patients and its free beds, where other jobs have the bed board. */
export const NURSE_INPATIENTS="/workforce/nurse?view=my-patients";
