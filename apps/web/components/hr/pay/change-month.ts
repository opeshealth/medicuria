"use client";
/** The month field of a pay change: after the hospital's last day for changes the next open month is proposed, and the form says so. */
import {facilityToday} from "../../../lib/facility-profile";
import {useFacilityNumber} from "../../../lib/settings/use-facility-codes";
import {changeMonth,type Period} from "./data";
import {usePay,type FieldSpec} from "./kit";

export function useChangeMonth(open:readonly Period[],ready:boolean):{key:string;field:Pick<FieldSpec,"value"|"from">}{
 const {l}=usePay();
 const day=useFacilityNumber("/api/hr/proxy/facility-settings","payroll_cutoff_day");
 const {first,closed}=changeMonth(open,facilityToday(),day);
 const late=open.some(closed);
 return {key:ready?first:"",field:{value:first,from:v=>({hint:closed(open.find(p=>p.id===v.period))
  ?l(`Changes for this month closed on day ${day}. They normally go to the next month.`,`Les changements de ce mois sont clos depuis le ${day}. Ils vont normalement au mois suivant.`)
  :late?first?l(`After day ${day}, changes go to the next month.`,`Après le ${day}, les changements vont au mois suivant.`)
   :l(`Changes closed on day ${day}. Open the next month first, or choose the earlier one.`,`Les changements sont clos depuis le ${day}. Ouvrez d’abord le mois suivant, ou choisissez le précédent.`):undefined})}};
}
