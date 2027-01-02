/**
 * Medicuria P03-B0072: Next.js Node-process identity initializer.
 * Runs before server requests, never per-request. Edge runtime does not
 * open database sockets. Absent explicit deployment configuration auth
 * remains fail-closed with 503 from the existing verified route dispatcher.
 */
export async function register():Promise<void>{
 if(process.env.NEXT_RUNTIME!=="nodejs")return;
 // An installation with real patients does not start beside a test switch or without the hospital's authorisation.
 const {refuseMixedStart}=await import("./lib/deployment-mode.mjs");
 refuseMixedStart(process.env);
 const {installSyntheticPreviewFetch}=await import("./lib/synthetic-preview/install.mjs");
 installSyntheticPreviewFetch();
 // Speed alarm (M40): times every BFF call to a backend API by route template; see docs/operations/PERFORMANCE-TUNING.md.
 const {installSpeedAlarm}=await import("./lib/speed-alarm.mjs");
 installSpeedAlarm();
 const {initializeProductionStaffIdentity}=await import("./lib/staff-identity-production-startup.mjs");
 await initializeProductionStaffIdentity();
}

/** Next.js calls this for every failure while a page, a route or an action is answered. Only its kind and place go into the log (lib/error-report.mjs). */
export async function onRequestError(error:unknown,_request:unknown,context:{routePath?:string}):Promise<void>{
 const {logError}=await import("./lib/error-report.mjs");
 const e=error as {name?:unknown;stack?:unknown}|null;
 logError({where:"server",name:e?.name,stack:e?.stack,path:context?.routePath});
}
