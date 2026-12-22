/** Who looks after which bed now, from a ward's running nurse assignments. An assignment without a bed covers the whole ward. Pure, so it is unit tested. */
export type RunningAssignment={bedId:string|null;nurseId:string;running:boolean};
const same=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();

/** The nurses of one bed: those given this bed, else those given the whole ward. */
export function nurseOfBed(bedId:string,running:readonly RunningAssignment[]):string[]{
 const own=running.filter(a=>a.running&&a.bedId!==null&&same(a.bedId,bedId));
 return [...new Set((own.length?own:running.filter(a=>a.running&&a.bedId===null)).map(a=>a.nurseId.toLowerCase()))];
}
/** Patients per nurse, most first. A nurse on shift without a patient is shown with 0. */
export function nurseLoad(occupiedBeds:readonly string[],running:readonly RunningAssignment[]):[string,number][]{
 const n=new Map<string,number>();
 for(const a of running)if(a.running)n.set(a.nurseId.toLowerCase(),0);
 for(const bed of occupiedBeds)for(const id of nurseOfBed(bed,running))n.set(id,(n.get(id)??0)+1);
 return [...n].sort((x,y)=>y[1]-x[1]);
}
