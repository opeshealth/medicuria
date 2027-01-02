/**
 * Four registers of drawing 15 are a plan on paper: no other page of Medicuria reads them. "Put into use" there creates no department, ward, bed,
 * consultation point, price or setting. Each of these pages says so at its top and names the page where the real thing is made, with a button to it.
 * `area` is the right of module-status.mjs the button needs: a job without it is not offered a page that would refuse it.
 */
import type {Bi} from "./spec-types.ts";

export type PlanLink={label:Bi;href:string;icon:string;area:string};
export type Plan={say:Bi;open:PlanLink[]};

const BEDS:PlanLink={label:["Open Beds and wards","Ouvrir Lits et services"],href:"/workforce/admissions/bed-board",icon:"building-hospital",area:"M04"};
const DEPARTMENTS:PlanLink={label:["Open Departments and units","Ouvrir Services et unités"],href:"/workforce/hr/list/units",icon:"users",area:"M24"};
const POINTS:PlanLink={label:["Open Consultation points","Ouvrir Points de consultation"],href:"/workforce/facility/facility-hierarchy?view=settings&section=profile&area=areaPoints",icon:"map-pin",area:"M29"};
const PRICES:PlanLink={label:["Open the price list","Ouvrir les tarifs"],href:"/workforce/billing/billing-account?tab=prices",icon:"list-details",area:"read.billing"};
const PANEL:PlanLink={label:["Open the control panel","Ouvrir le panneau de contrôle"],href:"/workforce/facility/facility-hierarchy?view=settings",icon:"settings",area:"M29"};
const HISTORY:PlanLink={label:["Open the history of settings","Ouvrir l’historique des paramètres"],href:"/workforce/facility/facility-hierarchy?view=settings&section=history",icon:"history",area:"M29"};

export const PLANNING:Record<string,Plan>={
 facility:{say:["This is a planning register. Nothing here creates a department, a ward or a bed, and no other page reads this list. Departments are made by Human Resources under Departments and units; wards and beds are made under Beds and wards.",
   "Ceci est un registre de planification. Rien ici ne crée un service, une unité d’hospitalisation ni un lit, et aucune autre page ne lit cette liste. Les services se créent aux Ressources humaines, sous Services et unités ; les unités d’hospitalisation et les lits se créent sous Lits et services."],
  open:[DEPARTMENTS,BEDS]},
 locations:{say:["This is a planning register. “Put into use” here creates no reception counter, consultation room, ward or bed, and no other page reads this list. Wards and beds are made under Beds and wards; consultation points are made in the control panel.",
   "Ceci est un registre de planification. « Mettre en service » ici ne crée ni guichet, ni cabinet de consultation, ni unité d’hospitalisation, ni lit, et aucune autre page ne lit cette liste. Les unités et les lits se créent sous Lits et services ; les points de consultation se créent dans le panneau de contrôle."],
  open:[BEDS,POINTS]},
 services:{say:["This is a planning register. A service approved here is not offered to patients and its fee is not charged: no other page reads this list. What the hospital charges is the price list; where patients are seen is set under Consultation points.",
   "Ceci est un registre de planification. Un service approuvé ici n’est pas proposé aux patients et son tarif n’est pas facturé : aucune autre page ne lit cette liste. Ce que l’hôpital facture est la liste des tarifs ; les lieux où les patients sont reçus se règlent sous Points de consultation."],
  open:[PRICES,POINTS]},
 publications:{say:["This is a planning register. Approving a change here changes no setting and “Roll back” puts nothing back: no other page reads this list. Settings are changed in the control panel, and every change made there is kept in the history of settings.",
   "Ceci est un registre de planification. Approuver un changement ici ne modifie aucun paramètre et « Revenir en arrière » ne rétablit rien : aucune autre page ne lit cette liste. Les paramètres se modifient dans le panneau de contrôle, et chaque changement y est gardé dans l’historique des paramètres."],
  open:[PANEL,HISTORY]}
};
