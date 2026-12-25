/**
 * Which consultation room a patient is sent to, for triage and for reception alike. A patient sent to a room without a doctor waits for nobody, so:
 * rooms with a doctor come first, a room known to have none is never chosen by itself, and choosing it stays possible with a clear warning.
 * Display only: nothing here refuses a room, so an emergency is never held back.
 */
/** true or false when the room's staff is known, or the list itself says it (the arrival desk's list has no staff names); null when neither is known:
 *  nothing is then claimed about the room. */
export const hasDoctor=room=>Array.isArray(room?.staff)?room.staff.some(s=>s?.role==="DOCTOR"):typeof room?.doctorAssigned==="boolean"?room.doctorAssigned:null;
/** The rooms in their own order, those known to have no doctor last. */
export const doctorRoomsFirst=rooms=>[...rooms].sort((a,b)=>Number(hasDoctor(a)===false)-Number(hasDoctor(b)===false));
/** Reception's list has names only; the staff comes from the consultation points when this job may read them. */
export const withRoomStaff=(rooms,points)=>rooms.map(r=>{const p=(points??[]).find(x=>x.pointId===r.pointId);return p&&Array.isArray(p.staff)?{...r,staff:p.staff}:r;});
const forEmergencies=r=>/emergenc|urgence/i.test([r.nameEn,r.nameFr,r.department].join(" "));
/**
 * The room that stands chosen: the one already asked for unless it is known to have no doctor, else the first room that may have one (an emergency
 * room for an emergency, another room otherwise), else none.
 */
export function usualRoom(rooms,asked=null,emergency=false){
 const open=(rooms??[]).filter(r=>hasDoctor(r)!==false);
 return (open.find(r=>r.pointId===asked)??open.find(r=>forEmergencies(r)===emergency)??open[0])?.pointId??"";
}
const WORDS={
 en:{none:"No doctor assigned",here:"No doctor will see the patient in this room until one is assigned. Choose another room, or ask the administrator to assign a doctor.",
  nowhere:"No consultation room has a doctor. No doctor will see the patient until the administrator assigns one: tell a doctor yourself if it is urgent."},
 fr:{none:"Aucun médecin affecté",here:"Aucun médecin ne verra le patient dans cette salle tant qu’aucun n’y est affecté. Choisissez une autre salle, ou demandez à l’administrateur d’y affecter un médecin.",
  nowhere:"Aucune salle de consultation n’a de médecin. Aucun médecin ne verra le patient tant que l’administrateur n’en a pas affecté un : prévenez vous-même un médecin si c’est urgent."}};
/** The room in a list: its name, and that it has no doctor. */
export const roomLabel=(room,lang)=>(lang==="fr"?room.nameFr:room.nameEn)+(hasDoctor(room)===false?" · "+WORDS[lang==="fr"?"fr":"en"].none:"");
/** The line under the list, or "": no room has a doctor, or the chosen one has none. */
export function roomWarning(rooms,chosen,lang){
 const w=WORDS[lang==="fr"?"fr":"en"],all=rooms??[];
 if(all.length&&all.every(r=>hasDoctor(r)===false))return w.nowhere;
 return hasDoctor(all.find(r=>r.pointId===chosen))===false?w.here:"";
}
