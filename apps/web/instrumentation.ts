/**
 * Medicuria P03-B0072: Next.js Node-process identity initializer.
 * Runs before server requests, never per-request. Edge runtime does not
 * open database sockets. Absent explicit deployment configuration auth
 * remains fail-closed with 503 from the existing verified route dispatcher.
 */
export async function register():Promise<void>{
 if(process.env.NEXT_RUNTIME!=="nodejs")return;
 const {installSyntheticPreviewFetch}=await import("./lib/synthetic-preview/install.mjs");
 installSyntheticPreviewFetch();
 // Speed alarm (M40): times every BFF call to a backend API by route template; see docs/operations/PERFORMANCE-TUNING.md.
 const {installSpeedAlarm}=await import("./lib/speed-alarm.mjs");
 installSpeedAlarm();
 const {initializeProductionStaffIdentity}=await import("./lib/staff-identity-production-startup.mjs");
 await initializeProductionStaffIdentity();
}
