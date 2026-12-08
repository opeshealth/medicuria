import {StatRecords} from "../../../../components/statistics/StatRecords";
// The address names a figure (area, indicator, breakdown, period) and never a person. It is read per request, so the page is never prerendered.
type Query=Record<string,string|string[]|undefined>;
export default async function Page({searchParams}:{searchParams:Promise<Query>}){ return <StatRecords query={await searchParams}/>; }
