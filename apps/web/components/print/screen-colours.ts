/**
 * The colours a hospital picked (Control panel > Documents > Printing > Colours) on the screens: the same stored values as on paper (print-colours.ts), written
 * into the tokens of app/globals.css. A standard shade writes nothing, so a hospital that picked nothing keeps the style sheet exactly as it is.
 * Placed on every signed-in page by components/app-shell/ScreenColours.tsx.
 */
import {COLOUR_NAMES,contrast,SHADES,STANDARD_COLOURS,type ColourName,type PaperColours} from "./print-colours.ts";

const channels=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
/** `part` of b in a: 0 is a, 1 is b. */
const mix=(a:string,b:string,part:number)=>{const y=channels(b);return "#"+channels(a).map((v,i)=>Math.round(v+(y[i]-v)*part).toString(16).padStart(2,"0")).join("").toUpperCase();};
/** The least contrast of words on their ground (WCAG 2.2 AA). A standard of reading, not a hospital choice. */
export const READABLE=4.5;
const WHITE="#FFFFFF",BLACK="#000000";
/** What words in these colours stand on: the light page, card and quiet band; in the dark theme the page, card, quiet band and a row under the pointer. */
const LIGHT=[WHITE,"#F7F5F0","#F3F5F7"],DARK=["#0B1220","#131E30","#1A273D","#1E2E48"];
/** Words in this colour can be read on their own pale ground and on every light ground, and white can be read on it. */
export const canBeRead=(ink:string,pale:string):boolean=>[pale,...LIGHT].every(ground=>contrast(ink,ground)>=READABLE);

/** The first name of the tokens of each meaning: in the light list, and in the dark theme. */
const TOKEN:Record<Exclude<ColourName,"colourMain">,readonly [light:string,dark:string]>={
 colourCritical:["--light-danger","--danger"],colourUrgent:["--light-urgent","--urgent"],colourAttention:["--light-warning","--warning"],colourDone:["--light-success","--success"],
 colourInfo:["--light-info","--info"],colourOff:["--light-off","--neutral"],colourNegative:["--light-negative","--negative"],
};
type Vars=Record<string,string>;
/** The main colour: the sidebar, headings and buttons, with the shades that belong to it (row under the pointer, chosen page, small headings of the menu). */
function mainColour(ink:string):{light:Vars;bright:Vars;dark:Vars}{
 const chosen=mix(ink,WHITE,.16);
 return {light:{"--light-navy":ink},
  bright:{"--action":ink,"--action-hover":mix(ink,WHITE,.1),"--action-pressed":mix(ink,BLACK,.2),"--navy-hover-drawn":mix(ink,WHITE,.1),"--nav-hover":mix(ink,WHITE,.1),"--nav-selected":chosen,"--nav-selected-bg":chosen,
   "--nav-section-rule":mix(ink,WHITE,.35),"--nav-section-text":mix(ink,WHITE,.75),"--sidebar-muted":mix(ink,WHITE,.8)},
  dark:{"--navy":mix(ink,WHITE,.85)}};
}
/** `light`: the light list, read in both themes. `bright`: only while the dark theme is off. `dark`: the dark theme, lighter shades of the same colour. */
export function screenVars(c:PaperColours):{light:Vars;bright:Vars;dark:Vars}{
 const out={light:{} as Vars,bright:{} as Vars,dark:{} as Vars};
 for(const n of COLOUR_NAMES){
  const shade=SHADES[c[n]];
  // Too pale for its words, or unknown: this meaning keeps its standard colour.
  if(c[n]===STANDARD_COLOURS[n]||!shade||!canBeRead(shade[0],shade[1]))continue;
  const [ink,pale]=shade;
  if(n==="colourMain"){const m=mainColour(ink);Object.assign(out.light,m.light);Object.assign(out.bright,m.bright);Object.assign(out.dark,m.dark);continue;}
  const [light,dark]=TOKEN[n],ground=mix("#131E30",ink,.25);
  let bright:string=ink;for(let i=1;i<=20&&![ground,...DARK].every(g=>contrast(bright,g)>=READABLE);i++)bright=mix(ink,WHITE,i/20);
  out.light[light]=ink;out.dark[dark+(n==="colourOff"?"-fg":"")]=bright;
  if(n==="colourNegative")continue;
  Object.assign(out.light,{[light+"-bg"]:pale,[light+"-border"]:mix(ink,WHITE,.45)});Object.assign(out.dark,{[dark+"-bg"]:ground,[dark+"-border"]:mix("#131E30",ink,.7)});
  if(n==="colourCritical"||n==="colourUrgent"){out.light[light+"-hover"]=mix(ink,BLACK,.2);out.dark[dark+"-hover"]=mix(bright,WHITE,.3);}
  if(n==="colourOff")out.bright["--ds-pill-fg"]=ink;
 }
 return out;
}
/** The style sheet of the picks; empty when every colour is the standard one. Only values of the closed list above are ever written in it. */
export function screenCss(c:PaperColours):string{
 const rule=(selector:string,vars:Vars)=>Object.keys(vars).length?selector+"{"+Object.entries(vars).map(([k,v])=>k+":"+v).join(";")+"}":"";
 const {light,bright,dark}=screenVars(c),night=rule(':root[data-medicuria-theme="dark"]',dark);
 return rule(":root:root",light)+rule(':root:not([data-medicuria-theme="dark"])',bright)+(night&&"@media screen{"+night+"}");
}
