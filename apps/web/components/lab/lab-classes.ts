/** Class names of the laboratory drawing (6-laboratory.html) used by all laboratory screens and the laboratory home. Style names only. */
import over from "./lab-drawn-overrides.module.css";

export const drawnOverrides=over;

/** The laboratory drawing's own class names (6-laboratory.theme.css, scoped by Dw6), by the name the screens use. Names the drawing has no rule for
 *  (inline forms, the white table box, the quiet empty line, the side panel) come from the overrides module, imported after the drawing's sheet.
 *  `alias` points a screen's name at a differently named override class. */
function make(drawn:Record<string,string>,alias:Record<string,string>={}){
 return new Proxy({} as Record<string,string>,{get:(_,k)=>typeof k==="string"?[...new Set([drawn[k],(over as Record<string,string>)[alias[k]??k]].filter(Boolean))].join(" "):""});
}

/** The page parts: bars, chips, rows, tiles, pills, tables, notes and the inline forms. */
export const pages=make({chip:"chip",chipPrimary:"p",bar:"bar",row:"row",tiles:"tiles",tile:"tile",pill:"pill",ok:"ok",warn:"warn",bad:"bad",info:"info",red:"red",w:"w",m:"m",input:"in",table:"rows",page:""},{page:"pg",box:"tableBox"});

/** The flow screens' parts: the page title line, the six steps, the side panel and its fields. */
export const f=make({in:"in",m:"m",f:"f",av:"av",sub:"sub",steps:"steps",now:"now",done:"done",new:"new",wr:"r",wy:"y",wk:"k"},{box:"panelBox"});
