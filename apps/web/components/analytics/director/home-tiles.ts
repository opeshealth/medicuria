/** The figures at the top of the director's home (setting director_home_tiles). No framework import: the node tests read it. */
export const HOME_TILES=["WAITING","CASH_YESTERDAY","BEDS","SAFETY"] as const;
export type HomeTile=typeof HOME_TILES[number];
/** The tiles the hospital chose, in its order, from the answer of GET /facility-settings. Null when it says nothing usable. */
export function tilesOf(body:unknown):HomeTile[]|null{
 const list=(body as {settings?:unknown}|null)?.settings;
 const value=Array.isArray(list)?(list as {key?:unknown;value?:unknown}[]).find(x=>x.key==="director_home_tiles")?.value:null;
 const chosen=typeof value==="string"?[...new Set(value.split(","))].filter((x):x is HomeTile=>(HOME_TILES as readonly string[]).includes(x)):[];
 return chosen.length?chosen:null;
}
/** The tiles to draw, in order. While the setting is not read, or cannot be, the four drawn ones. A tile this person has no figure for is left out. */
export const inOrder=<T,>(tiles:Record<HomeTile,T[]>,chosen:unknown):T[]=>(Array.isArray(chosen)?chosen as HomeTile[]:HOME_TILES).flatMap(k=>tiles[k]??[]);
