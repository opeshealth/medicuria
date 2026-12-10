/**
 * Medicuria brand artwork: the leaf mark (an M drawn as a heartbeat wave), the logo and the seal.
 * Every drawing is an SVG string with a transparent background. The logo name is set in Inter, the platform typeface (outlines in wordmark.mjs). The seal takes the hospital name and the city from the M29 hospital
 * profile; without them it is the default Medicuria seal. Nothing here states that a record was verified or certified.
 */
import {NAME_PATH,DESCRIPTOR_PATH,SEAL_FONT_WOFF2} from "./wordmark.mjs";
export const BRAND=Object.freeze({navy:"#0A2540",blue:"#0B5FA5",teal:"#12A594",mist:"#F3F7F9",white:"#FFFFFF"});
export const SERIF="Georgia,'Times New Roman',Times,serif";
export const SANS="'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
/** The seal lettering: Inter SemiBold embedded in the seal itself (an SVG image cannot load the page font), then the platform stack. */
export const SEAL_FONT="MedicuriaSealInter,Inter,'Segoe UI',Arial,sans-serif";
const SEAL_FACE=`<style>@font-face{font-family:MedicuriaSealInter;src:url(data:font/woff2;base64,${SEAL_FONT_WOFF2}) format("woff2");font-weight:100 900}</style>`;
const LEAF="M4 24A20 20 0 0 1 24 4h30a6 6 0 0 1 6 6v30a20 20 0 0 1-20 20H10a6 6 0 0 1-6-6z";
const WAVE="M12 32h8.5l5-13 6.5 26 6.5-26 5 13H52";

export function xml(value){
 return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}
const size=px=>px?` width="${px}" height="${px}"`:"";

/** The leaf mark. fill is the leaf, wave the line inside it. */
export function markSvg({fill=BRAND.blue,wave=BRAND.white,px,title="Medicuria"}={}){
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"${size(px)} role="img" aria-label="${xml(title)}">`+
  `<path d="${LEAF}" fill="${xml(fill)}"/><path d="${WAVE}" fill="none" stroke="${xml(wave)}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/** The mark with the name beside it. descriptor adds "Integrated Hospital Information System" under the name. */
export function logoSvg({fill=BRAND.blue,wave=BRAND.white,ink=BRAND.navy,descriptor=false,height}={}){
 const h=height?` height="${height}" width="${Math.round(height*272/64)}"`:"";
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 272 64"${h} role="img" aria-label="${descriptor?"Medicuria, Integrated Hospital Information System":"Medicuria"}">`+
  `<path d="${LEAF}" fill="${xml(fill)}"/><path d="${WAVE}" fill="none" stroke="${xml(wave)}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`+
  // The name and descriptor are Inter outlines (the platform typeface), so the logo looks the same in an image, a PNG and a print.
  `<path transform="translate(78 ${descriptor?38:45}) scale(${descriptor?36:40})" d="${NAME_PATH}" fill="${xml(ink)}"/>`+
  (descriptor?`<path transform="translate(79 56) scale(9.6)" d="${DESCRIPTOR_PATH}" fill="${xml(ink)}" fill-opacity=".72"/>`:"")+
  `</svg>`;
}

const point=(r,deg)=>{const a=deg*Math.PI/180;return (100+r*Math.cos(a)).toFixed(2)+" "+(100+r*Math.sin(a)).toFixed(2);};
/** Text around the top of the ring, read left to right over the crown. half is half the opening angle in degrees. */
const topArc=(r,half)=>`M${point(r,-90-half)}A${r} ${r} 0 ${half>90?1:0} 1 ${point(r,-90+half)}`;
const BOTTOM_ARC="M21 100a79 79 0 0 0 158 0";

/**
 * The seal. Default (no hospital name): the Medicuria brand seal. With a hospital name it is that hospital's document seal: its name around the
 * top, IHIS under the wave, and the city when one is set. color is the single ink; the background is always transparent.
 * id keeps the text paths unique when several seals share a page.
 */
export function sealSvg({hospitalName="",city="",color="currentColor",px,id="s"}={}){
 const name=String(hospitalName??"").replace(/\s+/g," ").trim().toLocaleUpperCase().slice(0,72);
 const place=String(city??"").replace(/\s+/g," ").trim().toLocaleUpperCase().slice(0,32);
 const top=name||"MEDICURIA";
 // Fit the top line: widen the arc before shrinking the letters, and never below 5.6 units.
 const gap=name?(top.length>26?1.2:2.6):5;
 let half=90,font=name?11:13;
 const fit=h=>((2*h*Math.PI/180*72)/top.length-gap)/0.68;
 if(fit(half)<font){font=Math.max(8,fit(half));if(fit(half)<8){half=126;font=Math.min(9.5,Math.max(5.6,fit(half)));}}
 const long=half>90;
 const bottom=!name?"INTEGRATED HOSPITAL INFORMATION SYSTEM":long?"MEDICURIA":"MEDICURIA · HOSPITAL RECORD";
 const c=xml(color),tid=xml(id)+"-t",bid=xml(id)+"-b";
 const label=name?top+" seal":"Medicuria seal";
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"${size(px)} role="img" aria-label="${xml(label)}">`+
  `<defs>${SEAL_FACE}<path id="${tid}" d="${topArc(72,half)}"/><path id="${bid}" d="${BOTTOM_ARC}"/></defs>`+
  `<g fill="none" stroke="${c}"><circle cx="100" cy="100" r="96" stroke-width="2"/>`+
  `<circle cx="100" cy="100" r="91" stroke-width="2.4" stroke-dasharray="0.8 3.96"/><circle cx="100" cy="100" r="58" stroke-width="1.5"/>`+
  `<path d="M66 88h14l7-21 13 42 13-42 7 21h14" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>`+
  (place?`<path d="M78 136h44" stroke-width=".8"/>`:"")+`</g>`+
  `<g fill="${c}">`+(long?"":`<circle cx="24" cy="100" r="2.2"/><circle cx="176" cy="100" r="2.2"/>`)+
  `<text font-family="${SEAL_FONT}" font-size="${font.toFixed(2)}" letter-spacing="${gap}"><textPath href="#${tid}" startOffset="50%" text-anchor="middle">${xml(top)}</textPath></text>`+
  `<text font-family="${SEAL_FONT}" font-size="${name?8:6.9}" letter-spacing="${name?2.4:1.5}"><textPath href="#${bid}" startOffset="50%" text-anchor="middle">${bottom}</textPath></text>`+
  `<text x="102.5" y="${place?129:134}" text-anchor="middle" font-family="${SEAL_FONT}" font-size="${place?16:17}" letter-spacing="5">IHIS</text>`+
  (place?`<text x="101" y="146.5" text-anchor="middle" font-family="${SEAL_FONT}" font-size="${place.length>16?5.6:7.2}" letter-spacing="${place.length>16?1:2}">${xml(place)}</text>`:"")+
  `</g></svg>`;
}

/** A seal the hospital uploaded itself: only a PNG data URL made from validated base64 is ever returned. */
export function uploadedSealUrl(mediaType,base64){
 return mediaType==="image/png"&&typeof base64==="string"&&/^[A-Za-z0-9+/]+={0,2}$/.test(base64)?"data:image/png;base64,"+base64:null;
}
