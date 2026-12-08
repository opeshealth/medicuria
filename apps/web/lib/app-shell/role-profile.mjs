/**
 * Which role menu (apps/web/lib/app-shell/role-nav.json) the signed-in person sees. Server only: every input is a verified token claim
 * or a permission the issuer granted, never the display name. The result only chooses a menu; it grants nothing and every page
 * still re-authorises. null means "not known": the shell then falls back to the menu of the work area being opened.
 *
 * Order:
 *  1. medicuria_roles / roles claim naming a role-nav profile (R01, R25, ...): the identity provider's own role assignment.
 *  2. On the synthetic stack only: the menu of the demo sign-in the issuer signed into the token (several sign-ins share one persona).
 *  3. medicuria_persona claim: the synthetic issuer's persona key, mapped by role-nav "personas".
 *  4. The permissions the services granted this session, matched against role-nav "rules" (first rule whose conditions all hold).
 */
import roleNav from "./role-nav.json" with {type:"json"};

const PROFILES=roleNav.roles;
const isProfile=value=>typeof value==="string"&&Object.hasOwn(PROFILES,value);
const list=value=>Array.isArray(value)?value.filter(v=>typeof v==="string"):typeof value==="string"?value.split(/[\s,]+/).filter(Boolean):[];

/** First role-nav profile named by a role claim, or null. */
export function profileFromRoleClaims(claims){
 if(!claims||typeof claims!=="object")return null;
 for(const name of ["medicuria_roles","roles"])for(const value of list(claims[name]))if(isProfile(value))return value;
 return null;
}
/** The role-nav profile of the persona claim, or null. */
export function profileFromPersona(claims){
 const persona=claims&&typeof claims==="object"?claims.medicuria_persona:null;
 if(typeof persona==="string"&&Object.hasOwn(roleNav.personas,persona)&&isProfile(roleNav.personas[persona]))return roleNav.personas[persona];
 return null;
}

/** First rule whose conditions hold for this permission set. A condition "x" needs x; "!x" needs x absent. */
export function profileFromPermissions(permissions){
 const held=permissions instanceof Set?permissions:new Set(permissions??[]);
 if(held.size===0)return null;
 for(const [profile,...conditions] of roleNav.rules){
  if(conditions.every(c=>c.startsWith("!")?!held.has(c.slice(1)):held.has(c)))return isProfile(profile)?profile:null;
 }
 return null;
}

export function profileFromClaims(claims){return profileFromRoleClaims(claims)??profileFromPersona(claims);}

/** demoMenu: the menu of the synthetic demo sign-in named in the token, passed only when demo sign-in is enabled. */
export function resolveRoleProfile({claims,demoMenu=null,permissions}={}){
 return profileFromRoleClaims(claims)??(isProfile(demoMenu)?demoMenu:null)??profileFromPersona(claims)??profileFromPermissions(permissions);
}

/** The work area a profile's home lives in: role-nav "homes", else the first area whose default menu is this profile. */
export function profileHome(profile){
 if(!isProfile(profile))return null;
 if(Object.hasOwn(roleNav.homes,profile))return roleNav.homes[profile];
 return Object.entries(roleNav.areas).find(([,key])=>key===profile)?.[0]??null;
}

/**
 * Menu entries this session can be sure it cannot use: role-nav "permissions" maps a screen id or an address prefix to
 * [service, any-of permissions]. An entry is hidden only when that service answered with its permission list and none is held;
 * an unknown answer hides nothing (the page itself still refuses).
 */
export function hiddenMenuEntries(known){
 const hidden=[];
 for(const [entry,[service,...anyOf]] of Object.entries(roleNav.permissions)){
  const held=known?.[service];
  if(Array.isArray(held)&&!anyOf.some(p=>held.includes(p)))hidden.push(entry);
 }
 return hidden;
}
