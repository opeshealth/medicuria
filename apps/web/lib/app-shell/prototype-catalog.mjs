/**
 * The prototype screen catalogue (/ui/catalog) is engineering material: design-only previews, English wording, no live data.
 * It is not part of a production deployment. A production build serves it only when MEDICURIA_ENABLE_CATALOG is exactly "true"
 * when the app is built (the pages are static, so the decision is taken at build time).
 * @param {Record<string,string|undefined>|undefined} env
 * @returns {boolean}
 */
export function prototypeCatalogEnabled(env){
 return env?.NODE_ENV!=="production"||env?.MEDICURIA_ENABLE_CATALOG==="true";
}
/** Links from real pages to the catalogue. Fixed at build time and off in production, so staff never meet a link to a page that is not there. */
export const PROTOTYPE_CATALOG_LINKS=process.env.NODE_ENV!=="production";
