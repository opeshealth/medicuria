/**
 * Plain-word addresses of the drawn theatre pages that the M14 screen ids do not cover (13-theatre.html: Instrument sets, Steriliser cycles,
 * Sterilisers, Registers, Anaesthesia chart list). The main session mounts them; the pages themselves are TheatreCssdScreen / TheatreRegisters.
 */
export const THEATRE_ROUTES={
 sets:"/workforce/surgery/instrument-sets",
 cycles:"/workforce/surgery/steriliser-cycles",
 sterilisers:"/workforce/surgery/sterilisers",
 registers:"/workforce/surgery/registers",
 home:"/workforce",
} as const;
export const setPath=(id:string)=>THEATRE_ROUTES.sets+"?set="+encodeURIComponent(id);
export const cyclePath=(id:string)=>THEATRE_ROUTES.cycles+"?cycle="+encodeURIComponent(id);
