// Readable addresses of the public catalogue, the printable forms and the document pages.
// Types only: the code and the reasons are in public-page-routes.mjs; a change there is made here too.
export type PublicPageKind="catalog"|"printables"|"documents"|"portalDocuments"|"boundPrintables";
export const publicPagePrefixes:Readonly<Record<PublicPageKind,string>>;
export const publicPageRoutes:Readonly<Record<PublicPageKind,Readonly<Record<string,string>>>>;
export function publicPagePath(kind:PublicPageKind,id:string):string;
export function catalogPath(id:string):string;
export function printablePath(id:string):string;
export function documentPath(id:string):string;
export function portalDocumentPath(id:string):string;
export function publicPageRedirect(pathname:string,search:URLSearchParams|string):string|null;
export function readableAddress<T>(href:T):T;
