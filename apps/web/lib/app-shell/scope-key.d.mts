// Short one-way keys that tell the browser to drop what it holds when the person, facility or rights change.
// Types only: the code and the reasons are in scope-key.mjs; a change there is made here too.
export function workspaceScopeKey(verifiedSession:string|null|undefined,serviceScopes:unknown):string|null;
export function sessionTag(subject:unknown,signedInAt?:unknown):string|null;
