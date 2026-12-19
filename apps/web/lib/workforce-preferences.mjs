/** Non-clinical appearance settings. No identifiers, PHI, sessions or permission grants. */
export const PREFERENCE_KEY="medicuria.ui.preferences.v1";
const defaults=Object.freeze({language:"en",timeFormat:"24h",density:"comfortable",contrast:"standard",motion:"system",theme:"light",textSize:"standard",startPage:"work"});
const accepted={
 language:new Set(["en","fr"]),
 timeFormat:new Set(["12h","24h"]),
 density:new Set(["comfortable","compact"]),
 contrast:new Set(["standard","high"]),
 motion:new Set(["system","reduced"]),
 theme:new Set(["light","dark"]),
 // 19 Dec, My profile > Preferences: text size, applied by the shell as html[data-medicuria-text-size]
 textSize:new Set(["standard","large"]),
 // 19 Dec, My profile > Preferences: where the shell lands after sign-in ("work" = the role home, "queue" = the patient queue M03-S01)
 startPage:new Set(["work","queue"])
};
export function defaultPreferences(){return {...defaults};}
export function sanitizePreferences(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return defaultPreferences();
 return Object.fromEntries(Object.keys(defaults).map(k=>[k,accepted[k].has(raw[k])?raw[k]:defaults[k]]));
}
/** Preferences applied for this page only, when the browser will not keep them. The dark theme is preview-only, so it is never switched on here. */
export function sessionOnlyPreferences(p){return {...p,theme:"light"};}
/** The dark theme is preview-only pending independent review. Only a build that sets NEXT_PUBLIC_MEDICURIA_DARK_THEME_PREVIEW to exactly "true" offers it. */
export function darkThemePreviewEnabled(flag){return flag==="true";}
export const DARK_THEME_PREVIEW=darkThemePreviewEnabled(process.env.NEXT_PUBLIC_MEDICURIA_DARK_THEME_PREVIEW);
/** The theme put on the page. A stored "dark" choice is shown as light outside the preview; the stored value is left as it is. */
export function appliedTheme(theme,preview=DARK_THEME_PREVIEW){return preview===true&&theme==="dark"?"dark":"light";}
export function encodePreferences(raw){
 return JSON.stringify(sanitizePreferences(raw));
}
export function decodePreferences(text){
 if(typeof text!=="string"||text.length>512)return defaultPreferences();
 try{return sanitizePreferences(JSON.parse(text));}catch{return defaultPreferences();}
}
export function formatTime(raw,locale,format){
 const d=new Date(raw);
 if(!Number.isFinite(d.valueOf()))return "—";
 return d.toLocaleTimeString(locale==="fr"?"fr-CM":"en-CM",{hour:"2-digit",minute:"2-digit",hour12:format==="12h"});
}
