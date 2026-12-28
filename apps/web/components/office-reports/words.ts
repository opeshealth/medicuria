/** Words of the shared parts of the office reports. */
export type Lang="en"|"fr";
export const OW={
 en:{period:"Period",all:"All dates",today:"Today",week:"This week",month:"This month",custom:"Own dates",from:"From",to:"To",zone:"Hospital time",badDates:"Choose a first and a last day, at most 366 days.",
  before:(x:string)=>`${x} in the period before`,print:"Print",exportIt:"Export",total:"Total",loading:"Loading…",summary:"Summary",register:"List",inPeriod:"In the period",wasBefore:"Period before",states:"By state",
  records:"Records",largest:"Largest list",notRead:"Lists not read",atLeast:(n:number)=>`${n} or more`,allDates:"All dates",nothing:"Nothing recorded in this period.",
  cut:"“Or more”: only the first records of a long list are read here, so the exact number is not known and is not compared.",cutList:"Only the first records of this list are counted here: there may be more.",shared:"One record can stand in several of these lists, so the lists are not added together.",undated:(n:number)=>`${n} record(s) carry no date and are counted only under “All dates”.`,
  failed:"These figures could not be read. This does not mean there are none.",dated:"Records are placed by the date they carry. The period does not change the printed registers."},
 fr:{period:"Période",all:"Toutes les dates",today:"Aujourd’hui",week:"Cette semaine",month:"Ce mois",custom:"Dates choisies",from:"Du",to:"Au",zone:"Heure de l’hôpital",badDates:"Choisissez un premier et un dernier jour, 366 jours au plus.",
  before:(x:string)=>`${x} sur la période précédente`,print:"Imprimer",exportIt:"Exporter",total:"Total",loading:"Chargement…",summary:"Synthèse",register:"Liste",inPeriod:"Sur la période",wasBefore:"Période précédente",states:"Par état",
  records:"Enregistrements",largest:"Liste la plus longue",notRead:"Listes non lues",atLeast:(n:number)=>`${n} ou plus`,allDates:"Toutes les dates",nothing:"Rien d’enregistré sur cette période.",
  cut:"« Ou plus » : seuls les premiers enregistrements d’une longue liste sont lus ici ; le nombre exact n’est pas connu et n’est pas comparé.",cutList:"Seuls les premiers enregistrements de cette liste sont comptés ici : il peut y en avoir d’autres.",shared:"Un même enregistrement peut figurer dans plusieurs de ces listes : elles ne sont donc pas additionnées.",undated:(n:number)=>`${n} enregistrement(s) sans date ne sont comptés que sous « Toutes les dates ».`,
  failed:"Ces chiffres n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a pas.",dated:"Les enregistrements sont classés selon la date qu’ils portent. La période ne change pas les registres imprimés."},
} as const;
