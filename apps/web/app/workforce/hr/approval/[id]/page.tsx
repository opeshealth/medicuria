/** The address in the notices "Waits for your decision" of human resources about one request. The director decides every kind of request
 * (leave, vacancy, posts, payroll) on their own Approvals page; the other jobs decide payroll. */
import {decisionsAddress} from "../../decisions-address";
export const dynamic="force-dynamic";
export default async function DecisionAddress({params}:{params:Promise<{id:string}>}){return decisionsAddress((await params).id);}
