/** Emergency arrivals of one period, from the statistics rows of the triage area (indicator triage.emergency_registrations). */
type StatRow={indicatorKey:string;dims:Record<string,string>;value:string};
export type Arrivals={total:number;byMode:[string,number][]};
/** null when the service gave no such figure: it is then not read, never 0. */
export function arrivalsOf(rows:readonly StatRow[]):Arrivals|null{
 const mine=rows.filter(r=>r.indicatorKey==="triage.emergency_registrations"&&r.value!==""),all=mine.find(r=>!Object.keys(r.dims).length);
 return all?{total:Number(all.value),byMode:mine.filter(r=>Object.keys(r.dims).join()==="category").map(r=>[r.dims.category,Number(r.value)] as [string,number])}:null;
}
/** The same from the board of the day, for a job that may not read the statistics. An empty board is not proof that nobody came: null. */
export function boardArrivals(byMode:Record<string,number>|undefined):Arrivals|null{
 const all=Object.entries(byMode??{});
 return all.length?{total:all.reduce((n,x)=>n+x[1],0),byMode:all}:null;
}
