/**
 * A queue number as drawn on the reception lists, the printed ticket, the patient's phone and the waiting room screens: G-012.
 * In a file of its own, with no other import, because the public pages (check-in, waiting-room display) use it too.
 */
export const ticketNo=(n:number)=>"G-"+String(n).padStart(3,"0");
