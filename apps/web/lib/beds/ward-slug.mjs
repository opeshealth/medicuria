/** Readable ward addresses: /workforce/wards/<slug>, where the slug is the ward code the hospital set up, in lower case with dashes. */
export function wardSlug(code){
 return String(code??"").trim().toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,60);
}
export function validWardSlug(slug){return typeof slug==="string"&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)&&slug.length<=60;}
export function wardPath(code){const s=wardSlug(code);return s?"/workforce/wards/"+s:null;}
/** The wards whose code gives this slug (normally one). */
export function wardsForSlug(wards,slug){return Array.isArray(wards)?wards.filter(w=>w&&wardSlug(w.ward)===slug):[];}
