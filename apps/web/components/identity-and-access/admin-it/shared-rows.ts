/** Rows whose value belongs to another page: where it is changed, and what follows it. Which parts follow the time zone is the owner's decision; the words only say it. */
export const SHARED_ROWS:Record<"tz"|"lang",{screen:string;link:readonly [string,string];note:readonly [string,string]}>={
 tz:{screen:"M02-S05",link:["Change it in the appointments settings","Le modifier dans les réglages des rendez-vous"],
  note:["Appointments and the patient portal follow this time zone. Patient care, human resources, operations and health programmes follow it only if this was switched on at installation. The pharmacy, the kitchen and the statistics keep the time zone given at installation.",
   "Les rendez-vous et le portail patient suivent ce fuseau. Les soins, les ressources humaines, les opérations et les programmes de santé ne le suivent que si cela a été activé à l’installation. La pharmacie, la cuisine et les statistiques gardent le fuseau donné à l’installation."]},
 lang:{screen:"M29-S01",link:["Change it in the hospital profile","La modifier dans le profil de l’hôpital"],
  note:["The language of the hospital profile.","La langue du profil de l’hôpital."]}};
