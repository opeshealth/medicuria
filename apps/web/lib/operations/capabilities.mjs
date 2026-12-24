/**
 * Which of the actions a screen offers the signed-in person may perform, read from the permissions of the service token the
 * staff session exchanges for that service. Presentation only: the service still checks every command, so an answer here grants
 * nothing. Only the permission names the screen asks about are answered, never the whole grant.
 */

/** Permission names each service may be asked about. Anything else is refused before any token is read. */
export const CAPABILITY_PATTERNS=Object.freeze({
 nutrition:/^m26:[a-z_]{2,40}$/,
 hr:/^m24:[a-z_]{2,40}$/,
 operations:/^m(?:15|21|22|23|25|27|29|31|37):[a-z_]{2,40}$/
});

const MAX_ASKED=40;

/** Reads `?p=a,b,c`. Returns the distinct names, or null when the request is malformed or asks about another service. */
export function askedPermissions(search,service){
 const pattern=CAPABILITY_PATTERNS[service];
 if(!pattern||!search||typeof search.getAll!=="function")return null;
 const raw=search.getAll("p");
 if(raw.length!==1||[...search.keys()].some(k=>k!=="p"))return null;
 const names=[...new Set(raw[0].split(",").map(s=>s.trim()).filter(Boolean))];
 if(names.length===0||names.length>MAX_ASKED||!names.every(n=>pattern.test(n)))return null;
 return names;
}

/**
 * The answer for the asked names. `granted` is null when the token carries no readable permission list: the screen must then
 * leave its buttons to the service (unknown is never "not allowed" and never "allowed").
 */
export function answerFor(claims,asked){
 const list=claims&&Array.isArray(claims.medicuria_permissions)?claims.medicuria_permissions.filter(p=>typeof p==="string"):null;
 if(!list)return {granted:null};
 const held=new Set(list);
 return {granted:asked.filter(name=>held.has(name))};
}
