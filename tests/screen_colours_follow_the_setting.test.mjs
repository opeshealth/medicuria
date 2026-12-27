// The colours a hospital picks for its papers colour its screens too, from the one stored value (owner, 27 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CHOICES,COLOUR_NAMES,contrast,SHADES,STANDARD_COLOURS} from "../apps/web/components/print/print-colours.ts";
import {canBeRead,READABLE,screenCss,screenVars} from "../apps/web/components/print/screen-colours.ts";

const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const globals=read("app/globals.css");
const token=n=>new RegExp(n+":(#[0-9A-F]{6})[;}]").exec(globals)?.[1];
const LIGHT={colourMain:"--light-navy",colourCritical:"--light-danger",colourUrgent:"--light-urgent",colourAttention:"--light-warning",colourDone:"--light-success",colourInfo:"--light-info",colourOff:"--light-off",colourNegative:"--light-negative"};
const each=f=>{for(const n of COLOUR_NAMES)for(const code of CHOICES[n])if(code!==STANDARD_COLOURS[n])f(n,code,screenVars({...STANDARD_COLOURS,[n]:code}));};

test("nothing picked: the style sheet stays as it is, and its colours are the standard of the papers",()=>{
 assert.equal(screenCss(STANDARD_COLOURS),"");
 for(const n of COLOUR_NAMES){const [ink,pale]=SHADES[STANDARD_COLOURS[n]];assert.equal(token(LIGHT[n]),ink,n);if(!["colourMain","colourNegative"].includes(n))assert.equal(token(LIGHT[n]+"-bg"),pale,n);}
 assert.match(globals,/--neutral-fg:var\(--light-off\);--neutral-bg:var\(--light-off-bg\)/);
});
test("each pick sets its own token and no other meaning; every name it writes is one of globals.css",()=>{
 each((n,code,v)=>{
  assert.equal(v.light[LIGHT[n]],SHADES[code][0],n+" "+code);
  for(const other of COLOUR_NAMES)if(other!==n)assert.equal(v.light[LIGHT[other]],undefined,n+" leaves "+other);
  for(const name of Object.values(v).flatMap(Object.keys))assert.ok(globals.includes(name+":")||["--action","--action-hover","--action-pressed"].includes(name),name);
 });
 assert.match(screenCss({...STANDARD_COLOURS,colourDone:"TEAL"}),/^:root:root\{--light-success:#0F5E63;/);
});
test("words stay readable in the light and the dark theme, in the menu and on the buttons",()=>{
 const dark=["#0B1220","#131E30","#1A273D","#1E2E48"];
 each((n,code,{light,bright,dark:night})=>{
  const say=n+" "+code,ok=(a,b)=>assert.ok(contrast(a,b)>=READABLE,say+": "+a+" on "+b+" is "+contrast(a,b).toFixed(2));
  assert.ok(canBeRead(...SHADES[code].slice(0,2)),say);
  if(n==="colourMain"){
   for(const k of ["--action","--action-hover","--action-pressed","--nav-hover","--nav-selected","--nav-selected-bg"])ok("#FFFFFF",bright[k]);
   for(const k of ["--nav-section-text","--sidebar-muted"])ok(bright[k],light["--light-navy"]);
   assert.notEqual(bright["--nav-selected"],light["--light-navy"]);
  }
  const [name,ink]=Object.entries(night)[0];for(const g of dark)ok(ink,g);
  if(n!=="colourMain"&&n!=="colourNegative")ok(ink,night[name.replace("-fg","")+"-bg"]);
  if(n==="colourCritical")ok("#1F0A0A",ink); // the words of a solid critical box in the dark theme
 });
});
test("a colour too pale for its words is refused, and the standard one stays",()=>{
 assert.equal(canBeRead("#7FA7C9","#FFFFFF"),false);assert.equal(canBeRead("#B42318","#C47B7B"),false);
 assert.equal(screenCss({...STANDARD_COLOURS,colourDone:"NOT_A_SHADE"}),"");
});
test("critical is always a red, and never takes the colour of urgent round it",()=>{
 for(const code of CHOICES.colourCritical){const [r,g,b]=[1,3,5].map(i=>parseInt(SHADES[code][0].slice(i,i+2),16));assert.ok(r>2*g&&r>2*b,code);}
 const urgent=globals.indexOf(':is(.urg,'),critical=globals.indexOf(':is(.crit,');assert.ok(urgent>0&&critical>urgent,"the critical rule stands after the urgent one");
 assert.match(globals.slice(urgent,critical),/--danger:var\(--urgent\)[\s\S]*--light-danger:var\(--light-urgent\)/);
 assert.match(globals.slice(critical),/^[^}]*--danger:var\(--critical\)[^}]*--light-danger:var\(--critical-on-light\)/);
 assert.match(globals,/\.amount-below-zero\{--danger:var\(--negative\)\}/);
});
test("every signed-in page carries the picks from the first picture on, read by the server",()=>{
 for(const p of ["workforce","platform"])assert.match(read("app/"+p+"/layout.tsx"),/state\.signedIn&&<ScreenColours printing=\{read\.printing\}\/>/,p);
 assert.match(read("components/facility-configuration/control-panel/PaperColours.tsx"),/takePrintSettings\(/,"a save shows at once");
});
