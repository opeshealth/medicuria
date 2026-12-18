/** Drawing-13 theatre job of the viewer, from the shell role profile. Plain module (no "use client") so the server page can call it. */
export type TheatreViewerRole="nurse"|"surgeon"|"anaes"|"recovery"|"steril"|"ward";
/** Shell role profile (role-nav.json) to the drawing-13 job: R22 theatre nurse, R20 surgeon, R21 anaesthetist, R20B/R20E ward manager. null: not known. */
export function theatreViewerRole(profile?:string|null):TheatreViewerRole|null{
 switch(profile){case "R22":return "nurse";case "R22R":return "recovery";case "R22S":return "steril";case "R20":case "R20C":return "surgeon";case "R21":return "anaes";case "R20B":case "R20E":return "ward";default:return null;}
}
