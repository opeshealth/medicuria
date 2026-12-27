import type {Field,RegScreen} from "./types";
/** What the hospital itself offers in a list of a register (its own blood products): given by the connector with the rows, by field. */
export type Offered=Record<string,NonNullable<Field["o"]>>;
/** The screen with the hospital's list in place of the drawn one. The drawn words stay known, so an older record is still read in words. */
export function withOffered(screen:RegScreen,ctx:unknown):RegScreen{
 const own=(ctx as {offered?:Offered}|null|undefined)?.offered;
 return own?{...screen,f:screen.f.map(f=>own[f.k]?.length?{...f,o:own[f.k],drawn:f.o}:f)}:screen;
}
